/**
 * Smoke tests against `vite preview`.
 * playwright-core is not an npm dependency (disk is tight). The runner loads an
 * existing copy from node_modules or PLAYWRIGHT_CORE, then drives system Chrome.
 */
import { execSync, spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join as joinPath } from 'node:path'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const fixtures = join(dirname(fileURLToPath(import.meta.url)), 'fixtures')
const triangleGlb = join(fixtures, 'triangle.glb')
const beepWav = join(fixtures, 'beep.wav')

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const port = 41783
const origin = `http://127.0.0.1:${port}`

function valleyWarmHighlightScore(imagePath) {
  const py = spawnSync(
    'python3',
    [
      '-c',
      `from PIL import Image
import json
im=Image.open(${JSON.stringify(imagePath)})
w,h=im.size
best=(-999,0,0,0,0,0)
warm=0
step=max(4,int(min(w,h)*.008))
for y in range(0,h,step):
  for x in range(0,w,step):
    r,g,b=im.getpixel((x,y))[:3]
    rb=r-b
    if rb>best[0]:best=(rb,r,g,b,x,y)
    if rb>=40:warm+=1
print(json.dumps({'score':best[0],'rgb':best[1:4],'xy':best[4:],'warmPixels':warm}))`,
    ],
    { encoding: 'utf8' },
  )
  return JSON.parse(py.stdout?.trim() || '{"score":0,"warmPixels":0}')
}

function valleySkyBandColor(imagePath) {
  const py = spawnSync(
    'python3',
    [
      '-c',
      `from PIL import Image
import json
im=Image.open(${JSON.stringify(imagePath)})
w,h=im.size
ys,ye=int(h*.04),int(h*.16)
rs,gs,bs=[],[],[]
for y in range(ys,ye,max(2,int(h*.01))):
  for x in range(int(w*.40),int(w*.70),max(3,int(w*.02))):
    r,g,b=im.getpixel((x,y))[:3]
    rs.append(r);gs.append(g);bs.append(b)
mean=(sum(rs)+sum(gs)+sum(bs))/(3*max(1,len(rs)))
br=sum(b-r for r,b in zip(rs,bs))/max(1,len(rs))
blueish=sum(1 for r,g,b in zip(rs,gs,bs) if b>r+12 and b>g-8)/max(1,len(rs))
print(json.dumps({'mean':mean,'blueLead':br,'blueFrac':blueish,'samples':len(rs)}))`,
    ],
    { encoding: 'utf8' },
  )
  return JSON.parse(py.stdout?.trim() || '{"mean":255,"blueLead":0,"blueFrac":0}')
}

function valleyMountainBandBrightness(imagePath) {
  const py = spawnSync(
    'python3',
    [
      '-c',
      `from PIL import Image
import json
im=Image.open(${JSON.stringify(imagePath)})
w,h=im.size
ys,ye=int(h*.24),int(h*.56)
lums=[]
for y in range(ys,ye,max(3,int(h*.012))):
  for x in range(int(w*.1),int(w*.9),max(5,int(w*.022))):
    r,g,b=im.getpixel((x,y))[:3]
    lums.append(0.299*r+0.587*g+0.114*b)
mean=sum(lums)/max(1,len(lums))
white=255.0
print(json.dumps({'mean':mean,'white':white,'samples':len(lums)}))`,
    ],
    { encoding: 'utf8' },
  )
  return JSON.parse(py.stdout?.trim() || '{"mean":255,"white":255}')
}

function killStaleE2eProcesses() {
  try {
    execSync(`lsof -ti tcp:${port} 2>/dev/null | xargs kill -9 2>/dev/null`, { stdio: 'ignore', shell: '/bin/bash' })
  } catch { /* none */ }
  try {
    execSync(`pkill -f 'vite preview.*${port}' 2>/dev/null`, { stdio: 'ignore', shell: '/bin/bash' })
  } catch { /* none */ }
  try {
    execSync(`pkill -f 'Google Chrome.*--headless' 2>/dev/null`, { stdio: 'ignore', shell: '/bin/bash' })
  } catch { /* none */ }
}
const templates = ['empty', 'arena', 'platformer', 'playground', 'beacon', 'course', 'valley', 'laboratory']

const printScene = {
  version: 2,
  name: 'Print Check',
  settings: { time: 15 },
  actors: [
    {
      kind: 'PlayerStart', name: 'Player Start', color: '#6ee7b7', pawn: 'first',
      position: [0, 1, 4], rotation: [0, 0, 0], scale: [1, 1, 1], visible: true, behaviors: [],
    },
    {
      kind: 'Crate', name: 'Printer', color: '#b47846',
      position: [2, 0, 2], rotation: [0, 0, 0], scale: [1, 1, 1], visible: true, behaviors: [],
      blueprint: {
        nodes: [
          { id: 'start', type: 'OnStart', x: 40, y: 40 },
          { id: 'say', type: 'Print', x: 280, y: 40, values: { text: 'STRATA_PRINT_OK', value: 0 } },
        ],
        wires: [{ id: 'wire', from: 'start', fromPin: 'then', to: 'say', toPin: 'exec' }],
      },
    },
  ],
}

function arenaTargets() {
  const sphere = (x, z, y) => ({ x, y: y + 0.5, z })
  const crate = (x, z, y, scale) => ({ x, y: y + 0.55 * scale, z })
  return [
    sphere(-2.5, -2.3, 4),
    sphere(2.7, -3.1, 1.7),
    sphere(0.2, -1.1, 2.3),
    crate(-3.3, 1.1, 0.55, 0.65),
    sphere(2.8, 0.2, 2.45),
    crate(1.2, -3.2, 0.55, 0.55),
  ]
}

