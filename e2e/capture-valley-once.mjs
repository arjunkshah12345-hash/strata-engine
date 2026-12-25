import { spawn, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const port = 41784
const origin = `http://127.0.0.1:${port}`
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const hero = join(root, 'public/shots/valley.jpg')
const chromium = createRequire(import.meta.url)('playwright-core').chromium

spawnSync('bash', ['-c', `lsof -ti tcp:${port} 2>/dev/null | xargs kill -9 2>/dev/null`])

function startPreview() {
  const vite = join(root, 'node_modules', 'vite', 'bin', 'vite.js')
  const child = spawn(process.execPath, [vite, 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
  const ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('preview timeout')), 120000)
    const take = (chunk) => {
      if (String(chunk).includes(String(port))) { clearTimeout(timer); resolve() }
    }
    child.stdout.on('data', take)
    child.stderr.on('data', take)
  })
  return { child, ready }
}

const preview = startPreview()
await preview.ready
const browser = await chromium.launch({
  headless: true,
  executablePath: existsSync(chrome) ? chrome : undefined,
  args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--disable-frame-rate-limit'],
})
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
page.setDefaultTimeout(300000)
await page.goto(`${origin}/editor/#template=valley`, { waitUntil: 'domcontentloaded' })
await page.waitForFunction(() => document.querySelector('#status')?.textContent === 'Ready' && !document.body.inert, null, { timeout: 180000 })
await page.evaluate(() => window.__strataE2e?.lockQuality?.())
await page.selectOption('#quality', '2')
await page.waitForTimeout(3200)
await page.click('#simulate', { force: true })
for (let i = 0; i < 150; i++) {
  const status = await page.evaluate(() => document.querySelector('#status')?.textContent ?? '')
  if (status.startsWith('Simulating')) break
  if (status.includes('Physics failed')) throw new Error(status)
  await page.waitForTimeout(2000)
}
await page.evaluate(() => window.__strataE2e?.lockQuality?.())
await page.waitForFunction(() => {
  const raw = document.querySelector('#view')?.dataset.gltfReady ?? ''
  const [ready, need] = raw.split('/').map(Number)
  return need >= 8 && ready === need
}, null, { timeout: 120000 })
await page.waitForFunction(() => (document.querySelector('#view')?.dataset.env ?? '').includes('valley_sky'), null, { timeout: 120000 })
await page.evaluate(() => { window.__strataE2e?.stageValleyHero?.(); window.__strataE2e?.hideCaptureMarkers?.() })
await page.waitForTimeout(5000)
await page.evaluate(() => {
  document.querySelector('#hint')?.setAttribute('hidden', '')
  document.querySelector('#fps')?.setAttribute('hidden', '')
  document.querySelector('#stats')?.setAttribute('hidden', '')
  document.querySelector('#hud')?.setAttribute('hidden', '')
  const hud = document.querySelector('#gameHud')
  if (hud) hud.style.visibility = 'hidden'
})
const backdrop = await page.evaluate(() => window.__strataE2e?.valleyBackdropReport?.())
const mtn = await page.evaluate(() => window.__strataE2e?.valleyMountainFrustum?.())
const audit = await page.evaluate(() => window.__strataE2e?.valleyMeshAudit?.())
writeFileSync(join(root, 'e2e/valley-mesh-audit-round45.json'), JSON.stringify({ backdrop, mtn, audit }, null, 2))
if (!backdrop?.ok || !backdrop.hit) throw new Error(`backdrop ${JSON.stringify(backdrop)}`)
if (!mtn || mtn.rings < 2 || mtn.inFrustum < 2 || mtn.islands !== 0) throw new Error(`mtn ${JSON.stringify(mtn)}`)
await page.locator('#canvas canvas').screenshot({ path: hero, type: 'jpeg', quality: 88 })
await browser.close()
preview.child.kill('SIGTERM')
console.log('saved', hero, JSON.stringify({ backdrop, mtn, sky: audit?.sky }))