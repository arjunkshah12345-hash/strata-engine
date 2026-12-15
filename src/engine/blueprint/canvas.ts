import {
  blueprintNodeLimit, blueprintWireLimit, canWire, catalog, defaultValues, pinDef, specOf,
  type Blueprint, type BlueprintNode, type FieldDef, type NodeType, type PinDef,
} from './graph'

export type BlueprintEditorOptions = {
  title: string
  graph: Blueprint
  spawnKinds: readonly string[]
  origin?: readonly [number, number, number]
  names?: readonly string[]
  levels?: readonly string[]
  onCommit: () => void
}

const ns = 'http://www.w3.org/2000/svg'
let root: HTMLElement | null = null
let stage: HTMLElement
let world: HTMLElement
let svg: SVGSVGElement
let nodesEl: HTMLElement
let palette: HTMLElement
let titleEl: HTMLElement
let countEl: HTMLElement
let options: BlueprintEditorOptions | null = null
let panX = 48
let panY = 48
let zoom = 1
let selectedNode = ''
let selectedWire = ''
let wired = false

type PinRef = { nodeId: string, pin: string }
let drag: (PinRef & { x: number, y: number, moved: number }) | null = null
let armed: PinRef | null = null

export function blueprintOpen() {
  return !!root && !root.hidden
}

export function closeBlueprint() {
  if (!root || root.hidden) return
  root.hidden = true
  drag = null
  armed = null
  const commit = options?.onCommit
  options = null
  commit?.()
}

export function openBlueprint(next: BlueprintEditorOptions) {
  ensure()
  options = next
  selectedNode = ''
  selectedWire = ''
  armed = null
  drag = null
  titleEl.textContent = next.title
  titleEl.title = next.title
  root!.hidden = false
  fillPalette()
  render()
  frame()
  stage.focus()
}

function ensure() {
  if (root) return
  root = document.createElement('div')
  root.id = 'blueprint'
  root.hidden = true
  root.innerHTML = `<div id="bpBar"><strong>Blueprint</strong><span id="bpTitle"></span><span id="bpHint"></span><span id="bpCount"></span><button type="button" id="bpDelete">Delete</button><button type="button" id="bpFrame">Frame</button><button type="button" id="bpDone">Done</button></div><div id="bpLayout"><div id="bpPalette"></div><div id="bpStage" tabindex="0"><div id="bpWorld"><svg class="bp-svg"></svg><div id="bpNodes"></div></div></div></div>`
  document.body.append(root)
  stage = root.querySelector('#bpStage')!
  world = root.querySelector('#bpWorld')!
  svg = root.querySelector('.bp-svg')!
  nodesEl = root.querySelector('#bpNodes')!
  palette = root.querySelector('#bpPalette')!
  titleEl = root.querySelector('#bpTitle')!
  countEl = root.querySelector('#bpCount')!
  const hint = root.querySelector<HTMLElement>('#bpHint')!
  const help = 'Drag a pin onto another, or click one pin and then the next. Drag a title to move a node. Drag the grid to pan. Scroll to zoom. Move adds meters; multiply dt for a per-second rate. Rotate is degrees. Spawn, destroy, and impulses last until you stop play.'
  hint.textContent = help
  hint.title = help
  root.querySelector<HTMLButtonElement>('#bpDone')!.onclick = () => closeBlueprint()
  root.querySelector<HTMLButtonElement>('#bpFrame')!.onclick = () => frame()
  root.querySelector<HTMLButtonElement>('#bpDelete')!.onclick = () => removeSelection()
  stage.addEventListener('pointerdown', event => {
    const target = event.target as Element
    if (target.closest('.bp-node, .bp-pin, path')) return
    if (event.button !== 0 && event.button !== 1) return
    selectedNode = ''
    selectedWire = ''
    armed = null
    mark()
    const startX = event.clientX
    const startY = event.clientY
    const originX = panX
    const originY = panY
    const move = (ev: PointerEvent) => {
      panX = originX + ev.clientX - startX
      panY = originY + ev.clientY - startY
      apply()
    }
    const up = () => {
      stage.removeEventListener('pointermove', move)
      stage.removeEventListener('pointerup', up)
    }
    try { stage.setPointerCapture(event.pointerId) } catch { /* the pointer can already be gone */ }
    stage.addEventListener('pointermove', move)
    stage.addEventListener('pointerup', up)
  })
  stage.addEventListener('wheel', event => {
    event.preventDefault()
    const rect = stage.getBoundingClientRect()
    const sx = event.clientX - rect.left
    const sy = event.clientY - rect.top
    const wx = (sx - panX) / zoom
    const wy = (sy - panY) / zoom
    const next = Math.min(1.8, Math.max(0.35, zoom * (event.deltaY < 0 ? 1.08 : 0.92)))
    panX = sx - wx * next
    panY = sy - wy * next
    zoom = next
    apply()
  }, { passive: false })
  window.addEventListener('pointermove', event => { if (drag) drawWires(event) })
  window.addEventListener('pointerup', event => finishDrag(event))
  if (!wired) {
    wired = true
    document.addEventListener('keydown', event => {
      if (!root || root.hidden) return
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') return
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        closeBlueprint()
        return
      }
      const typing = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement
      if (typing) return
      event.stopPropagation()
      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault()
        removeSelection()
      }
    }, true)
  }
}

