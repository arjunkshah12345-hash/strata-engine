import { spawn } from 'node:child_process'
import { copyFileSync, existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const port = 41784
const origin = `http://127.0.0.1:${port}`
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

async function loadChromium() {
  const require = createRequire(import.meta.url)
  try { return require('playwright-core').chromium } catch {}
  const files = [
    process.env.PLAYWRIGHT_CORE && join(process.env.PLAYWRIGHT_CORE, 'index.mjs'),
    '/Users/arjunkshah21/formloom-videos/flyover/node_modules/playwright-core/index.mjs',
  ].filter(Boolean)
  for (const file of files) {
    if (!existsSync(file)) continue
    return (await import(pathToFileURL(file).href)).chromium
  }
  throw new Error('playwright-core not found')
}

function startPreview() {
  const vite = join(root, 'node_modules', 'vite', 'bin', 'vite.js')
  const child = spawn(process.execPath, [vite, 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
  const ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('preview timeout')), 90000)
    const take = chunk => {
      if (String(chunk).includes(String(port))) { clearTimeout(timer); resolve() }
    }
    child.stdout.on('data', take)
    child.stderr.on('data', take)
  })
  return { child, ready }
}

const before = join(root, 'docs/shots/before-valley-round26.jpg')
const after = join(root, 'docs/shots/after-valley-round26.jpg')
const hero = join(root, 'public/shots/valley.jpg')
const wide = join(root, 'public/shots/valley-wide.jpg')
if (existsSync(hero)) { try { copyFileSync(hero, before) } catch { /* disk tight — skip before shot */ } }

