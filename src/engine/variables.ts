export const maxVars = 32
export const varName = /^[A-Za-z][A-Za-z0-9_]{0,31}$/
const reserved = new Set(['get', 'set', 'has'])

export type VarType = 'number' | 'bool' | 'string'
export type GameVar = { name: string, type: VarType, value: number | boolean | string }

export function coerceVar(type: VarType, value: unknown): number | boolean | string {
  if (type === 'number') {
    const num = typeof value === 'number' ? value : typeof value === 'boolean' ? (value ? 1 : 0) : Number(value)
    return Number.isFinite(num) ? Math.min(1e6, Math.max(-1e6, num)) : 0
  }
  if (type === 'bool') {
    if (typeof value === 'boolean') return value
    if (typeof value === 'number') return Number.isFinite(value) && value !== 0
    const text = String(value).trim().toLowerCase()
    return text === 'true' || text === '1'
  }
  return String(value ?? '').slice(0, 120)
}

export function readVariables(value: unknown): GameVar[] | undefined {
  if (value === undefined) return
  if (!Array.isArray(value) || value.length > maxVars) throw Error('Invalid variables')
  const names = new Set<string>()
  const list: GameVar[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object') throw Error('Invalid variables')
    const raw = item as Record<string, unknown>
    if (typeof raw.name !== 'string' || !varName.test(raw.name) || reserved.has(raw.name) || names.has(raw.name)) throw Error('Invalid variables')
    if (raw.type !== 'number' && raw.type !== 'bool' && raw.type !== 'string') throw Error('Invalid variables')
    names.add(raw.name)
    list.push({ name: raw.name, type: raw.type, value: coerceVar(raw.type, raw.value) })
  }
  return list
}

export class VarStore {
  private map = new Map<string, GameVar>()

  constructor(list?: GameVar[]) {
    this.reset(list)
  }

  reset(list?: GameVar[]) {
    this.map.clear()
    for (const item of list ?? []) this.map.set(item.name, { name: item.name, type: item.type, value: coerceVar(item.type, item.value) })
  }

  has(name: string) {
    return this.map.has(name)
  }

  get(name: string) {
    return this.map.get(name)?.value
  }

  set(name: string, value: unknown) {
    const item = this.map.get(name)
    if (!item) return false
    item.value = coerceVar(item.type, value)
    return true
  }

  number(name: string) {
    const value = this.get(name)
    return typeof value === 'number' ? value : 0
  }

  bool(name: string) {
    return this.get(name) === true
  }

  text(name: string) {
    const value = this.get(name)
    if (value === undefined) return ''
    if (typeof value === 'number') return String(Math.round(value * 1000) / 1000)
    return String(value)
  }

  names() {
    return [...this.map.keys()]
  }

  typeOf(name: string) {
    return this.map.get(name)?.type
  }
}