function apply() {
  world.style.transform = `translate(${panX}px, ${panY}px) scale(${zoom})`
}

function graph() {
  return options!.graph
}

function commit() {
  options?.onCommit()
  updateCount()
}

function updateCount() {
  if (!options) return
  const nodes = options.graph.nodes.length
  const wires = options.graph.wires.length
  const limit = nodes >= blueprintNodeLimit ? ' · node limit' : wires >= blueprintWireLimit ? ' · wire limit' : ''
  const nodeLabel = nodes === 1 ? '1 node' : `${nodes} nodes`
  const wireLabel = wires === 1 ? '1 wire' : `${wires} wires`
  countEl.textContent = `${nodeLabel} · ${wireLabel}${limit}`
}

function fillPalette() {
  palette.replaceChildren()
  const groups: [string, 'event' | 'action' | 'math'][] = [
    ['Events', 'event'],
    ['Actions', 'action'],
    ['Math & logic', 'math'],
  ]
  for (const [label, category] of groups) {
    const heading = document.createElement('h3')
    heading.textContent = label
    palette.append(heading)
    for (const spec of catalog) {
      if (spec.category !== category) continue
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = spec.title
      button.title = spec.blurb
      button.dataset.category = spec.category
      button.onclick = () => addNode(spec.type)
      palette.append(button)
    }
  }
  const legend = document.createElement('p')
  legend.className = 'bp-legend'
  legend.textContent = 'White exec · green number · red bool · purple text'
  palette.append(legend)
}

function nextId(prefix: string) {
  const used = new Set([...graph().nodes.map(node => node.id), ...graph().wires.map(wire => wire.id)])
  let number = 1
  let id = prefix + number
  while (used.has(id)) id = prefix + (++number)
  return id
}

function viewCenter() {
  const rect = stage.getBoundingClientRect()
  return { x: (rect.width / 2 - panX) / zoom, y: (rect.height / 2 - panY) / zoom }
}

function addNode(type: NodeType) {
  if (!options || graph().nodes.length >= blueprintNodeLimit) return
  const spot = viewCenter()
  const index = graph().nodes.length
  const values = defaultValues(type)
  const origin = options.origin
  if (origin && type === 'SetPosition') {
    values.x = +origin[0].toFixed(3)
    values.y = +origin[1].toFixed(3)
    values.z = +origin[2].toFixed(3)
  }
  if (origin && type === 'SpawnActor') {
    values.x = +(origin[0] + 1.5).toFixed(3)
    values.y = +origin[1].toFixed(3)
    values.z = +origin[2].toFixed(3)
  }
  const node: BlueprintNode = {
    id: nextId('n'),
    type,
    x: Math.round(Math.min(20000, Math.max(-20000, spot.x - 120 + (index % 2) * 290))),
    y: Math.round(Math.min(20000, Math.max(-20000, spot.y - 20 + Math.floor(index / 2) * 36))),
    values,
  }
  graph().nodes.push(node)
  selectedNode = node.id
  selectedWire = ''
  render()
  commit()
  stage.focus()
}

function removeSelection() {
  if (!options) return
  if (selectedNode) {
    const id = selectedNode
    graph().nodes = graph().nodes.filter(node => node.id !== id)
    graph().wires = graph().wires.filter(wire => wire.from !== id && wire.to !== id)
    selectedNode = ''
  } else if (selectedWire) {
    const id = selectedWire
    graph().wires = graph().wires.filter(wire => wire.id !== id)
    selectedWire = ''
  } else return
  armed = null
  render()
  commit()
}

