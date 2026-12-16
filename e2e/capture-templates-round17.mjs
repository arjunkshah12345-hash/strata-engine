import { spawn } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const outDir = join(root, 'docs/shots/round17')
const port = 41785
const origin = `http://127.0.0.1:${port}`
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const templates = ['empty', 'arena', 'platformer', 'playground', 'beacon', 'course', 'valley', 'laboratory']
const qualities = [{ value: '2', tag: 'epic' }, { value: '0', tag: 'low' }]

async function loadChromium() {
  const require = createRequire(import.meta.url)
  try { return require('playwright-core').chromium } catch {}
  const files = [
    process.env.PLAYWRIGHT_CORE && join(process.env.PLAYWRIGHT_CORE, 'index.mjs'),
    '/Users/arjunkshah21/formloom-videos/flyover/node_modules/playwright-core/index.mjs',
    '/Users/arjunkshah21/Downloads/sc-launch-check/node_modules/playwright-core/index.mjs',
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

async function openEditor(page, hash) {
  await page.goto(`${origin}/editor/#${hash}`, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#play')
  await page.waitForFunction(() => {
    const text = document.querySelector('#status')?.textContent ?? ''
    return (text === 'Ready' || text.startsWith('Software GPU') || text === 'Shared scene loaded') && document.body.inert === false
  }, null, { timeout: 30000 })
  await page.waitForSelector('#canvas canvas')
}

mkdirSync(outDir, { recursive: true })
const preview = startPreview()
await preview.ready
const chromium = await loadChromium()
const browser = await chromium.launch({
  headless: true,
  executablePath: existsSync(chrome) ? chrome : undefined,
  args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--disable-background-timer-throttling'],
})
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
const page = await context.newPage()

for (const { value, tag } of qualities) {
  for (const name of templates) {
    await openEditor(page, `template=${name}`)
    await page.locator('#quality').selectOption(value)
    await page.waitForTimeout(400)
    if (name === 'valley' || name === 'beacon' || name === 'course') {
      await page.keyboard.press('1')
      await page.waitForTimeout(600)
    }
    await page.locator('#play').click()
    await page.waitForFunction(() => /^Playing /.test(document.querySelector('#status')?.textContent ?? ''), null, { timeout: 45000 })
    await page.waitForTimeout(name === 'valley' ? 2800 : 1600)
    const file = join(outDir, `${name}-${tag}.png`)
    await page.locator('#view').screenshot({ path: file, type: 'png' })
    console.log('saved', file)
    await page.locator('#play').click()
    await page.waitForFunction(() => document.querySelector('#status')?.textContent === 'Ready' || !document.body.classList.contains('playing'), null, { timeout: 15000 })
  }
}

await context.close()
await browser.close()
preview.child.kill('SIGTERM')
console.log('done', outDir)