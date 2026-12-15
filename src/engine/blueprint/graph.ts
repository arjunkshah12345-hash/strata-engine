export const blueprintNodeLimit = 80
export const blueprintWireLimit = 120

export const nodeTypes = [
  'OnStart', 'OnTick', 'OnKey', 'OnCollision', 'OnCaught',
  'Move', 'Rotate', 'SetPosition', 'ApplyImpulse', 'PlaySound', 'SpawnActor', 'Destroy', 'Print',
  'SetNumber', 'SetBool', 'SetString', 'LoadLevel',
  'Add', 'Multiply', 'Branch', 'Compare', 'GetTime', 'Random', 'GetNumber', 'GetBool', 'GetString',
] as const

export type NodeType = typeof nodeTypes[number]
export type PinKind = 'exec' | 'number' | 'bool' | 'string'
export type NodeCategory = 'event' | 'action' | 'math'

export type PinDef = {
  id: string
  label: string
  kind: PinKind
  dir: 'in' | 'out'
  fallback?: number | string
}

export type FieldDef = {
  id: string
  label: string
  kind: 'text' | 'select'
  default: string
  options?: { value: string, label: string }[]
  max?: number
}

export type NodeSpec = {
  type: NodeType
  title: string
  category: NodeCategory
  blurb: string
  pins: PinDef[]
  fields?: FieldDef[]
}

export type BlueprintNode = {
  id: string
  type: NodeType
  x: number
  y: number
  values?: Record<string, number | string>
}

export type BlueprintWire = {
  id: string
  from: string
  fromPin: string
  to: string
  toPin: string
}

export type Blueprint = {
  nodes: BlueprintNode[]
  wires: BlueprintWire[]
}

const execIn = (id = 'exec', label = ''): PinDef => ({ id, label, kind: 'exec', dir: 'in' })
const execOut = (id = 'then', label = ''): PinDef => ({ id, label, kind: 'exec', dir: 'out' })
const input = (id: string, label: string, kind: PinKind, fallback?: number | string): PinDef => ({ id, label, kind, dir: 'in', fallback })
const output = (id: string, label: string, kind: PinKind): PinDef => ({ id, label, kind, dir: 'out' })

const compareOps = ['==', '!=', '>', '<', '>=', '<='].map(value => ({ value, label: value }))