async function loadChromium() {
  const require = createRequire(import.meta.url)
  try {
    return require('playwright-core').chromium
  } catch { /* not installed in this repo */ }
  const files = [
    process.env.PLAYWRIGHT_CORE && join(process.env.PLAYWRIGHT_CORE, 'index.mjs'),
    '/Users/arjunkshah21/formloom-videos/flyover/node_modules/playwright-core/index.mjs',
    '/Users/arjunkshah21/Downloads/sc-launch-check/node_modules/playwright-core/index.mjs',
    '/Users/arjunkshah21/Movies/monid-clips/work/node_modules/playwright-core/index.mjs',
  ].filter(Boolean)
  for (const file of files) {
    if (!existsSync(file)) continue
    return (await import(pathToFileURL(file).href)).chromium
  }
  throw new Error('playwright-core was not found. Set PLAYWRIGHT_CORE to an existing install. This repo does not npm-install it.')
}

function startPreview() {
  const editor = join(root, 'dist', 'editor', 'index.html')
  if (!existsSync(editor)) throw new Error('dist/ is missing. Run npm run build before npm run test:e2e.')
  const vite = join(root, 'node_modules', 'vite', 'bin', 'vite.js')
  const child = spawn(process.execPath, [vite, 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const ready = new Promise((resolve, reject) => {
    const deadline = Date.now() + 60000
    let started = false
    const finish = () => {
      if (started) return
      started = true
      clearTimeout(timer)
      clearInterval(poll)
      resolve()
    }
    const take = chunk => {
      if (!started && String(chunk).includes(String(port))) finish()
    }
    child.stdout.on('data', take)
    child.stderr.on('data', take)
    const poll = setInterval(() => {
      if (started || Date.now() > deadline) return
      import('node:http')
        .then(({ get }) => {
          get(`http://127.0.0.1:${port}/`, res => {
            res.resume()
            if (!started && res.statusCode && res.statusCode < 500) finish()
          }).on('error', () => {})
        })
        .catch(() => {})
    }, 400)
    const timer = setTimeout(() => {
      if (!started) reject(new Error('vite preview did not start'))
    }, 60000)
    child.once('exit', code => {
      if (!started) {
        clearTimeout(timer)
        clearInterval(poll)
        reject(new Error(`vite preview exited ${code}`))
      }
    })
  })
  return { child, ready }
}

function track(page) {
  const errors = []
  page.on('pageerror', error => errors.push(`pageerror: ${error.message}`))
  page.on('console', message => {
    if (message.type() !== 'error') return
    const text = message.text()
    if (/favicon|\.map(\b|$)|\.map\)|AudioContext encountered an error/i.test(text)) return
    errors.push(`console: ${text}`)
  })
  page.on('dialog', dialog => { void dialog.accept() })
  return errors
}

async function fresh(browser, touch = false) {
  const context = await browser.newContext({
    viewport: touch ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    acceptDownloads: true,
    hasTouch: touch,
    isMobile: touch,
  })
  await context.addInitScript(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get() { return false } })
    Object.defineProperty(document, 'visibilityState', { configurable: true, get() { return 'visible' } })
  })
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  const errors = track(page)
  return { context, page, errors }
}

