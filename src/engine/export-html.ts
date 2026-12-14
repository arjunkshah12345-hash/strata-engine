import type { Scene } from './runtime'

export async function standaloneHtml(scene: Scene) {
  const url = new URL('standalone.js', new URL(import.meta.env.BASE_URL, location.origin))
  const response = await fetch(url, { cache: 'no-store' })
  const bundle = await response.text()
  if (!response.ok || !bundle.includes('__strataBoot')) throw Error('Could not build the standalone player')
  const code = bundle.replace(/<\/script/gi, '<\\/script')
  const payload = JSON.stringify(scene).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')
  const title = scene.name.replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char] ?? char))
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head><body><script type="module">${code}\nawait globalThis.__strataBoot(${payload})\n</script></body></html>`
}
