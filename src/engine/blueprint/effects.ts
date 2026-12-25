import { resumePositional } from '../audio'

let audio: AudioContext | undefined
let styled = false

const css = `#bp-log{position:fixed;left:14px;bottom:46px;z-index:8;display:grid;gap:4px;pointer-events:none;max-width:min(440px,86vw)}
#bp-log:empty{display:none}
#bp-log div{background:#0d1116ee;border:1px solid #ffffff2e;border-radius:6px;padding:5px 8px;color:#e8eef2;font:12px/1.35 ui-monospace,SFMono-Regular,monospace;white-space:pre-wrap}`

function ensureStyle() {
  if (styled || typeof document === 'undefined') return
  styled = true
  const node = document.createElement('style')
  node.dataset.blueprint = 'log'
  node.textContent = css
  document.head.append(node)
}

export function showPrint(text: string) {
  if (typeof document === 'undefined') return
  ensureStyle()
  let log = document.getElementById('bp-log')
  if (!log) {
    log = document.createElement('div')
    log.id = 'bp-log'
    document.body.append(log)
  }
  const line = document.createElement('div')
  line.textContent = text.slice(0, 180)
  log.append(line)
  while (log.childElementCount > 8) log.firstElementChild?.remove()
  document.dispatchEvent(new CustomEvent('strata-log', { detail: { text, kind: 'print' } }))
}

export function clearPrint() {
  if (typeof document === 'undefined') return
  document.getElementById('bp-log')?.replaceChildren()
}

export function primeAudio() {
  if (typeof window === 'undefined') return
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctx) return
    resumePositional()
    audio ??= new Ctx()
    if (audio.state === 'suspended') void audio.resume()
  } catch { /* the browser blocked audio */ }
}

export function playTone(frequency: number, duration: number) {
  try {
    primeAudio()
    if (!audio) return
    const osc = audio.createOscillator()
    const gain = audio.createGain()
    const seconds = Math.min(1.5, Math.max(0.02, duration))
    osc.type = 'square'
    osc.frequency.value = Math.min(4000, Math.max(40, frequency))
    const now = audio.currentTime
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(0.045, now + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + seconds)
    osc.connect(gain)
    gain.connect(audio.destination)
    osc.start(now)
    osc.stop(now + seconds)
  } catch { /* autoplay can reject the context */ }
}