async function openEditor(page, hash) {
  await page.goto(`${origin}/editor/#${hash}`, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#play')
  await page.waitForFunction(() => {
    const text = document.querySelector('#status')?.textContent ?? ''
    const settled = text === 'Ready' || text.startsWith('Software GPU') || text === 'Shared scene loaded'
    return settled && document.body.inert === false
  }, null, { timeout: 30000 })
  await page.waitForSelector('#canvas canvas')
}

async function enterPlay(page) {
  await page.locator('#play').click()
  await page.waitForFunction(() => /^Playing /.test(document.querySelector('#status')?.textContent ?? ''), null, { timeout: 30000 })
  await page.waitForTimeout(700)
  const status = (await page.locator('#status').innerText()).trim()
  if (/failed|invalid/i.test(status)) throw new Error(`play status: ${status}`)
  return status
}

function assertClean(errors, label) {
  if (!errors.length) return
  throw new Error(`${label} console errors:\n${errors.join('\n')}`)
}

async function readFps(page) {
  return page.evaluate(() => {
    const fromData = Number(document.querySelector('#view')?.dataset.perfFps ?? '')
    if (Number.isFinite(fromData) && fromData > 0 && fromData <= 240) return fromData
    const text = document.querySelector('#fps')?.textContent ?? ''
    const match = text.match(/(\d+)\s*FPS/i)
    return match ? Number(match[1]) : NaN
  })
}

async function waitPlayReady(page) {
  await page.waitForFunction(() => window.__strataE2e?.playReady?.() === true, null, { timeout: 45000 })
}

/** Fixed 1/60 s play steps (physics/AI), sampling a view dataset each frame. */
async function simulatePlaySamples(page, frames, dataset) {
  await waitPlayReady(page)
  await page.evaluate(async () => {
    const restart = window.__strataE2e?.restartPlay
    if (!restart) throw new Error('__strataE2e.restartPlay missing')
    const ok = await restart()
    if (!ok) throw new Error('play restart failed')
  })
  await waitPlayReady(page)
  return page.evaluate(({ frames: count, dataset: key }) => {
    const advance = window.__strataE2e?.advancePlay
    if (!advance) throw new Error('__strataE2e.advancePlay missing')
    const samples = []
    for (let index = 0; index < count; index++) {
      if (advance(1) < 1) break
      const raw = document.querySelector('#view')?.dataset[key]
      if (raw) samples.push(raw)
    }
    return samples
  }, { frames, dataset })
}

async function readPerfAt(page) {
  return Number(await page.locator('#view').getAttribute('data-perf-at')) || 0
}

async function waitPerfSample(page, quality, afterMs = 0) {
  await page.waitForFunction(
    q => document.querySelector('#view')?.dataset.perfQuality === String(q),
    quality,
    { timeout: 15000 },
  )
  await page.waitForFunction(
    ({ q, after }) => {
      const view = document.querySelector('#view')
      if (view?.dataset.perfQuality !== String(q)) return false
      const at = Number(view.dataset.perfAt)
      const fps = Number(view.dataset.perfFps)
      return Number.isFinite(at) && at > after && Number.isFinite(fps) && fps > 0
    },
    { q: quality, after: afterMs },
    { timeout: 20000 },
  )
}

/** @param {'min' | 'max'} mode */
async function sampleFps(page, samples, gapMs, mode) {
  let value = mode === 'min' ? Infinity : 0
  for (let sample = 0; sample < samples; sample++) {
    await page.waitForTimeout(gapMs)
    const fps = await readFps(page)
    if (!Number.isFinite(fps)) continue
    value = mode === 'min' ? Math.min(value, fps) : Math.max(value, fps)
  }
  return value
}

async function setRenderQuality(page, value) {
  await page.locator('#quality').selectOption(String(value))
  await page.evaluate((v) => {
    const select = document.querySelector('#quality')
    if (select) {
      select.value = String(v)
      select.dispatchEvent(new Event('change', { bubbles: true }))
    }
  }, value)
}

async function readPlay(page) {
  const raw = await page.locator('#view').getAttribute('data-play')
  if (!raw) return null
  const [x, y, z, yaw, pitch] = raw.split(',').map(Number)
  if (![x, y, z, yaw, pitch].every(Number.isFinite)) return null
  return { x, y, z, yaw, pitch }
}

function wrap(angle) {
  let value = angle
  while (value > Math.PI) value -= Math.PI * 2
  while (value < -Math.PI) value += Math.PI * 2
  return value
}

async function testTemplates(browser) {
  for (const name of templates) {
    const { context, page, errors } = await fresh(browser)
    try {
      await openEditor(page, `template=${name}`)
      const status = await enterPlay(page)
      if (!status.startsWith('Playing ') && !status.startsWith('Lowered render quality')) throw new Error(`${name} status: ${status}`)
      await page.waitForTimeout(400)
      assertClean(errors, name)
    } finally {
      await context.close()
    }
  }
}

async function testPrint(browser) {
  const { context, page, errors } = await fresh(browser)
  try {
    await openEditor(page, 'template=empty')
    await page.locator('#file').setInputFiles({
      name: 'print-check.strata.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(printScene)),
    })
    await page.waitForFunction(() => document.querySelector('#project')?.textContent === 'Print Check' && document.body.inert === false)
    await enterPlay(page)
    await page.waitForFunction(() => (document.querySelector('#bp-log')?.textContent ?? '').includes('STRATA_PRINT_OK'))
    assertClean(errors, 'print')
  } finally {
    await context.close()
  }
}

async function testShare(browser) {
  const { context, page, errors } = await fresh(browser)
  try {
    await openEditor(page, 'template=empty')
    await page.locator('#sceneName').evaluate(input => {
      input.value = 'Round Trip'
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await page.waitForFunction(() => document.querySelector('#project')?.textContent === 'Round Trip')
    await page.locator('#share').click()
    await page.waitForFunction(() => (document.querySelector('#editLink')?.value ?? '').includes('#scene='))
    const link = await page.locator('#editLink').inputValue()
    if (!link.includes('#scene=')) throw new Error(`edit link missing scene: ${link}`)
    await page.goto(link, { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => document.querySelector('#status')?.textContent === 'Shared scene loaded' && document.body.inert === false, null, { timeout: 30000 })
    await page.waitForFunction(() => document.querySelector('#sceneName')?.value === 'Round Trip' && document.querySelector('#project')?.textContent === 'Round Trip', null, { timeout: 15000 })
    const name = (await page.locator('#project').innerText()).trim()
    const field = await page.locator('#sceneName').inputValue()
    if (name !== 'Round Trip' || field !== 'Round Trip') throw new Error(`share round-trip restored "${name}" / "${field}"`)
    assertClean(errors, 'share')
  } finally {
    await context.close()
  }
}

async function testExport(browser) {
  const { context, page, errors } = await fresh(browser)
  try {
    await openEditor(page, 'template=empty')
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#exportHtml').click(),
    ])
    const file = await download.path()
    if (!file) throw new Error('HTML download was empty')
    const html = readFileSync(file, 'utf8')
    if (!html.includes('__strataBoot') || !html.includes('Empty')) throw new Error('standalone HTML did not inline the runtime')
    const boot = await context.newPage()
    const bootErrors = track(boot)
    await boot.route('**/exported.html', route => route.fulfill({
      status: 200,
      contentType: 'text/html; charset=utf-8',
      body: html,
    }))
    await boot.goto(`${origin}/exported.html`, { waitUntil: 'domcontentloaded' })
    await boot.waitForSelector('#stage canvas', { timeout: 30000 })
    await boot.waitForFunction(() => /First person/.test(document.querySelector('#hint')?.textContent ?? ''), null, { timeout: 30000 })
    await boot.waitForFunction(() => {
      const clock = [...document.querySelectorAll('#hud b')].map(node => node.textContent ?? '').find(text => text.endsWith('s'))
      return !!clock && clock !== '0.0s'
    }, null, { timeout: 10000 })
    assertClean(errors, 'export editor')
    assertClean(bootErrors, 'export boot')
  } finally {
    await context.close()
  }
}

async function testUndo(browser) {
  const { context, page, errors } = await fresh(browser)
  try {
    await openEditor(page, 'template=empty')
    await page.waitForFunction(() => document.querySelector('#cards')?.querySelectorAll('button').length >= 10)
    if ((await page.locator('#count').innerText()).trim() !== '1') throw new Error('empty template did not start with one actor')
    await page.locator('#cards button').first().click()
    await page.waitForFunction(() => document.querySelector('#count')?.textContent === '2')
    await page.locator('#delete').click()
    await page.waitForFunction(() => document.querySelector('#count')?.textContent === '1')
    await page.locator('#undo').click()
    await page.waitForFunction(() => document.querySelector('#count')?.textContent === '2')
    if (!(await page.locator('#list').innerText()).includes('Tower')) throw new Error('undo did not restore the Tower')
    await page.locator('#redo').click()
    await page.waitForFunction(() => document.querySelector('#count')?.textContent === '1')
    if ((await page.locator('#list').innerText()).includes('Tower')) throw new Error('redo did not remove the Tower')
    assertClean(errors, 'undo')
  } finally {
    await context.close()
  }
}

const pointer = { x: 0, y: 0 }

async function lockPointer(page) {
  const box = await page.locator('#canvas canvas').boundingBox()
  if (!box) throw new Error('play canvas is missing')
  pointer.x = box.x + box.width / 2
  pointer.y = box.y + box.height * 0.62
  await page.evaluate(() => {
    const canvas = document.querySelector('#canvas canvas')
    const request = canvas.requestPointerLock.bind(canvas)
    canvas.requestPointerLock = function requestLock(options) {
      const pending = request(options)
      pending?.then?.(() => { window.__lock = 'ok' }, error => { window.__lock = error?.message || String(error) })
      return pending
    }
  })
  await page.mouse.click(pointer.x, pointer.y)
  try {
    await page.waitForFunction(() => document.pointerLockElement?.tagName === 'CANVAS', null, { timeout: 3000 })
  } catch (error) {
    const reason = await page.evaluate(() => window.__lock || 'no requestPointerLock result')
    throw new Error(`pointer lock failed (${reason})`, { cause: error })
  }
}

async function lookAt(page, target) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const pose = await readPlay(page)
    if (!pose) throw new Error('player pose was not published')
    const dx = target.x - pose.x
    const dy = target.y - pose.y
    const dz = target.z - pose.z
    const wantYaw = Math.atan2(-dx, -dz)
    const wantPitch = Math.atan2(dy, Math.hypot(dx, dz))
    const dYaw = wrap(wantYaw - pose.yaw)
    const dPitch = wantPitch - pose.pitch
    if (Math.hypot(dYaw, dPitch) < 0.035) return
    const moveX = -dYaw / 0.0032
    const moveY = -dPitch / 0.0032
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(moveX), Math.abs(moveY)) / 48))
    for (let step = 1; step <= steps; step++) {
      await page.mouse.move(pointer.x + (moveX * step) / steps, pointer.y + (moveY * step) / steps)
    }
    pointer.x += moveX
    pointer.y += moveY
    await page.waitForTimeout(40)
  }
}