export const catalog: NodeSpec[] = [
  { type: 'OnStart', title: 'On Start', category: 'event', blurb: 'Fires once when play begins', pins: [execOut()] },
  { type: 'OnTick', title: 'On Tick', category: 'event', blurb: 'Fires every frame. dt is seconds', pins: [execOut(), output('dt', 'dt', 'number')] },
  {
    type: 'OnKey', title: 'On Key Pressed', category: 'event', blurb: 'Fires the frame a key goes down',
    pins: [execOut()],
    fields: [{ id: 'key', label: 'Key', kind: 'text', default: 'e', max: 16 }],
  },
  {
    type: 'OnCollision', title: 'On Collision', category: 'event', blurb: 'Fires when this actor starts touching another actor or the player',
    pins: [execOut(), output('other', 'Other', 'string')],
    fields: [{ id: 'with', label: 'With', kind: 'text', default: '', max: 32 }],
  },
  { type: 'OnCaught', title: 'On Player Caught', category: 'event', blurb: 'Fires once when this enemy reaches the player', pins: [execOut()] },
  {
    type: 'Move', title: 'Move', category: 'action', blurb: 'Adds meters. Multiply dt for meters per second',
    pins: [execIn(), execOut(), input('x', 'X', 'number', 0), input('y', 'Y', 'number', 0), input('z', 'Z', 'number', 0)],
    fields: [{ id: 'space', label: 'Space', kind: 'select', default: 'world', options: [{ value: 'world', label: 'World' }, { value: 'local', label: 'Local' }] }],
  },
  {
    type: 'Rotate', title: 'Rotate', category: 'action', blurb: 'Adds degrees',
    pins: [execIn(), execOut(), input('x', 'X°', 'number', 0), input('y', 'Y°', 'number', 0), input('z', 'Z°', 'number', 0)],
  },
  {
    type: 'SetPosition', title: 'Set Position', category: 'action', blurb: 'World position in meters',
    pins: [execIn(), execOut(), input('x', 'X', 'number', 0), input('y', 'Y', 'number', 0), input('z', 'Z', 'number', 0)],
  },
  {
    type: 'ApplyImpulse', title: 'Apply Impulse', category: 'action', blurb: 'Dynamic bodies take a physics impulse. Others get a shove',
    pins: [execIn(), execOut(), input('x', 'X', 'number', 0), input('y', 'Y', 'number', 8), input('z', 'Z', 'number', 0)],
  },
  {
    type: 'PlaySound', title: 'Play Sound', category: 'action', blurb: 'Plays this actor\'s audio file, or a short tone if it has none',
    pins: [execIn(), execOut(), input('pitch', 'Hz', 'number', 440), input('duration', 'Seconds', 'number', 0.15)],
  },
  {
    type: 'SpawnActor', title: 'Spawn Actor', category: 'action', blurb: 'Spawns a prefab at a world position until play stops',
    pins: [execIn(), execOut(), input('x', 'X', 'number', 0), input('y', 'Y', 'number', 1), input('z', 'Z', 'number', 0)],
    fields: [{ id: 'kind', label: 'Kind', kind: 'select', default: 'Crate' }],
  },
  { type: 'Destroy', title: 'Destroy', category: 'action', blurb: 'Hides this actor until play stops', pins: [execIn()] },
  {
    type: 'Print', title: 'Print', category: 'action', blurb: 'Shows a line on screen',
    pins: [execIn(), execOut(), input('text', 'Text', 'string', 'Hello'), input('value', 'Value', 'number', 0)],
  },
  {
    type: 'SetNumber', title: 'Set Number', category: 'action', blurb: 'Writes a number scene variable',
    pins: [execIn(), execOut(), input('value', 'Value', 'number', 0)],
    fields: [{ id: 'name', label: 'Name', kind: 'text', default: '', max: 32 }],
  },
  {
    type: 'SetBool', title: 'Set Bool', category: 'action', blurb: 'Writes a bool scene variable. A wire overrides the switch',
    pins: [execIn(), execOut(), input('value', 'Value', 'bool')],
    fields: [
      { id: 'name', label: 'Name', kind: 'text', default: '', max: 32 },
      { id: 'flag', label: 'Value', kind: 'select', default: 'false', options: [{ value: 'true', label: 'True' }, { value: 'false', label: 'False' }] },
    ],
  },
  {
    type: 'SetString', title: 'Set String', category: 'action', blurb: 'Writes a string scene variable',
    pins: [execIn(), execOut(), input('value', 'Value', 'string', '')],
    fields: [{ id: 'name', label: 'Name', kind: 'text', default: '', max: 32 }],
  },
  {
    type: 'LoadLevel', title: 'Load Level', category: 'action', blurb: 'Switches to another level in this project by name',
    pins: [execIn(), execOut()],
    fields: [{ id: 'level', label: 'Level', kind: 'text', default: '', max: 60 }],
  },
  { type: 'Add', title: 'Add', category: 'math', blurb: 'A + B', pins: [input('a', 'A', 'number', 0), input('b', 'B', 'number', 0), output('result', 'Result', 'number')] },
  { type: 'Multiply', title: 'Multiply', category: 'math', blurb: 'A × B', pins: [input('a', 'A', 'number', 0), input('b', 'B', 'number', 1), output('result', 'Result', 'number')] },
  {
    type: 'Branch', title: 'Branch', category: 'math', blurb: 'Sends execution to True or False',
    pins: [execIn(), input('condition', 'Condition', 'bool'), execOut('true', 'True'), execOut('false', 'False')],
  },
  {
    type: 'Compare', title: 'Compare', category: 'math', blurb: 'Compares A and B',
    pins: [input('a', 'A', 'number', 0), input('b', 'B', 'number', 0), output('result', 'Result', 'bool')],
    fields: [{ id: 'op', label: 'Op', kind: 'select', default: '>', options: compareOps }],
  },
  { type: 'GetTime', title: 'Get Time', category: 'math', blurb: 'Seconds since play started', pins: [output('seconds', 'Seconds', 'number')] },
  {
    type: 'Random', title: 'Random', category: 'math', blurb: 'Random number from Min to Max',
    pins: [input('min', 'Min', 'number', 0), input('max', 'Max', 'number', 1), output('value', 'Value', 'number')],
  },
  {
    type: 'GetNumber', title: 'Get Number', category: 'math', blurb: 'Reads a number scene variable',
    pins: [output('value', 'Value', 'number')],
    fields: [{ id: 'name', label: 'Name', kind: 'text', default: '', max: 32 }],
  },
  {
    type: 'GetBool', title: 'Get Bool', category: 'math', blurb: 'Reads a bool scene variable',
    pins: [output('value', 'Value', 'bool')],
    fields: [{ id: 'name', label: 'Name', kind: 'text', default: '', max: 32 }],
  },
  {
    type: 'GetString', title: 'Get String', category: 'math', blurb: 'Reads a string scene variable',
    pins: [output('value', 'Value', 'string')],
    fields: [{ id: 'name', label: 'Name', kind: 'text', default: '', max: 32 }],
  },
]

const byType = new Map(catalog.map(spec => [spec.type, spec]))

export function isNodeType(value: string): value is NodeType {
  return byType.has(value as NodeType)
}

export function specOf(type: NodeType) {
  return byType.get(type)!
}

