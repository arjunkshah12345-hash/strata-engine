import { varName } from './variables'

export const maxWidgets = 24
export const anchors = ['top-left', 'top-center', 'top-right', 'center-left', 'center', 'center-right', 'bottom-left', 'bottom-center', 'bottom-right'] as const
export type HudAnchor = typeof anchors[number]
export type HudKind = 'text' | 'image' | 'bar'
export type HudWidget = {
  id: string
  kind: HudKind
  name: string
  anchor: HudAnchor
  x: number
  y: number
  w: number
  h: number
  text: string
  bind: string
  color: string
  size: number
  min: number
  max: number
  amount: number
  src?: string
}

const hex = /^#[\da-f]{6}$/i
const idPattern = /^[\w-]{1,40}$/
const imagePattern = /^data:image\/(?:png|jpe?g|webp|gif);base64,/i
const anchorOf = new Set<string>(anchors)

function num(value: unknown, min: number, max: number, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback
}

export function readHud(value: unknown): HudWidget[] | undefined {
  if (value === undefined) return
  if (!Array.isArray(value) || value.length > maxWidgets) throw Error('Invalid HUD')
  const ids = new Set<string>()
  const list: HudWidget[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object') throw Error('Invalid HUD')
    const raw = item as Record<string, unknown>
    if (typeof raw.id !== 'string' || !idPattern.test(raw.id) || ids.has(raw.id)) throw Error('Invalid HUD')
    if (raw.kind !== 'text' && raw.kind !== 'image' && raw.kind !== 'bar') throw Error('Invalid HUD')
    if (typeof raw.name !== 'string' || raw.name.length > 40) throw Error('Invalid HUD')
    if (typeof raw.anchor !== 'string' || !anchorOf.has(raw.anchor)) throw Error('Invalid HUD')
    if (typeof raw.color !== 'string' || !hex.test(raw.color)) throw Error('Invalid HUD')
    if (raw.text !== undefined && (typeof raw.text !== 'string' || raw.text.length > 80)) throw Error('Invalid HUD')
    if (raw.bind !== undefined && raw.bind !== '' && (typeof raw.bind !== 'string' || !varName.test(raw.bind))) throw Error('Invalid HUD')
    if (raw.src !== undefined && (typeof raw.src !== 'string' || raw.src.length > 600_000 || !imagePattern.test(raw.src))) throw Error('Invalid HUD')
    const min = num(raw.min, -1e6, 1e6, 0)
    let max = num(raw.max, -1e6, 1e6, raw.kind === 'bar' ? 100 : 1)
    if (max <= min) max = min + 1
    ids.add(raw.id)
    const widget: HudWidget = {
      id: raw.id,
      kind: raw.kind,
      name: raw.name,
      anchor: raw.anchor as HudAnchor,
      x: num(raw.x, -2000, 2000, 0),
      y: num(raw.y, -2000, 2000, 0),
      w: num(raw.w, 8, 800, raw.kind === 'text' ? 160 : 180),
      h: num(raw.h, 8, 800, raw.kind === 'text' ? 32 : 18),
      text: typeof raw.text === 'string' ? raw.text : '',
      bind: typeof raw.bind === 'string' ? raw.bind : '',
      color: raw.color,
      size: num(raw.size, 8, 72, 18),
      min,
      max,
      amount: num(raw.amount, -1e6, 1e6, raw.kind === 'bar' ? max * 0.65 : 0),
    }
    if (typeof raw.src === 'string') widget.src = raw.src
    list.push(widget)
  }
  return list
}

const anchorPercent: Record<HudAnchor, [number, number]> = {
  'top-left': [0, 0],
  'top-center': [50, 0],
  'top-right': [100, 0],
  'center-left': [0, 50],
  center: [50, 50],
  'center-right': [100, 50],
  'bottom-left': [0, 100],
  'bottom-center': [50, 100],
  'bottom-right': [100, 100],
}

export type HudHandlers = {
  onPick?: (id: string) => void
  onBegin?: () => void
  onEnd?: () => void
}

type ReadVar = (name: string) => number | boolean | string | undefined

let styled = false

function ensureStyle() {
  if (styled || typeof document === 'undefined') return
  styled = true
  const node = document.createElement('style')
  node.dataset.strata = 'hud'
  node.textContent = `#gameHud{position:absolute;inset:0;z-index:3;pointer-events:none;overflow:hidden}
#gameHud .gw{position:absolute;box-sizing:border-box;pointer-events:none;color:#f4f7fb;text-shadow:0 1px 2px #000a;font-weight:650;line-height:1.2;white-space:pre}
#gameHud .gw.text{max-width:min(280px,38vw);white-space:normal;line-height:1.35;padding:6px 11px;border-radius:8px;background:#0d1116c9;border:1px solid #ffffff24;backdrop-filter:blur(6px);text-shadow:none}
#gameHud.editing .gw{pointer-events:auto;cursor:grab;outline:1px dashed #67e2bd99;outline-offset:2px}
#gameHud .gw.bar{background:#0d1116cc;border:1px solid #ffffff2e;border-radius:99px;overflow:hidden;text-shadow:none}
#gameHud .gw-fill{height:100%;width:0;border-radius:inherit}
#gameHud .gw img{display:block;width:100%;height:100%;object-fit:contain;pointer-events:none}
#gameHud .gw.image{background:#0d111688;border:1px solid #ffffff24;border-radius:6px;overflow:hidden}
#gameHud .gw.image span{position:absolute;inset:0;display:grid;place-items:center;font-size:11px;color:#ffffffaa}`
  document.head.append(node)
}