async function shoot(page) {
  await page.mouse.down()
  await page.mouse.up()
  await page.waitForTimeout(60)
}

async function scoreOf(page) {
  const text = (await page.locator('#score').innerText()).trim()
  const [got, total] = text.split('/').map(part => Number.parseInt(part.trim(), 10))
  return { got, total, text }
}

async function testArena(browser) {
  const { context, page, errors } = await fresh(browser)
  try {
    await openEditor(page, 'template=arena')
    await enterPlay(page)
    await page.waitForFunction(() => document.querySelector('#view')?.dataset.play)
    let last = null
    let steady = 0
    for (let frame = 0; frame < 50 && steady < 4; frame++) {
      const pose = await readPlay(page)
      if (pose && last !== null && Math.abs(pose.y - last) < 0.04) steady++
      else steady = 0
      last = pose?.y ?? null
      await page.waitForTimeout(50)
    }
    await lockPointer(page)
    const targets = arenaTargets()
    for (const target of targets) {
      const before = await scoreOf(page)
      let cleared = false
      const offsets = [
        [0, 0, 0],
        [0, 0.35, 0],
        [0, -0.25, 0],
        [0.35, 0, 0],
        [-0.35, 0, 0],
      ]
      for (const [ox, oy, oz] of offsets) {
        await lookAt(page, { x: target.x + ox, y: target.y + oy, z: target.z + oz })
        await shoot(page)
        const after = await scoreOf(page)
        if (after.got > before.got) {
          cleared = true
          break
        }
      }
      if (!cleared) {
        const pose = await readPlay(page)
        const status = await page.locator('#status').innerText()
        throw new Error(`missed a target at ${JSON.stringify(target)} from ${JSON.stringify(pose)} (${status})`)
      }
    }
    const finalScore = await scoreOf(page)
    if (finalScore.got !== 6 || finalScore.total !== 6) throw new Error(`arena score ${finalScore.text}`)
    const banner = await page.locator('#banner').innerText()
    if (!banner.includes('Level complete')) throw new Error(`arena banner: ${banner}`)
    assertClean(errors, 'arena')
  } finally {
    await context.close()
  }
}

async function setAxis(page, selector, value) {
  await page.locator(selector).evaluate((input, next) => {
    input.value = String(next)
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }, Math.round(value * 1000) / 1000)
  await page.waitForSelector(selector)
}

async function selectActor(page, query) {
  await page.locator('#search').fill(query)
  await page.locator('#list .row').filter({ hasText: query }).first().locator('button.name').click()
  await page.waitForSelector('#position0')
}

function smoothRise(samples) {
  let best = 0
  for (let start = 0; start < samples.length; start++) {
    let peak = samples[start]
    for (let index = start + 1; index < samples.length; index++) {
      if (samples[index] - samples[index - 1] > 2.5) break
      peak = Math.max(peak, samples[index])
    }
    best = Math.max(best, peak - samples[start])
  }
  return best
}

async function testPad(browser) {
  const { context, page, errors } = await fresh(browser)
  try {
    await openEditor(page, 'template=course')
    await selectActor(page, 'Pad')
    const pad = {
      x: Number(await page.locator('#position0').inputValue()),
      y: Number(await page.locator('#position1').inputValue()),
      z: Number(await page.locator('#position2').inputValue()),
    }
    if (![pad.x, pad.y, pad.z].every(Number.isFinite)) throw new Error('could not read the Sky Course pad')
    await selectActor(page, 'Spawn')
    await setAxis(page, '#position0', pad.x)
    await setAxis(page, '#position1', pad.y)
    await setAxis(page, '#position2', pad.z)
    await enterPlay(page)
    const playRows = await simulatePlaySamples(page, 300, 'play')
    const samples = playRows.map(row => Number(row.split(',')[1])).filter(Number.isFinite)
    const rise = smoothRise(samples)
    if (rise < 3.5) {
      const low = Math.min(...samples)
      const high = Math.max(...samples)
      throw new Error(`Sky Course pad rise ${rise.toFixed(2)} m (samples ${low.toFixed(2)}..${high.toFixed(2)}, pad y ${pad.y})`)
    }
    assertClean(errors, 'jump pad')
  } finally {
    await context.close()
  }
}