export function pinDef(type: NodeType, id: string) {
  return specOf(type).pins.find(pin => pin.id === id)
}

export function defaultValues(type: NodeType) {
  const spec = specOf(type)
  const values: Record<string, number | string> = {}
  for (const pin of spec.pins) {
    if (pin.dir !== 'in' || pin.kind === 'exec' || pin.kind === 'bool') continue
    values[pin.id] = pin.fallback ?? (pin.kind === 'string' ? '' : 0)
  }
  for (const field of spec.fields ?? []) values[field.id] = field.default
  return values
}

export function hasBlueprint(graph: Blueprint | undefined) {
  return !!graph && graph.nodes.length > 0
}

export function canWire(from: BlueprintNode, fromPin: string, to: BlueprintNode, toPin: string) {
  if (from.id === to.id) return false
  const outputPin = pinDef(from.type, fromPin)
  const inputPin = pinDef(to.type, toPin)
  return !!outputPin && !!inputPin && outputPin.dir === 'out' && inputPin.dir === 'in' && outputPin.kind === inputPin.kind
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function only(value: Record<string, unknown>, keys: string[]) {
  return Object.keys(value).every(key => keys.includes(key))
}

const idPattern = /^[A-Za-z0-9_-]{1,16}$/

export function validBlueprint(value: unknown, spawnKinds?: readonly string[]) {
  if (value === undefined) return true
  if (!record(value) || !only(value, ['nodes', 'wires'])) return false
  let packed = ''
  try { packed = JSON.stringify(value) } catch { return false }
  if (packed.length > 40000) return false
  const { nodes, wires } = value as { nodes: unknown, wires: unknown }
  if (!Array.isArray(nodes) || !Array.isArray(wires) || nodes.length > blueprintNodeLimit || wires.length > blueprintWireLimit) return false
  const ids = new Set<string>()
  const nodeMap = new Map<string, BlueprintNode>()
  for (const node of nodes) {
    if (!record(node) || !only(node, ['id', 'type', 'x', 'y', 'values'])) return false
    if (typeof node.id !== 'string' || !idPattern.test(node.id) || ids.has(node.id)) return false
    if (typeof node.type !== 'string' || !isNodeType(node.type)) return false
    if (typeof node.x !== 'number' || typeof node.y !== 'number' || !Number.isFinite(node.x) || !Number.isFinite(node.y)) return false
    if (Math.abs(node.x) > 20000 || Math.abs(node.y) > 20000) return false
    const spec = specOf(node.type)
    if (node.values !== undefined) {
      if (!record(node.values)) return false
      const allowed = new Set<string>()
      for (const pin of spec.pins) if (pin.dir === 'in' && pin.kind !== 'exec' && pin.kind !== 'bool') allowed.add(pin.id)
      for (const field of spec.fields ?? []) allowed.add(field.id)
      for (const [key, raw] of Object.entries(node.values)) {
        if (!allowed.has(key)) return false
        const field = spec.fields?.find(item => item.id === key)
        if (field?.kind === 'select') {
          if (typeof raw !== 'string') return false
          if (field.options && !field.options.some(option => option.value === raw)) return false
          if (field.id === 'kind') {
            if (!/^[A-Za-z][A-Za-z0-9]{0,23}$/.test(raw)) return false
            if (spawnKinds && !spawnKinds.includes(raw)) return false
          }
          continue
        }
        if (field?.kind === 'text') {
          if (typeof raw !== 'string' || raw.length > (field.max ?? 32)) return false
          continue
        }
        const pin = spec.pins.find(item => item.id === key)
        if (pin?.kind === 'string') {
          if (typeof raw !== 'string' || raw.length > 80) return false
          continue
        }
        if (typeof raw !== 'number' || !Number.isFinite(raw) || Math.abs(raw) > 1e5) return false
      }
    }
    ids.add(node.id)
    nodeMap.set(node.id, node as unknown as BlueprintNode)
  }
  const slots = new Set<string>()
  for (const wire of wires) {
    if (!record(wire) || !only(wire, ['id', 'from', 'fromPin', 'to', 'toPin'])) return false
    if (typeof wire.id !== 'string' || !idPattern.test(wire.id) || ids.has(wire.id)) return false
    if (typeof wire.from !== 'string' || typeof wire.fromPin !== 'string' || typeof wire.to !== 'string' || typeof wire.toPin !== 'string') return false
    const from = nodeMap.get(wire.from)
    const to = nodeMap.get(wire.to)
    if (!from || !to || !canWire(from, wire.fromPin, to, wire.toPin)) return false
    const inputPin = pinDef(to.type, wire.toPin)
    const slot = `${wire.to}:${wire.toPin}`
    if (inputPin?.kind !== 'exec' && slots.has(slot)) return false
    if (inputPin?.kind !== 'exec') slots.add(slot)
    ids.add(wire.id)
  }
  return true
}
