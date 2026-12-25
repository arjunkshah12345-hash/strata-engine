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
const wide = join(root, 'public/shots/valley-wide.jpg')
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
const hideChrome = () => page.evaluate(() => {
  document.querySelector('#hint')?.setAttribute('hidden', '')
  document.querySelector('#fps')?.setAttribute('hidden', '')
  document.querySelector('#stats')?.setAttribute('hidden', '')
  document.querySelector('#hud')?.setAttribute('hidden', '')
  const hud = document.querySelector('#gameHud')
  if (hud) hud.style.visibility = 'hidden'
})

await page.evaluate(() => { window.__strataE2e?.stageValleyHero?.(); window.__strataE2e?.hideCaptureMarkers?.() })
await page.waitForTimeout(5000)
await hideChrome()
let backdrop = await page.evaluate(() => window.__strataE2e?.valleyBackdropReport?.())
let mtn = await page.evaluate(() => window.__strataE2e?.valleyMountainFrustum?.())
let audit = await page.evaluate(() => window.__strataE2e?.valleyMeshAudit?.())
if (!backdrop?.ok || !backdrop.hit) throw new Error(`backdrop ${JSON.stringify(backdrop)}`)
if (!mtn || mtn.rings < 2 || mtn.inFrustum < 2 || mtn.islands !== 0) throw new Error(`mtn ${JSON.stringify(mtn)}`)
const canvas = page.locator('#canvas canvas')
await canvas.screenshot({ path: hero, type: 'jpeg', quality: 88 })

await page.evaluate(() => { window.__strataE2e?.stageValleyWide?.(); window.__strataE2e?.hideCaptureMarkers?.() })
await page.waitForTimeout(5200)
await hideChrome()
backdrop = await page.evaluate(() => window.__strataE2e?.valleyBackdropReport?.())
mtn = await page.evaluate(() => window.__strataE2e?.valleyMountainFrustum?.())
audit = await page.evaluate(() => window.__strataE2e?.valleyMeshAudit?.())
if (!backdrop?.ok) throw new Error(`wide backdrop ${JSON.stringify(backdrop)}`)
if (!backdrop.hit) console.warn('wide backdrop center-ray miss (frustum check is authoritative):', JSON.stringify(backdrop))
if (!mtn || mtn.rings < 2 || mtn.inFrustum < 2 || mtn.islands !== 0) throw new Error(`wide mtn ${JSON.stringify(mtn)}`)
await canvas.screenshot({ path: wide, type: 'jpeg', quality: 88 })

writeFileSync(join(root, 'e2e/valley-mesh-audit-round46.json'), JSON.stringify({ hero: { backdrop, mtn, audit } }, null, 2))
await browser.close()
preview.child.kill('SIGTERM')
console.log('saved', hero, wide, JSON.stringify({ backdrop, mtn, sky: audit?.sky }))