const preview = startPreview()
await preview.ready
const chromium = await loadChromium()
const browser = await chromium.launch({
  headless: true,
  executablePath: existsSync(chrome) ? chrome : undefined,
  args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-frame-rate-limit'],
})
const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } })
const page = await context.newPage()
page.on('console', msg => { if (msg.type() === 'error') console.error('page', msg.text()) })
page.on('pageerror', err => console.error('pageerror', err))
await page.goto(`${origin}/editor/#template=valley`, { waitUntil: 'domcontentloaded' })
await page.waitForFunction(() => {
  const text = document.querySelector('#status')?.textContent ?? ''
  return text === 'Ready' && document.body.inert === false
}, null, { timeout: 60000 })
await page.evaluate(() => window.__strataE2e?.lockQuality?.())
await page.selectOption('#quality', '2')
await page.waitForTimeout(3200)
await page.locator('#simulate').click({ force: true, noWaitAfter: true, timeout: 60000 })
for (let tick = 0; tick < 150; tick++) {
  const status = await page.evaluate(() => document.querySelector('#status')?.textContent ?? '')
  if (status.startsWith('Simulating')) break
  if (status.includes('Physics failed')) throw new Error(status)
  await page.waitForTimeout(2000)
}
await page.evaluate(() => window.__strataE2e?.lockQuality?.())
await page.waitForFunction(() => {
  const raw = document.querySelector('#view')?.dataset.gltfReady ?? ''
  const total = Number(document.querySelector('#view')?.dataset.gltfAssets ?? '0')
  const [ready, need] = raw.split('/').map(Number)
  return total >= 8 && need >= 8 && ready === need
}, null, { timeout: 60000 })
await page.waitForFunction(() => /^[1-9]\d+x[1-9]\d+x[1-9]\d+$/.test(document.querySelector('#view')?.dataset.terrainPbr ?? ''), null, { timeout: 30000 })
await page.waitForTimeout(4200)
await page.waitForFunction(() => (document.querySelector('#view')?.dataset.env ?? '').includes('valley_sky'), null, { timeout: 60000 })
await page.evaluate(() => {
  window.__strataE2e?.stageValleyHero?.()
  window.__strataE2e?.hideCaptureMarkers?.()
})
await page.waitForTimeout(3200)
await page.evaluate(() => {
  window.__strataE2e?.stageValleyHero?.()
  window.__strataE2e?.hideCaptureMarkers?.()
})
await page.waitForTimeout(2400)
const backdrop = await page.evaluate(() => window.__strataE2e?.valleyBackdropReport?.())
if (!backdrop?.ok || backdrop.meshes < 2 || !backdrop.sky || !backdrop.hit) {
  throw new Error(`valley backdrop check failed: ${JSON.stringify(backdrop)}`)
}
const sky = await page.evaluate(() => {
  const view = document.querySelector('#view')
  const diag = window.__strataE2e?.valleySceneDiag?.()
  return {
    r: Number(view?.dataset.valleySkyR ?? '0'),
    g: Number(view?.dataset.valleySkyG ?? '0'),
    b: Number(view?.dataset.valleySkyB ?? '0'),
    scene: diag?.scene,
    skyMeta: diag?.sky,
  }
})
await page.evaluate(() => window.__strataE2e?.lockQuality?.())
await page.waitForTimeout(1800)
let epicFps = 0
for (let i = 0; i < 8; i++) {
  const fps = await page.evaluate(() => Number(document.querySelector('#view')?.dataset.perfFps ?? '0'))
  if (fps > epicFps) epicFps = fps
  if (epicFps >= 40) break
  await page.waitForTimeout(700)
}
if (epicFps < 8) throw new Error(`valley Epic FPS ${epicFps} (frames stalled)`)
console.log('terrainPbr', await page.evaluate(() => document.querySelector('#view')?.dataset.terrainPbr ?? ''), 'fps', epicFps)
console.log('pawnMaterials', JSON.stringify(await page.evaluate(() => window.__strataE2e?.pawnMaterialReport?.() ?? [])))
console.log('heroCam', JSON.stringify(await page.evaluate(() => window.__strataE2e?.heroDebug?.() ?? null)))
await page.evaluate(() => {
  document.querySelector('#hint')?.setAttribute('hidden', '')
  document.querySelector('#fps')?.setAttribute('hidden', '')
  document.querySelector('#stats')?.setAttribute('hidden', '')
  const hud = document.querySelector('#gameHud')
  if (hud) hud.style.visibility = 'hidden'
  document.querySelector('#hud')?.setAttribute('hidden', '')
})
const canvas = page.locator('#canvas canvas')
await canvas.screenshot({ path: after, type: 'jpeg', quality: 88 })
await canvas.screenshot({ path: hero, type: 'jpeg', quality: 88 })
await page.evaluate(() => {
  window.__strataE2e?.stageValleyWide?.()
  window.__strataE2e?.hideCaptureMarkers?.()
})
await page.waitForTimeout(3200)
await canvas.screenshot({ path: wide, type: 'jpeg', quality: 88 })
const { spawnSync } = await import('node:child_process')
const pyWarm = spawnSync('python3', ['-c', `
from PIL import Image
import json
im=Image.open(${JSON.stringify(hero)})
w,h=im.size
best, warm = -999, 0
step=max(4,int(min(w,h)*.008))
for y in range(0,h,step):
  for x in range(0,w,step):
    r,g,b=im.getpixel((x,y))[:3]
    rb=r-b
    if rb>best: best=rb
    if rb>=40: warm+=1
print(json.dumps({'score':best,'warmPixels':warm}))
`], { encoding: 'utf8' })
const warmShot = pyWarm.stdout?.trim() ? JSON.parse(pyWarm.stdout.trim()) : {}
if (!warmShot.score || warmShot.score < 40 || (warmShot.warmPixels ?? 0) < 8) {
  throw new Error(`valley hero warm highlights: ${JSON.stringify({ sky, warmShot })}`)
}
const pySky = spawnSync('python3', ['-c', `
from PIL import Image
import json
im=Image.open(${JSON.stringify(hero)})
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
print(json.dumps({'mean':mean,'blueLead':br,'blueFrac':blueish,'samples':len(rs)}))
`], { encoding: 'utf8' })
const skyBand = pySky.stdout?.trim() ? JSON.parse(pySky.stdout.trim()) : {}
if (!skyBand.mean || skyBand.mean >= 236 || (skyBand.blueLead ?? 0) < 12 || (skyBand.blueFrac ?? 0) < 0.35) {
  throw new Error(`valley hero sky looks flat white: ${JSON.stringify({ sky, skyBand })}`)
}
await context.close()
await browser.close()
preview.child.kill('SIGTERM')
console.log('saved', before, after, hero, `epicFps=${epicFps}`)