import { spawn, spawnSync } from 'node:child_process'
import { existsSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const port = 41785
const origin = `http://127.0.0.1:${port}`
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const chromium = createRequire(import.meta.url)('playwright-core').chromium

spawnSync('bash', ['-c', `lsof -ti tcp:${port} 2>/dev/null | xargs kill -9 2>/dev/null`])

function startPreview() {
  const vite = join(root, 'node_modules', 'vite', 'bin', 'vite.js')
  const child = spawn(process.execPath, [vite, 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
  const ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('preview timeout')), 120000)
    const take = chunk => {
      if (String(chunk).includes(String(port))) { clearTimeout(timer); resolve() }
    }
    child.stdout.on('data', take)
    child.stderr.on('data', take)
  })
  return { child, ready }
}

async function setRenderQuality(page, value) {
  await page.locator('#quality').selectOption(String(value))
  await page.evaluate(v => {
    const select = document.querySelector('#quality')
    if (select) {
      select.value = String(v)
      select.dispatchEvent(new Event('change', { bubbles: true }))
    }
  }, value)
}

async function waitPerf(page, quality, after) {
  await page.waitForFunction(
    ({ q, after: a }) => {
      const view = document.querySelector('#view')
      if (view?.dataset.perfQuality !== String(q)) return false
      const at = Number(view.dataset.perfAt)
      const fps = Number(view.dataset.perfFps)
      return Number.isFinite(at) && at > a && Number.isFinite(fps) && fps > 0
    },
    { q: quality, after },
    { timeout: 30000 },
  )
}

async function samplePreset(page, renderQ, shadowQ, label) {
  if (shadowQ !== undefined) {
    await page.evaluate(s => {
      const el = document.querySelector('#shadowQuality')
      if (!el) return
      el.value = String(s)
      el.dispatchEvent(new Event('change', { bubbles: true }))
    }, shadowQ)
    await page.waitForTimeout(400)
  }
  await setRenderQuality(page, renderQ)
  const after = Number(await page.locator('#view').getAttribute('data-perf-at')) || 0
  await waitPerf(page, renderQ, after)
  const samples = []
  for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(500)
    const row = await page.evaluate(() => {
      const view = document.querySelector('#view')
      const info = window.__strataRendererInfo?.() ?? {}
      return {
        fps: Number(view?.dataset.perfFps),
        draws: Number(view?.dataset.perfDraws),
        tris: Number(view?.dataset.perfTris),
        inst: Number(view?.dataset.perfInst),
        ms: Number(view?.dataset.perfMs),
        tex: Number(view?.dataset.perfTex),
        programs: Number(view?.dataset.perfPrograms),
        geometries: Number(view?.dataset.perfGeom),
      }
    })
    if (Number.isFinite(row.fps)) samples.push(row)
  }
  const fps = samples.map(s => s.fps)
  const med = fps.slice().sort((a, b) => a - b)[Math.floor(fps.length / 2)] ?? 0
  const last = samples[samples.length - 1] ?? {}
  return { label, renderQ, shadowQ, fpsMedian: med, fpsMin: Math.min(...fps), fpsMax: Math.max(...fps), ...last }
}

const preview = startPreview()
await preview.ready
const browser = await chromium.launch({
  headless: true,
  executablePath: existsSync(chrome) ? chrome : undefined,
  args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--disable-frame-rate-limit'],
})
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
await page.goto(`${origin}/editor/#template=valley`, { waitUntil: 'domcontentloaded' })
await page.waitForFunction(() => document.querySelector('#status')?.textContent === 'Ready' && !document.body.inert, null, { timeout: 180000 })
await page.locator('#play').click()
await page.evaluate(() => window.__strataE2e?.lockQuality?.())
await page.waitForFunction(() => /^Playing /.test(document.querySelector('#status')?.textContent ?? ''), null, { timeout: 60000 })
await page.waitForFunction(() => {
  const raw = document.querySelector('#view')?.dataset.gltfReady ?? ''
  const [ready, need] = raw.split('/').map(Number)
  return need >= 8 && ready === need
}, null, { timeout: 120000 })
  await page.waitForTimeout(8000)

const presets = [
  { label: 'Low', renderQ: 0, shadowQ: 0 },
  { label: 'Medium', renderQ: 1, shadowQ: 2 },
  { label: 'High', renderQ: 1, shadowQ: 3 },
  { label: 'Epic', renderQ: 2, shadowQ: 3 },
]
const results = []
for (const p of presets) results.push(await samplePreset(page, p.renderQ, p.shadowQ, p.label))

const out = { viewport: '1920x1080', when: new Date().toISOString(), presets: results }
const outPath = join(root, process.argv[2] ?? 'e2e/valley-perf-bench.json')
writeFileSync(outPath, JSON.stringify(out, null, 2))
console.log(JSON.stringify(out, null, 2))
await browser.close()
preview.child.kill('SIGTERM')