function actor(kind, x, z, y = 0, extra = {}) {
  return {
    kind,
    name: kind,
    color: '#b4c5d6',
    position: [x, y, z],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    visible: true,
    behaviors: [],
    ...extra,
  }
}

const patrolScene = {
  version: 2,
  name: 'Enemy Patrol',
  settings: { time: 14 },
  actors: [
    actor('PlayerStart', 0, 16, 1, { name: 'Player Start', pawn: 'first', color: '#6ee7b7' }),
    actor('Waypoint', -3, 0, 0, { id: 'wp-a', name: 'Waypoint A' }),
    actor('Waypoint', 3, 0, 0, { id: 'wp-b', name: 'Waypoint B' }),
    actor('Enemy', -3, 0, 0, {
      id: 'foe',
      name: 'Enemy',
      color: '#ff6688',
      sight: 2,
      speed: 3.6,
      catchRadius: 1.2,
      patrol: ['wp-a', 'wp-b'],
    }),
  ],
}

const chaseScene = {
  version: 2,
  name: 'Enemy Chase',
  settings: { time: 14 },
  actors: [
    actor('PlayerStart', 0, 8, 1, { name: 'Player Start', pawn: 'first', color: '#6ee7b7' }),
    actor('Enemy', 0, 0, 0, { id: 'foe', name: 'Enemy', color: '#ff6688', sight: 12, speed: 3.2, catchRadius: 1.2 }),
  ],
}

async function testTerrain(browser) {
  const { context, page, errors } = await fresh(browser)
  try {
    await openEditor(page, 'template=beacon')
    const before = Number(await page.locator('#view').getAttribute('data-terrain-peak'))
    if (!Number.isFinite(before)) throw new Error('terrain probe missing')
    await page.locator('#sculpt').click()
    await page.waitForSelector('#brush:not([hidden])')
    const hit = await page.evaluate(() => window.__strataTerrainHit?.() ?? null)
    if (!hit) throw new Error('could not find terrain under the viewport')
    await page.mouse.move(hit.x, hit.y)
    await page.mouse.down()
    await page.waitForTimeout(1200)
    await page.mouse.up()
    await page.waitForFunction(() => document.querySelector('#status')?.textContent === 'Sculpted terrain', null, { timeout: 15000 })
    const after = Number(await page.locator('#view').getAttribute('data-terrain-peak'))
    if (!Number.isFinite(after) || after <= before + 0.02) throw new Error(`terrain peak ${before} -> ${after}`)
    assertClean(errors, 'terrain sculpt')
  } finally {
    await context.close()
  }
}

async function testGlbImport(browser) {
  if (!existsSync(triangleGlb)) throw new Error('missing e2e/fixtures/triangle.glb')
  const { context, page, errors } = await fresh(browser)
  try {
    await openEditor(page, 'template=empty')
    const before = Number((await page.locator('#count').innerText()).trim())
    await page.evaluate(() => {
      const input = document.getElementById('file')
      input.accept = '.glb'
    })
    await page.locator('#file').setInputFiles(triangleGlb)
    await page.waitForFunction(count => Number(document.querySelector('#count')?.textContent) > count, before, { timeout: 30000 })
    await page.waitForFunction(() => document.querySelector('#content')?.querySelectorAll('button').length >= 1, null, { timeout: 15000 })
    await page.locator('#tabContent').click()
    const content = await page.locator('#content').innerText()
    if (!/triangle|model/i.test(content)) throw new Error(`GLB import did not reach content browser: ${content.slice(0, 80)}`)
    assertClean(errors, 'glb import')
  } finally {
    await context.close()
  }
}

async function testAudioImport(browser) {
  if (!existsSync(beepWav)) throw new Error('missing e2e/fixtures/beep.wav')
  const { context, page, errors } = await fresh(browser)
  try {
    await openEditor(page, 'template=empty')
    await page.evaluate(() => {
      const input = document.getElementById('media')
      input.dataset.kind = 'audio'
      input.accept = 'audio/*'
    })
    await page.locator('#media').setInputFiles(beepWav)
    await page.waitForFunction(() => document.body.inert === false, null, { timeout: 30000 })
    await page.locator('#tabContent').click()
    const content = await page.locator('#content').innerText()
    if (!/beep|audio/i.test(content)) throw new Error(`audio import missing from content: ${content.slice(0, 80)}`)
    assertClean(errors, 'audio import')
  } finally {
    await context.close()
  }
}

function parseEnemy(raw) {
  if (!raw) return null
  const [x, y, z] = raw.split(',').map(Number)
  if (![x, y, z].every(Number.isFinite)) return null
  return { x, y, z }
}

async function loadScene(page, scene, label) {
  await page.locator('#file').setInputFiles({
    name: `${label}.strata.json`,
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(scene)),
  })
  await page.waitForFunction(
    name => document.querySelector('#project')?.textContent === name && document.body.inert === false,
    scene.name,
    { timeout: 30000 },
  )
}

async function testEnemy(browser) {
  {
    const { context, page, errors } = await fresh(browser)
    try {
      await openEditor(page, 'template=empty')
      await loadScene(page, patrolScene, 'patrol')
      await enterPlay(page)
      const enemyRows = await simulatePlaySamples(page, 420, 'enemy')
      const patrol = enemyRows.map(parseEnemy).filter(Boolean)
      if (patrol.length < 8) throw new Error('enemy pose was not published')
      const travel = Math.hypot(patrol.at(-1).x - patrol[0].x, patrol.at(-1).z - patrol[0].z)
      if (travel < 1.0) throw new Error(`enemy patrol travel ${travel.toFixed(2)} m`)
      assertClean(errors, 'enemy patrol')
    } finally {
      await context.close()
    }
  }
  {
    const { context, page, errors } = await fresh(browser)
    try {
      await openEditor(page, 'template=empty')
      await loadScene(page, chaseScene, 'chase')
      await enterPlay(page)
      const chaseRows = await simulatePlaySamples(page, 200, 'enemy')
      let z = undefined
      for (const row of chaseRows) {
        const pose = parseEnemy(row)
        if (pose) z = Math.max(z ?? pose.z, pose.z)
      }
      if (z === undefined || z < 0.9) throw new Error(`enemy chase z ${z ?? 'missing'}`)
      assertClean(errors, 'enemy chase')
    } finally {
      await context.close()
    }
  }
}