function tryConnect(from: PinRef, to: PinRef) {
  if (!options || (from.nodeId === to.nodeId && from.pin === to.pin)) return false
  const source = graph().nodes.find(node => node.id === from.nodeId)
  const target = graph().nodes.find(node => node.id === to.nodeId)
  if (!source || !target) return false
  const sourcePin = pinDef(source.type, from.pin)
  const targetPin = pinDef(target.type, to.pin)
  if (!sourcePin || !targetPin) return false
  const forward = sourcePin.dir === 'out' && targetPin.dir === 'in'
  const backward = sourcePin.dir === 'in' && targetPin.dir === 'out'
  const outRef = forward ? from : backward ? to : null
  const inRef = forward ? to : backward ? from : null
  const outNode = forward ? source : target
  const inNode = forward ? target : source
  if (!outRef || !inRef || !canWire(outNode, outRef.pin, inNode, inRef.pin)) return false
  if (graph().wires.some(wire => wire.from === outRef.nodeId && wire.fromPin === outRef.pin && wire.to === inRef.nodeId && wire.toPin === inRef.pin)) return false
  const inputPin = pinDef(inNode.type, inRef.pin)
  if (inputPin?.kind !== 'exec') graph().wires = graph().wires.filter(wire => !(wire.to === inRef.nodeId && wire.toPin === inRef.pin))
  if (graph().wires.length >= blueprintWireLimit) return false
  const id = nextId('w')
  graph().wires.push({ id, from: outRef.nodeId, fromPin: outRef.pin, to: inRef.nodeId, toPin: inRef.pin })
  selectedWire = id
  selectedNode = ''
  armed = null
  render()
  commit()
  return true
}

function finishDrag(event: PointerEvent) {
  if (!drag) return
  const source = drag
  drag = null
  const hit = document.elementFromPoint(event.clientX, event.clientY)?.closest('.bp-pin')
  const target = hit instanceof HTMLElement && hit.dataset.node && hit.dataset.pin
    ? { nodeId: hit.dataset.node, pin: hit.dataset.pin }
    : null
  const same = !!target && target.nodeId === source.nodeId && target.pin === source.pin
  if (target && !same) {
    if (!tryConnect(source, target)) drawWires()
    mark()
    return
  }
  armed = source.moved < 5 ? { nodeId: source.nodeId, pin: source.pin } : null
  drawWires()
  mark()
}

function startPin(event: PointerEvent, ref: PinRef) {
  event.preventDefault()
  event.stopPropagation()
  if (armed && (armed.nodeId !== ref.nodeId || armed.pin !== ref.pin)) {
    tryConnect(armed, ref)
    return
  }
  drag = { ...ref, x: event.clientX, y: event.clientY, moved: 0 }
  drawWires(event)
}

function fieldOptions(field: FieldDef) {
  if (field.id === 'kind') return (options?.spawnKinds ?? ['Crate']).map(value => ({ value, label: value }))
  return field.options ?? []
}

function render() {
  if (!options) return
  nodesEl.replaceChildren()
  for (const node of graph().nodes) nodesEl.append(renderNode(node))
  drawWires()
  mark()
  updateCount()
}

function renderNode(node: BlueprintNode) {
  const spec = specOf(node.type)
  const el = document.createElement('div')
  el.className = 'bp-node'
  el.dataset.id = node.id
  el.dataset.type = node.type
  el.style.left = `${node.x}px`
  el.style.top = `${node.y}px`
  const head = document.createElement('div')
  head.className = 'bp-head'
  head.dataset.category = spec.category
  head.title = spec.blurb
  const name = document.createElement('span')
  name.textContent = spec.title
  const remove = document.createElement('button')
  remove.type = 'button'
  remove.className = 'bp-x'
  remove.textContent = '×'
  remove.title = 'Delete node'
  remove.onpointerdown = event => event.stopPropagation()
  remove.onclick = event => {
    event.stopPropagation()
    selectedNode = node.id
    selectedWire = ''
    removeSelection()
  }
  head.append(name, remove)
  head.onpointerdown = event => {
    if (event.button !== 0) return
    event.stopPropagation()
    selectedNode = node.id
    selectedWire = ''
    mark()
    const start = eventWorld(event)
    const originX = node.x
    const originY = node.y
    let moved = false
    const move = (ev: PointerEvent) => {
      const point = eventWorld(ev)
      node.x = Math.round(Math.min(20000, Math.max(-20000, originX + point.x - start.x)))
      node.y = Math.round(Math.min(20000, Math.max(-20000, originY + point.y - start.y)))
      el.style.left = `${node.x}px`
      el.style.top = `${node.y}px`
      moved = true
      drawWires()
    }
    const up = () => {
      head.removeEventListener('pointermove', move)
      head.removeEventListener('pointerup', up)
      if (moved) commit()
    }
    try { head.setPointerCapture(event.pointerId) } catch { /* the pointer can already be gone */ }
    head.addEventListener('pointermove', move)
    head.addEventListener('pointerup', up)
  }
  el.append(head)
  const inputs = spec.pins.filter(pin => pin.dir === 'in')
  const outputs = spec.pins.filter(pin => pin.dir === 'out')
  const rows = Math.max(inputs.length, outputs.length)
  for (let index = 0; index < rows; index++) {
    const row = document.createElement('div')
    row.className = 'bp-row'
    row.append(pinSide(node, inputs[index], 'in'), pinSide(node, outputs[index], 'out'))
    el.append(row)
  }
  for (const field of spec.fields ?? []) el.append(fieldRow(node, field))
  return el
}

