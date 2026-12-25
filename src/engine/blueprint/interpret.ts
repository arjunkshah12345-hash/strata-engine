import * as THREE from 'three'
import { clearPrint, playTone, showPrint } from './effects'
import { hasBlueprint, pinDef, validBlueprint, type Blueprint, type BlueprintNode, type NodeType } from './graph'
import { writeWorldPosition } from '../hierarchy'

export type BlueprintActor = {
  entry: {
    name: string
    kind: string
    visible: boolean
    behaviors?: readonly string[]
    blueprint?: Blueprint
    body?: { mass: number, mode: string }
    audio?: string
  }
  object: THREE.Object3D
  bounds: THREE.Box3
  destroyed?: boolean
}

export type SpawnResult = { actor?: BlueprintActor, error?: string }

export type BlueprintVars = {
  has(name: string): boolean
  typeOf?(name: string): 'number' | 'bool' | 'string' | undefined
  number(name: string): number
  bool(name: string): boolean
  text(name: string): string
  set(name: string, value: unknown): boolean
}

export type BlueprintApi = {
  actors: BlueprintActor[]
  time: () => number
  keys: ReadonlySet<string>
  playerBox: () => THREE.Box3 | null
  spawn: (kind: string, x: number, y: number, z: number) => SpawnResult
  destroy: (actor: BlueprintActor) => void
  impulse: (actor: BlueprintActor, x: number, y: number, z: number) => void
  print?: (text: string) => void
  sound?: (frequency: number, duration: number) => void
  playClip?: (actor: BlueprintActor) => void
  variables?: BlueprintVars
  justCaught?: (actor: BlueprintActor) => boolean
  loadLevel?: (name: string) => string
}

export type BlueprintSession = { errors: string[], tick(dt: number): void, caught(dt: number): void }

type Value = number | string | boolean
type Pulse = { dt: number, other: string, memo: Map<string, Value>, stack: string[] }
type Steps = { n: number }

const delta = new THREE.Vector3()
const worldPoint = new THREE.Vector3()

function clamp(value: number, limit: number) {
  if (!Number.isFinite(value)) return 0
  return Math.min(limit, Math.max(-limit, value))
}

function formatNum(value: number) {
  if (!Number.isFinite(value)) return '0'
  return String(Math.round(value * 1000) / 1000)
}

function asNumber(value: Value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'boolean') return value ? 1 : 0
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

function asBool(value: Value) {
  if (typeof value === 'boolean') return value
  if (typeof value === 'number') return Number.isFinite(value) && value !== 0
  return value !== '' && value !== '0' && value !== 'false'
}

function asString(value: Value) {
  if (typeof value === 'string') return value.slice(0, 80)
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  return formatNum(value)
}

function compare(op: string, left: number, right: number) {
  switch (op) {
    case '!=': return left !== right
    case '>': return left > right
    case '<': return left < right
    case '>=': return left >= right
    case '<=': return left <= right
    default: return left === right
  }
}

function nodesOf(actor: BlueprintActor, type: NodeType) {
  return actor.entry.blueprint?.nodes.filter(node => node.type === type) ?? []
}

function nodeById(graph: Blueprint, id: string) {
  return graph.nodes.find(node => node.id === id)
}