async function testSkyEnv(browser) {
  const { context, page, errors } = await fresh(browser)
  try {
    await openEditor(page, 'template=empty')
    await page.locator('#world').click()
    await page.locator('#cycle').check()
    const keys = new Set()
    const until = Date.now() + 2800
    while (Date.now() < until) {
      const key = await page.locator('#view').getAttribute('data-env')
      if (key) keys.add(key)
      await page.waitForTimeout(120)
    }
    if (keys.size < 2) throw new Error(`day/night sky probe keys ${keys.size}`)
    assertClean(errors, 'sky env')
  } finally {
    await context.close()
  }
}

async function testTouch(browser) {
  const { context, page, errors } = await fresh(browser, true)
  try {
    await openEditor(page, 'template=empty')
    await enterPlay(page)
    await page.waitForSelector('#touch:not([hidden])')
    const before = await readPlay(page)
    const move = await page.locator('#touchMove').boundingBox()
    if (!move) throw new Error('touch move pad missing')
    const cx = move.x + move.width / 2
    const cy = move.y + move.height / 2
    await page.mouse.move(cx, cy)
    await page.mouse.down()
    await page.mouse.move(cx, cy - 38, { steps: 6 })
    await page.waitForTimeout(520)
    await page.mouse.up()
    await page.waitForTimeout(600)
    const after = await readPlay(page)
    if (!before || !after) throw new Error('touch play pose missing')
    const moved = Math.hypot(after.x - before.x, after.z - before.z)
    if (moved < 0.35) throw new Error(`touch move ${moved.toFixed(2)} m`)
    assertClean(errors, 'touch')
  } finally {
    await context.close()
  }
}

async function testEditorChrome(browser) {
  const { context, page, errors } = await fresh(browser)
  try {
    await context.addInitScript(() => {
      localStorage.removeItem('strata.editor.layout.v1')
    })
    await openEditor(page, 'template=empty')
    const grip = await page.locator('.dock-resize-left').boundingBox()
    if (!grip) throw new Error('dock resize handle missing')
    await page.mouse.move(grip.x + 3, grip.y + 40)
    await page.mouse.down()
    await page.mouse.move(grip.x + 70, grip.y + 40)
    await page.mouse.up()
    const layout = await page.evaluate(() => JSON.parse(document.body.dataset.dockLayout ?? '{}'))
    if (!layout.left || layout.left < 180) throw new Error(`dock layout not saved: ${JSON.stringify(layout)}`)
    await page.locator('#outliner .dock-toggle').click()
    await page.waitForFunction(() => document.body.classList.contains('dock-outliner-off'))
    await page.locator('#viewShading').selectOption('wireframe')
    await page.waitForFunction(() => document.querySelector('#view')?.dataset.viewShading === 'wireframe')
    await page.locator('#viewAngle').selectOption('top')
    await page.waitForFunction(() => document.querySelector('#view')?.dataset.viewAngle === 'top')
    await page.locator('#viewStatsToggle').click()
    await page.waitForFunction(() => document.querySelector('#view')?.dataset.statsOverlay === '1')
    await page.locator('#file').setInputFiles({
      name: 'print-check.strata.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(printScene)),
    })
    await page.waitForFunction(() => document.querySelector('#project')?.textContent === 'Print Check')
    await enterPlay(page)
    await page.waitForFunction(() => Number(document.querySelector('#outputLog')?.dataset.lineCount ?? 0) >= 1)
    await page.keyboard.press('Control+p')
    await page.waitForSelector('#commandPalette:not([hidden])')
    await page.locator('#commandInput').fill('Undo')
    await page.waitForFunction(() => Number(document.querySelector('#commandPalette')?.dataset.resultCount ?? 0) >= 1)
    await page.keyboard.press('Escape')
    await page.locator('#importGlb').click()
    await page.locator('#file').setInputFiles(triangleGlb)
  await page.waitForFunction(() => document.querySelector('#content img[data-thumb="1"]') !== null, null, { timeout: 30000 })
    assertClean(errors, 'editor chrome')
  } finally {
    await context.close()
  }
}

async function testValleyGltf(browser) {
  const { context, page, errors } = await fresh(browser)
  try {
    await openEditor(page, 'template=valley')
    await enterPlay(page)
    await page.waitForFunction(() => {
      const raw = document.querySelector('#view')?.dataset.gltfReady ?? ''
      const total = Number(document.querySelector('#view')?.dataset.gltfAssets ?? '0')
      const [ready, need] = raw.split('/').map(Number)
      return total >= 8 && need >= 8 && ready === need
    }, null, { timeout: 45000 })
    await page.waitForFunction(() => {
      const backdrop = window.__strataE2e?.valleyBackdropReport?.()
      return backdrop?.ok && backdrop.meshes >= 2 && backdrop.sky
    }, null, { timeout: 45000 })
    const backdrop = await page.evaluate(() => window.__strataE2e?.valleyBackdropReport?.())
    if (!backdrop?.ok || backdrop.meshes < 2 || !backdrop.sky) {
      throw new Error(`valley backdrop meshes: ${JSON.stringify(backdrop)}`)
    }
    assertClean(errors, 'valley glTF')
  } finally {
    await context.close()
  }
}