function pinSide(node: BlueprintNode, pin: PinDef | undefined, dir: 'in' | 'out') {
  const side = document.createElement('div')
  side.className = `bp-side ${dir}`
  if (!pin) return side
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'bp-pin'
  button.dataset.node = node.id
  button.dataset.pin = pin.id
  button.dataset.dir = dir
  button.dataset.kind = pin.kind
  button.title = `${pin.label || pin.id} (${pin.kind})`
  button.setAttribute('aria-label', `${specOf(node.type).title} ${pin.label || pin.id}`)
  button.onpointerdown = event => startPin(event, { nodeId: node.id, pin: pin.id })
  const label = document.createElement('span')
  label.textContent = pin.label
  const driven = pin.dir === 'in' && graph().wires.some(wire => wire.to === node.id && wire.toPin === pin.id)
  if (pin.dir === 'in') side.append(button, label)
  else side.append(label, button)
  if (pin.dir === 'in' && (pin.kind === 'number' || pin.kind === 'string')) {
    const input = document.createElement('input')
    input.type = pin.kind === 'number' ? 'number' : 'text'
    input.step = pin.kind === 'number' ? '0.1' : ''
    input.maxLength = pin.kind === 'string' ? 80 : 16
    const stored = node.values?.[pin.id]
    input.value = stored === undefined ? String(pin.fallback ?? '') : String(stored)
    input.disabled = driven
    if (driven) input.title = 'Driven by a wire'
    input.onpointerdown = event => event.stopPropagation()
    input.oninput = () => {
      node.values ??= defaultValues(node.type)
      if (pin.kind === 'number') {
        if (Number.isFinite(input.valueAsNumber)) node.values[pin.id] = Math.min(1e5, Math.max(-1e5, input.valueAsNumber))
      } else node.values[pin.id] = input.value.slice(0, 80)
    }
    input.onchange = () => commit()
    side.append(input)
  }
  return side
}

function fieldRow(node: BlueprintNode, field: FieldDef) {
  const label = document.createElement('label')
  label.className = 'bp-field'
  const span = document.createElement('span')
  span.textContent = field.label
  node.values ??= defaultValues(node.type)
  if (field.kind === 'select') {
    const select = document.createElement('select')
    for (const option of fieldOptions(field)) {
      const item = document.createElement('option')
      item.value = option.value
      item.textContent = option.label
      select.append(item)
    }
    select.value = String(node.values[field.id] ?? field.default)
    if (select.value !== String(node.values[field.id] ?? field.default)) node.values[field.id] = select.value || field.default
    select.onpointerdown = event => event.stopPropagation()
    select.onchange = () => {
      node.values ??= defaultValues(node.type)
      node.values[field.id] = select.value
      commit()
    }
    label.append(span, select)
    return label
  }
  const input = document.createElement('input')
  input.type = 'text'
  input.maxLength = field.max ?? 32
  input.placeholder = field.id === 'with' ? 'any' : field.id === 'level' ? 'level name' : field.id === 'name' ? 'variable' : ''
  input.value = String(node.values[field.id] ?? field.default)
  input.onpointerdown = event => event.stopPropagation()
  input.oninput = () => {
    node.values ??= defaultValues(node.type)
    node.values[field.id] = input.value.slice(0, field.max ?? 32)
  }
  input.onchange = () => commit()
  label.append(span, input)
  const hints = field.id === 'name' ? options?.names : field.id === 'level' ? options?.levels : undefined
  if (hints?.length) {
    const listId = `bp-hint-${node.id}-${field.id}`
    input.setAttribute('list', listId)
    const list = document.createElement('datalist')
    list.id = listId
    for (const hint of hints) {
      const option = document.createElement('option')
      option.value = hint
      list.append(option)
    }
    label.append(list)
  }
  return label
}

function eventWorld(event: PointerEvent) {
  const origin = world.getBoundingClientRect()
  return { x: (event.clientX - origin.left) / zoom, y: (event.clientY - origin.top) / zoom }
}