function place(el: HTMLElement, widget: HudWidget) {
  const [px, py] = anchorPercent[widget.anchor]
  el.style.left = `calc(${px}% + ${widget.x}px)`
  el.style.top = `calc(${py}% + ${widget.y}px)`
  el.style.transform = `translate(${-px}%, ${-py}%)`
  el.style.width = `${widget.w}px`
  if (widget.kind === 'text') el.style.fontSize = `${widget.size}px`
  else el.style.height = `${widget.h}px`
  el.style.color = widget.color
}

function formatValue(value: number | boolean | string | undefined) {
  if (typeof value === 'number') return String(Math.round(value * 1000) / 1000)
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  return value ?? ''
}

export function mountHud(host: HTMLElement, handlers: HudHandlers = {}) {
  ensureStyle()
  const root = document.createElement('div')
  root.id = 'gameHud'
  host.append(root)
  let widgets: HudWidget[] = []
  let editing = false
  let signature = ''

  const paint = (widget: HudWidget, el: HTMLElement, read?: ReadVar) => {
    if (widget.kind === 'text') {
      const bound = widget.bind && read ? formatValue(read(widget.bind)) : ''
      const literal = widget.text
      el.textContent = widget.bind ? `${literal}${literal && bound ? ' ' : ''}${bound}` : literal || (editing ? widget.name : '')
      return
    }
    if (widget.kind === 'bar') {
      const fill = el.querySelector<HTMLElement>('.gw-fill')
      if (!fill) return
      const raw = widget.bind && read ? read(widget.bind) : widget.amount
      const num = typeof raw === 'number' ? raw : Number(raw)
      const span = widget.max - widget.min || 1
      const ratio = Math.min(1, Math.max(0, ((Number.isFinite(num) ? num : 0) - widget.min) / span))
      fill.style.width = `${ratio * 100}%`
      fill.style.background = widget.color
      return
    }
    const image = el.querySelector('img')
    const label = el.querySelector('span')
    const bound = widget.bind && read ? read(widget.bind) : undefined
    const src = typeof bound === 'string' && bound.startsWith('data:image/') ? bound : widget.src
    if (image) {
      if (src) image.src = src
      image.hidden = !src
    }
    if (label) label.hidden = !!src
  }

  const rebuild = () => {
    root.replaceChildren()
    root.classList.toggle('editing', editing)
    for (const widget of widgets) {
      const el = document.createElement('div')
      el.className = `gw ${widget.kind}`
      el.dataset.id = widget.id
      if (widget.kind === 'bar') {
        const fill = document.createElement('div')
        fill.className = 'gw-fill'
        el.append(fill)
      } else if (widget.kind === 'image') {
        const image = document.createElement('img')
        image.alt = ''
        image.draggable = false
        const label = document.createElement('span')
        label.textContent = widget.name || 'Image'
        el.append(image, label)
      }
      place(el, widget)
      paint(widget, el)
      if (editing) {
        el.onpointerdown = event => {
          if (event.button !== 0) return
          event.preventDefault()
          event.stopPropagation()
          const startX = event.clientX
          const startY = event.clientY
          const originX = widget.x
          const originY = widget.y
          let moved = false
          const move = (ev: PointerEvent) => {
            const dx = ev.clientX - startX
            const dy = ev.clientY - startY
            if (!moved && Math.hypot(dx, dy) < 4) return
            if (!moved) {
              moved = true
              handlers.onBegin?.()
            }
            widget.x = Math.min(2000, Math.max(-2000, Math.round(originX + dx)))
            widget.y = Math.min(2000, Math.max(-2000, Math.round(originY + dy)))
            place(el, widget)
          }
          const up = () => {
            window.removeEventListener('pointermove', move)
            window.removeEventListener('pointerup', up)
            if (moved) handlers.onEnd?.()
            else handlers.onPick?.(widget.id)
          }
          window.addEventListener('pointermove', move)
          window.addEventListener('pointerup', up)
        }
      }
      root.append(el)
    }
  }

  return {
    sync(next: HudWidget[] | undefined, edit: boolean) {
      widgets = next ?? []
      editing = edit
      const nextSignature = `${edit}:${widgets.map(widget => [widget.id, widget.kind, widget.anchor, widget.x, widget.y, widget.w, widget.h, widget.text, widget.bind, widget.color, widget.size, widget.src?.length ?? 0].join(',')).join('|')}`
      if (nextSignature === signature) return
      signature = nextSignature
      rebuild()
    },
    values(read: ReadVar) {
      for (const widget of widgets) {
        const el = root.querySelector<HTMLElement>(`.gw[data-id="${widget.id}"]`)
        if (el) paint(widget, el, read)
      }
    },
  }
}