async function testValleyHeroSky(browser) {
  const { context, page, errors } = await fresh(browser)
  try {
    await openEditor(page, 'template=valley')
    await page.evaluate(() => window.__strataE2e?.lockQuality?.())
    await setRenderQuality(page, '2')
    await page.waitForTimeout(2000)
    await page.click('#simulate', { force: true })
    await page.waitForFunction(() => (document.querySelector('#status')?.textContent ?? '').startsWith('Simulating'), null, { timeout: 180000 })
    await page.waitForFunction(() => {
      const raw = document.querySelector('#view')?.dataset.gltfReady ?? ''
      const [ready, need] = raw.split('/').map(Number)
      return need >= 8 && ready === need
    }, null, { timeout: 60000 })
    await page.waitForTimeout(3500)
    await page.waitForFunction(() => (document.querySelector('#view')?.dataset.env ?? '').includes('valley_sky'), null, { timeout: 60000 })
    await page.evaluate(() => {
      window.__strataE2e?.stageValleyHero?.()
      window.__strataE2e?.hideCaptureMarkers?.()
    })
    await page.waitForTimeout(4200)
    const mtn = await page.evaluate(() => window.__strataE2e?.valleyMountainFrustum?.())
    if (!mtn || mtn.rings < 2 || mtn.inFrustum < 2 || mtn.islands !== 0) {
      throw new Error(`valley backdrop mountains frustum: ${JSON.stringify(mtn)}`)
    }
    const canvas = page.locator('#canvas canvas')
    const canvasCount = await canvas.count()
    if (canvasCount !== 1) throw new Error(`valley hero sky expected one WebGL canvas, found ${canvasCount}`)
    const box = await canvas.boundingBox()
    if (!box || box.width < 640 || box.height < 360) {
      throw new Error(`valley hero sky canvas too small: ${JSON.stringify(box)}`)
    }
    const shot = joinPath(tmpdir(), `strata-valley-sky-${Date.now()}.png`)
    await canvas.screenshot({ path: shot })
    const warm = valleyWarmHighlightScore(shot)
    if (!warm.score || warm.score < 40 || (warm.warmPixels ?? 0) < 8) {
      const diag = await page.evaluate(() => window.__strataE2e?.valleySceneDiag?.())
      throw new Error(`valley hero lacks golden-hour warm highlights (r-b=${warm.score ?? 0}, warmPx=${warm.warmPixels ?? 0}, need r-b≥40 & ≥8 px): ${JSON.stringify({ warm, diag })}`)
    }
    const band = valleyMountainBandBrightness(shot)
    if (!band.mean || band.mean >= band.white - 4) {
      throw new Error(`valley mountains look flat white (band mean ${band.mean?.toFixed?.(1)} vs white ${band.white}): ${JSON.stringify(band)}`)
    }
    const skyBand = valleySkyBandColor(shot)
    if (!skyBand.mean || skyBand.mean >= 236 || (skyBand.blueLead ?? 0) < 12 || (skyBand.blueFrac ?? 0) < 0.35) {
      throw new Error(`valley hero sky looks flat white (upper-center band mean ${skyBand.mean?.toFixed?.(1)}, b-r ${skyBand.blueLead?.toFixed?.(1)}, blue px ${(skyBand.blueFrac * 100)?.toFixed?.(0)}%): ${JSON.stringify(skyBand)}`)
    }
    assertClean(errors, 'valley hero sky')
  } finally {
    await context.close()
  }
}

async function testValleyPawnWalk(browser) {
  const { context, page, errors } = await fresh(browser)
  const shotPath = joinPath(root, 'docs/shots/play-walk.jpg')
  try {
    await openEditor(page, 'template=valley')
    await enterPlay(page)
    await page.waitForFunction(() => {
      const raw = document.querySelector('#view')?.dataset.gltfReady ?? ''
      const [ready, need] = raw.split('/').map(Number)
      return need >= 8 && ready === need
    }, null, { timeout: 45000 })
    await waitPlayReady(page)
  const start = await readPlay(page)
    if (!start) throw new Error('valley play pose missing')
    // Hero spawn looks out across the railing; walk along the pier instead.
    const pierYaw = Number(process.env.PIER_YAW_OFFSET ?? Math.PI / 2)
    await page.evaluate((yaw) => {
      window.__strataE2e?.setPlayLook?.(yaw, 0)
      window.__strataE2e?.setPlayKeys?.(['w'])
    }, start.yaw + pierYaw)
    let seenWalk = false
    for (let step = 0; step < 360; step++) {
      await page.evaluate(() => {
        window.__strataE2e?.setPlayKeys?.(['w'])
        window.__strataE2e?.advancePlay?.(1)
      })
      const anim = await page.locator('#view').getAttribute('data-pawn-anim')
      if (anim === 'walk' || anim === 'run') seenWalk = true
    }
    await page.evaluate(() => {
      window.__strataE2e?.setPlayKeys?.(['w', 'shift'])
    })
    for (let step = 0; step < 80; step++) {
      await page.evaluate(() => window.__strataE2e?.advancePlay?.(1))
    }
    let seenRun = false
    for (let step = 0; step < 40; step++) {
      await page.evaluate(() => window.__strataE2e?.advancePlay?.(1))
      const anim = await page.locator('#view').getAttribute('data-pawn-anim')
      if (anim === 'run') seenRun = true
    }
    await page.evaluate(() => window.__strataE2e?.setPlayKeys?.(['w', ' ']))
    for (let step = 0; step < 36; step++) {
      await page.evaluate(() => window.__strataE2e?.advancePlay?.(1))
    }
    const jumped = await page.locator('#view').getAttribute('data-pawn-anim')
    const end = await readPlay(page)
    if (!end) throw new Error('valley play end pose missing')
    const travel = Math.hypot(end.x - start.x, end.z - start.z)
    if (!seenWalk) throw new Error('pawn never entered walk blend')
    if (travel < 2) throw new Error(`valley pier walk ${travel.toFixed(2)} m (start ${JSON.stringify(start)} end ${JSON.stringify(end)})`)
    if (!seenRun) throw new Error('pawn never entered run blend')
    if (jumped !== 'jump' && jumped !== 'idle' && jumped !== 'walk') {
      throw new Error(`unexpected pawn anim after jump ${jumped}`)
    }
    await page.evaluate(() => {
      window.__strataE2e?.setPlayKeys?.(['w'])
      window.__strataE2e?.lockQuality?.()
    })
    await page.locator('#quality').selectOption('2')
    const pose = await readPlay(page)
    if (pose) {
      await page.evaluate(p => {
        window.__strataE2e?.setPlayLook?.(p.yaw, -0.2)
      }, pose)
    }
    for (let step = 0; step < 48; step++) {
      await page.evaluate(() => window.__strataE2e?.advancePlay?.(1))
    }
    await page.waitForTimeout(600)
    await page.evaluate(async () => {
      for (let frame = 0; frame < 12; frame++) {
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      }
    })
    mkdirSync(joinPath(root, 'docs/shots'), { recursive: true })
    await page.evaluate(() => {
      document.querySelector('#hint')?.setAttribute('hidden', '')
      document.querySelector('#fps')?.setAttribute('hidden', '')
      document.querySelector('#hud')?.setAttribute('hidden', '')
      const hud = document.querySelector('#gameHud')
      if (hud) hud.style.visibility = 'hidden'
    })
    await page.evaluate(() => {
      window.__strataE2e?.hidePlayChrome?.()
    })
    await page.locator('#canvas canvas').screenshot({ path: shotPath, type: 'jpeg', quality: 86 })
    assertClean(errors, 'valley pawn walk')
  } finally {
    await context.close()
  }
}