export function bindBlueprints(api: BlueprintApi): BlueprintSession {
  const started = new WeakSet<BlueprintActor>()
  const blocked = new WeakSet<BlueprintActor>()
  const seen = new WeakMap<BlueprintActor, Map<string, string>>()
  const ids = new WeakMap<object, string>()
  const down = new Set<string>()
  const errors: string[] = []
  const missing = new Set<string>()
  let serial = 1
  let printed = 0
  let sounds = 0
  clearPrint()

  const fail = (actor: BlueprintActor, text: string) => {
    if (errors.length >= 12) return
    const line = `${actor.entry.name}: ${text}`
    if (!errors.includes(line)) errors.push(line)
  }

  const emit = (actor: BlueprintActor, text: string) => {
    if (printed >= 8) return
    printed++
    ;(api.print ?? showPrint)(`${actor.entry.name}: ${text}`.slice(0, 180))
  }

  const tone = (frequency: number, duration: number) => {
    if (sounds >= 4) return
    sounds++
    ;(api.sound ?? playTone)(frequency, duration)
  }

  const varName = (node: BlueprintNode) => String(node.values?.name ?? '').trim().slice(0, 32)

  const knownVar = (actor: BlueprintActor, node: BlueprintNode, type: 'number' | 'bool' | 'string') => {
    const name = varName(node)
    if (!name) return ''
    const key = `${actor.entry.name}:${name}`
    if (!api.variables?.has(name)) {
      if (!missing.has(key)) {
        missing.add(key)
        fail(actor, `unknown variable ${name}`)
      }
      return ''
    }
    const actual = api.variables.typeOf?.(name)
    if (actual && actual !== type) {
      if (!missing.has(key)) {
        missing.add(key)
        fail(actor, `${name} is a ${actual}`)
      }
      return ''
    }
    return name
  }

  const literal = (node: BlueprintNode, pin: string): Value => {
    const spec = pinDef(node.type, pin)
    const raw = node.values?.[pin]
    if (!spec || spec.kind === 'exec') return 0
    if (spec.kind === 'bool') return raw === 1 || raw === 'true'
    if (spec.kind === 'string') return typeof raw === 'string' ? raw.slice(0, 80) : String(spec.fallback ?? '')
    if (typeof raw === 'number' && Number.isFinite(raw)) return raw
    return typeof spec.fallback === 'number' ? spec.fallback : 0
  }

  const readOutput = (actor: BlueprintActor, node: BlueprintNode, pin: string, pulse: Pulse): Value => {
    const key = `${node.id}:${pin}`
    const cached = pulse.memo.get(key)
    if (cached !== undefined) return cached
    if (pulse.stack.includes(key)) return 0
    pulse.stack.push(key)
    const read = (id: string) => readInput(actor, node, id, pulse)
    let value: Value = 0
    switch (node.type) {
      case 'Add': value = asNumber(read('a')) + asNumber(read('b')); break
      case 'Multiply': value = asNumber(read('a')) * asNumber(read('b')); break
      case 'Compare': value = compare(String(node.values?.op ?? '>'), asNumber(read('a')), asNumber(read('b'))); break
      case 'GetTime': value = api.time(); break
      case 'Random': {
        const min = Math.min(asNumber(read('min')), asNumber(read('max')))
        const max = Math.max(asNumber(read('min')), asNumber(read('max')))
        value = min + Math.random() * (max - min)
        break
      }
      case 'OnTick': value = pin === 'dt' ? pulse.dt : 0; break
      case 'OnCollision': value = pin === 'other' ? pulse.other : ''; break
      case 'GetNumber': value = api.variables?.number(knownVar(actor, node, 'number')) ?? 0; break
      case 'GetBool': value = api.variables?.bool(knownVar(actor, node, 'bool')) ?? false; break
      case 'GetString': value = api.variables?.text(knownVar(actor, node, 'string')) ?? ''; break
      default: value = 0
    }
    pulse.stack.pop()
    pulse.memo.set(key, value)
    return value
  }

  const readInput = (actor: BlueprintActor, node: BlueprintNode, pin: string, pulse: Pulse): Value => {
    const graph = actor.entry.blueprint
    const wire = graph?.wires.find(item => item.to === node.id && item.toPin === pin)
    if (wire && graph) {
      const source = nodeById(graph, wire.from)
      if (source) return readOutput(actor, source, wire.fromPin, pulse)
    }
    return literal(node, pin)
  }

  const runExec = (actor: BlueprintActor, node: BlueprintNode, pulse: Pulse, steps: Steps) => {
    if (actor.destroyed) return
    if (steps.n >= 64) {
      fail(actor, 'blueprint stopped after 64 steps')
      return
    }
    steps.n++
    const graph = actor.entry.blueprint
    if (!graph) return
    const read = (pin: string) => readInput(actor, node, pin, pulse)
    const follow = (pin: string) => {
      if (actor.destroyed) return
      for (const wire of graph.wires) {
        if (wire.from !== node.id || wire.fromPin !== pin) continue
        const next = nodeById(graph, wire.to)
        if (next) runExec(actor, next, pulse, steps)
      }
    }
    switch (node.type) {
      case 'OnStart':
      case 'OnTick':
      case 'OnKey':
      case 'OnCollision':
      case 'OnCaught':
        follow('then')
        break
      case 'Move': {
        delta.set(clamp(asNumber(read('x')), 100), clamp(asNumber(read('y')), 100), clamp(asNumber(read('z')), 100))
        if (node.values?.space === 'local') {
          delta.applyQuaternion(actor.object.quaternion)
          actor.object.position.add(delta)
        } else {
          actor.object.getWorldPosition(worldPoint).add(delta)
          writeWorldPosition(actor.object, worldPoint.x, worldPoint.y, worldPoint.z)
        }
        follow('then')
        break
      }
      case 'Rotate':
        actor.object.rotation.x += THREE.MathUtils.degToRad(clamp(asNumber(read('x')), 360))
        actor.object.rotation.y += THREE.MathUtils.degToRad(clamp(asNumber(read('y')), 360))
        actor.object.rotation.z += THREE.MathUtils.degToRad(clamp(asNumber(read('z')), 360))
        follow('then')
        break
      case 'SetPosition':
        writeWorldPosition(actor.object, clamp(asNumber(read('x')), 10000), clamp(asNumber(read('y')), 10000), clamp(asNumber(read('z')), 10000))
        follow('then')
        break
      case 'ApplyImpulse':
        api.impulse(actor, clamp(asNumber(read('x')), 5000), clamp(asNumber(read('y')), 5000), clamp(asNumber(read('z')), 5000))
        follow('then')
        break
      case 'PlaySound':
        if (actor.entry.audio) {
          if (sounds < 4) {
            sounds++
            api.playClip?.(actor)
          }
        } else tone(Math.min(4000, Math.max(40, asNumber(read('pitch')))), Math.min(1.5, Math.max(0.02, asNumber(read('duration')))))
        follow('then')
        break
      case 'SpawnActor': {
        const result = api.spawn(String(node.values?.kind || 'Crate'), clamp(asNumber(read('x')), 10000), clamp(asNumber(read('y')), 10000), clamp(asNumber(read('z')), 10000))
        if (result.error) fail(actor, result.error)
        follow('then')
        break
      }
      case 'Destroy':
        api.destroy(actor)
        break
      case 'Print': {
        const text = asString(read('text'))
        const wired = graph.wires.some(wire => wire.to === node.id && wire.toPin === 'value')
        emit(actor, wired ? `${text} ${formatNum(asNumber(read('value')))}`.trim() : text)
        follow('then')
        break
      }
      case 'Branch':
        follow(asBool(read('condition')) ? 'true' : 'false')
        break
      case 'SetNumber':
      case 'SetBool':
      case 'SetString': {
        const expect = node.type === 'SetBool' ? 'bool' : node.type === 'SetString' ? 'string' : 'number'
        const name = knownVar(actor, node, expect)
        if (name && api.variables) {
          if (node.type === 'SetBool') {
            const wired = graph.wires.some(wire => wire.to === node.id && wire.toPin === 'value')
            api.variables.set(name, wired ? asBool(read('value')) : String(node.values?.flag ?? 'false') === 'true')
          } else if (node.type === 'SetString') api.variables.set(name, asString(read('value')))
          else api.variables.set(name, asNumber(read('value')))
        }
        follow('then')
        break
      }
      case 'LoadLevel': {
        const error = api.loadLevel?.(String(node.values?.level ?? '').trim())
        if (error) fail(actor, error)
        follow('then')
        break
      }
      default:
        break
    }
  }

  const fire = (actor: BlueprintActor, node: BlueprintNode, dt: number, other: string) => {
    try { runExec(actor, node, { dt, other, memo: new Map(), stack: [] }, { n: 0 }) }
    catch (error) { fail(actor, error instanceof Error ? error.message : 'blueprint error') }
  }

  const accept = (actor: BlueprintActor) => {
    if (blocked.has(actor) || actor.destroyed) return false
    if (!hasBlueprint(actor.entry.blueprint)) return false
    if (!validBlueprint(actor.entry.blueprint)) {
      blocked.add(actor)
      fail(actor, 'invalid blueprint')
      return false
    }
    return true
  }

  const pump = () => {
    for (let guard = 0; guard < 16; guard++) {
      const pending = api.actors.filter(actor => accept(actor) && !started.has(actor))
      if (!pending.length) break
      for (const actor of pending) {
        started.add(actor)
        for (const node of nodesOf(actor, 'OnStart')) fire(actor, node, 0, '')
      }
    }
  }

  const keyHit = (node: BlueprintNode, pressed: ReadonlySet<string>) => {
    const key = String(node.values?.key ?? 'e').toLowerCase()
    if (!key) return false
    if (key === ' ' || key === 'space') return pressed.has(' ') || pressed.has('space')
    return pressed.has(key)
  }

  const began = (actor: BlueprintActor) => {
    const now = new Map<string, string>()
    const player = api.playerBox()
    if (player && !actor.bounds.isEmpty() && actor.bounds.intersectsBox(player)) now.set('player', 'Player')
    for (const other of api.actors) {
      if (other === actor || other.destroyed || !other.entry.visible || !other.object.visible) continue
      if (actor.bounds.isEmpty() || other.bounds.isEmpty() || !actor.bounds.intersectsBox(other.bounds)) continue
      let id = ids.get(other)
      if (!id) ids.set(other, id = `a${serial++}`)
      now.set(id, other.entry.name)
    }
    const previous = seen.get(actor) ?? new Map<string, string>()
    seen.set(actor, now)
    const names: string[] = []
    for (const [id, name] of now) if (!previous.has(id)) names.push(name)
    return names
  }

  const caught = (dt: number) => {
    if (!api.justCaught) return
    for (const actor of api.actors) {
      if (!accept(actor) || !started.has(actor) || actor.destroyed || !api.justCaught(actor)) continue
      for (const node of nodesOf(actor, 'OnCaught')) fire(actor, node, dt, '')
    }
  }

  pump()
  return {
    errors,
    caught,
    tick(dt: number) {
      printed = 0
      sounds = 0
      const pressed = new Set<string>()
      for (const key of api.keys) if (!down.has(key)) pressed.add(key)
      down.clear()
      for (const key of api.keys) down.add(key)
      for (const actor of api.actors) {
        if (!started.has(actor) || blocked.has(actor) || actor.destroyed || !hasBlueprint(actor.entry.blueprint)) continue
        actor.bounds.setFromObject(actor.object)
        for (const node of nodesOf(actor, 'OnTick')) fire(actor, node, dt, '')
        if (actor.destroyed) continue
        for (const node of nodesOf(actor, 'OnKey')) if (keyHit(node, pressed)) fire(actor, node, dt, '')
        if (actor.destroyed || !nodesOf(actor, 'OnCollision').length) continue
        {
          for (const name of began(actor)) {
            for (const node of nodesOf(actor, 'OnCollision')) {
              const filter = String(node.values?.with ?? '').trim().toLowerCase()
              if (!filter || name.toLowerCase().includes(filter)) fire(actor, node, dt, name)
            }
          }
        }
      }
      pump()
    },
  }
}