function curve(x1: number, y1: number, x2: number, y2: number) {
  const bend = Math.max(48, Math.abs(x2 - x1) * 0.45)
  return `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`
}

const wireColor: Record<string, string> = { exec: '#e8eef2', number: '#7bdea0', bool: '#ff6b6b', string: '#d48cff' }

function drawWires(cursor?: PointerEvent) {
  if (!options) return
  svg.replaceChildren()
  const point = new Map<string, { x: number, y: number, kind: string }>()
  for (const pin of nodesEl.querySelectorAll<HTMLElement>('.bp-pin')) {
    const rect = pin.getBoundingClientRect()
    const origin = world.getBoundingClientRect()
    point.set(`${pin.dataset.node}:${pin.dataset.pin}`, {
      x: (rect.left + rect.width / 2 - origin.left) / zoom,
      y: (rect.top + rect.height / 2 - origin.top) / zoom,
      kind: pin.dataset.kind ?? 'exec',
    })
  }
  for (const wire of graph().wires) {
    const from = point.get(`${wire.from}:${wire.fromPin}`)
    const to = point.get(`${wire.to}:${wire.toPin}`)
    if (!from || !to) continue
    const d = curve(from.x, from.y, to.x, to.y)
    const hit = document.createElementNS(ns, 'path')
    hit.setAttribute('d', d)
    hit.setAttribute('fill', 'none')
    hit.setAttribute('stroke', 'transparent')
    hit.setAttribute('stroke-width', '14')
    hit.dataset.wire = wire.id
    hit.addEventListener('pointerdown', event => {
      event.preventDefault()
      event.stopPropagation()
      selectedWire = wire.id
      selectedNode = ''
      armed = null
      mark()
    })
    const path = document.createElementNS(ns, 'path')
    path.setAttribute('d', d)
    path.setAttribute('fill', 'none')
    path.setAttribute('stroke', wireColor[from.kind] ?? '#e8eef2')
    path.setAttribute('stroke-width', from.kind === 'exec' ? '3' : '2')
    path.dataset.wire = wire.id
    path.classList.toggle('selected', wire.id === selectedWire)
    svg.append(hit, path)
  }
  if (drag && cursor) {
    drag.moved = Math.max(drag.moved, Math.hypot(cursor.clientX - drag.x, cursor.clientY - drag.y))
    const from = point.get(`${drag.nodeId}:${drag.pin}`)
    if (!from) return
    const origin = world.getBoundingClientRect()
    const x = (cursor.clientX - origin.left) / zoom
    const y = (cursor.clientY - origin.top) / zoom
    const path = document.createElementNS(ns, 'path')
    const start = from.kind ? from : from
    const out = nodesEl.querySelector<HTMLElement>(`.bp-pin[data-node="${drag.nodeId}"][data-pin="${drag.pin}"]`)?.dataset.dir !== 'in'
    path.setAttribute('d', out ? curve(start.x, start.y, x, y) : curve(x, y, start.x, start.y))
    path.setAttribute('fill', 'none')
    path.setAttribute('stroke', wireColor[from.kind] ?? '#e8eef2')
    path.setAttribute('stroke-width', '2')
    path.setAttribute('stroke-dasharray', '5 4')
    path.style.pointerEvents = 'none'
    svg.append(path)
  }
}

function mark() {
  nodesEl.querySelectorAll<HTMLElement>('.bp-node').forEach(node => node.classList.toggle('selected', node.dataset.id === selectedNode))
  nodesEl.querySelectorAll<HTMLElement>('.bp-pin').forEach(pin => pin.classList.toggle('armed', !!armed && pin.dataset.node === armed.nodeId && pin.dataset.pin === armed.pin))
  svg.querySelectorAll('path').forEach(path => path.classList.toggle('selected', !!selectedWire && path.getAttribute('data-wire') === selectedWire))
}

function frame() {
  if (!options) return
  const rect = stage.getBoundingClientRect()
  const nodes = graph().nodes
  if (!nodes.length || rect.width < 20) {
    panX = 48
    panY = 48
    zoom = 1
    apply()
    return
  }
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (const node of nodes) {
    minX = Math.min(minX, node.x)
    minY = Math.min(minY, node.y)
    maxX = Math.max(maxX, node.x + 248)
    maxY = Math.max(maxY, node.y + 150)
  }
  const width = Math.max(1, maxX - minX)
  const height = Math.max(1, maxY - minY)
  zoom = Math.min(1.25, Math.max(0.4, Math.min((rect.width - 80) / width, (rect.height - 80) / height)))
  panX = (rect.width - width * zoom) / 2 - minX * zoom
  panY = (rect.height - height * zoom) / 2 - minY * zoom
  apply()
}