async function testValleyPerf(browser) {
  const { context, page, errors } = await fresh(browser)
  try {
    await openEditor(page, 'template=valley')
    await setRenderQuality(page, '0')
    await enterPlay(page)
    await page.waitForFunction(() => {
      const raw = document.querySelector('#view')?.dataset.gltfReady ?? ''
      const total = Number(document.querySelector('#view')?.dataset.gltfAssets ?? '0')
      const [ready, need] = raw.split('/').map(Number)
      return total >= 8 && need >= 8 && ready === need
    }, null, { timeout: 45000 })
    await page.waitForTimeout(4500)
    const worst = await sampleFps(page, 28, 600, 'min')
    if (!Number.isFinite(worst) || worst < 30) throw new Error(`valley Play Low FPS min ${worst}`)
    assertClean(errors, 'valley perf')
  } finally {
    await context.close()
  }
}

async function testStressPerf(browser) {
  const { context, page, errors } = await fresh(browser)
  try {
    await openEditor(page, 'template=stress')
  // Low → High → Epic (higher preset = lower FPS). "Medium" maps to World Settings shadow tiers, not this selector.
    const presetFps = []
    let perfAfter = 0
    for (const value of [0, 1, 2]) {
      await setRenderQuality(page, value)
      await waitPerfSample(page, value, perfAfter)
      perfAfter = await readPerfAt(page)
      const peak = await sampleFps(page, 14, 600, 'max')
      presetFps.push(peak)
    }
    const [low, high, epic] = presetFps
    const ratio = 0.9
    if (!Number.isFinite(low) || low < 30) throw new Error(`stress Low FPS ${low}`)
    if (!Number.isFinite(high) || high < 55) throw new Error(`stress High FPS ${high} (want ~60 on Apple Silicon)`)
    if (low < high * ratio) throw new Error(`stress preset FPS ratio: Low ${low} < ${ratio}× High ${high}`)
    if (high < epic * ratio) throw new Error(`stress preset FPS ratio: High ${high} < ${ratio}× Epic ${epic}`)
    await setRenderQuality(page, '0')
    const inst = Number(await page.locator('#view').getAttribute('data-perf-inst'))
    if (!Number.isFinite(inst) || inst < 1500) throw new Error(`expected static instancing, got ${inst}`)
    assertClean(errors, 'stress perf')
  } finally {
    await context.close()
  }
}

async function testLanding(browser) {
  const { context, page, errors } = await fresh(browser)
  try {
    await page.goto(`${origin}/`, { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => document.body.innerText.includes('npm run test:e2e') && document.body.innerText.includes('1008 KB gzipped'))
    await page.waitForTimeout(500)
    assertClean(errors, 'landing')
  } finally {
    await context.close()
  }
}

const tests = [
  ['templates enter Play', testTemplates],
  ['stress scene perf (presets monotonic, Low ≥30, High ~60)', testStressPerf],
  ['Strata Valley perf (Play Low ≥30 FPS)', testValleyPerf],
  ['Strata Valley hero sky + mountains', testValleyHeroSky],
  ['Strata Valley glTF assets', testValleyGltf],
  ['Strata Valley pawn walk + play shot', testValleyPawnWalk],
  ['blueprint Print', testPrint],
  ['share link round-trip', testShare],
  ['HTML export boots', testExport],
  ['undo and redo', testUndo],
  ['FPS arena clear', testArena],
  ['Sky Course jump pad', testPad],
  ['terrain sculpt', testTerrain],
  ['GLB import', testGlbImport],
  ['audio import', testAudioImport],
  ['enemy patrol and chase', testEnemy],
  ['sky env cycle', testSkyEnv],
  ['touch controls', testTouch],
  ['editor chrome round 12', testEditorChrome],
  ['landing copy', testLanding],
]

killStaleE2eProcesses()
const preview = startPreview()
let failed = 0
try {
  await preview.ready
  if (!existsSync(chrome)) throw new Error(`Chrome not found at ${chrome}`)
  const chromium = await loadChromium()
  const browser = await chromium.launch({
    executablePath: chrome,
    headless: true,
    args: [
      '--use-angle=metal',
      '--ignore-gpu-blocklist',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows',
      '--disable-frame-rate-limit',
    ],
  })
  try {
    for (const [name, run] of tests) {
      process.stdout.write(`\n→ ${name}\n`)
      try {
        await run(browser)
        process.stdout.write(`  ok\n`)
      } catch (error) {
        failed++
        process.stdout.write(`  FAIL ${error instanceof Error ? error.message : error}\n`)
      }
    }
  } finally {
    await browser.close()
  }
} finally {
  preview.child.kill('SIGTERM')
}

if (failed) {
  process.stderr.write(`\n${failed} smoke test${failed === 1 ? '' : 's'} failed\n`)
  process.exit(1)
}
process.stdout.write('\nsmoke tests passed\n')
