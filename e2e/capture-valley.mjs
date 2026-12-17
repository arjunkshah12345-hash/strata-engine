import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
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
    const timer = setTimeout(() => reject(new Error('preview timeout')), 20000)
    const take = chunk => {
      if (String(chunk).includes(String(port))) { clearTimeout(timer); resolve() }
    }
    child.stdout.on('data', take)
    child.stderr.on('data', take)
  })
  return { child, ready }
}

const preview = startPreview()
await preview.ready
const chromium = await loadChromium()
const browser = await chromium.launch({
  headless: true,
  executablePath: existsSync(chrome) ? chrome : undefined,
  args: ['--use-angle=metal', '--ignore-gpu-blocklist'],
})
const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } })
const page = await context.newPage()
await page.goto(`${origin}/editor/#template=valley`, { waitUntil: 'domcontentloaded' })
await page.waitForFunction(() => {
  const text = document.querySelector('#status')?.textContent ?? ''
  return (text === 'Ready' || text.startsWith('Software GPU')) && document.body.inert === false
}, null, { timeout: 60000 })
await page.waitForTimeout(2800)
await page.keyboard.press('Digit1')
await page.waitForTimeout(800)
await page.locator('#simulate').click()
await page.waitForFunction(() => (document.querySelector('#status')?.textContent ?? '').startsWith('Simulating'), null, { timeout: 45000 })
await page.waitForTimeout(3400)
await page.evaluate(() => {
  document.querySelector('#hint')?.setAttribute('hidden', '')
  const hud = document.querySelector('#gameHud')
  if (hud) hud.style.visibility = 'hidden'
})
const view = page.locator('#view')
await view.screenshot({ path: join(root, 'docs/shots/after-valley-round23.jpg'), type: 'jpeg', quality: 88 })
await view.screenshot({ path: join(root, 'public/shots/valley.jpg'), type: 'jpeg', quality: 88 })
await context.close()
await browser.close()
preview.child.kill('SIGTERM')
console.log('saved docs/shots/after-valley-round23.jpg and public/shots/valley.jpg')