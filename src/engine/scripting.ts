export const maxScriptLength = 8000

export type Vec3 = { x: number, y: number, z: number }
export type ScriptKeys = { down(key: string): boolean }
export type ScriptVars = {
  get(name: string): number | boolean | string | undefined
  set(name: string, value: unknown): boolean
  has(name: string): boolean
}
export type ScriptHost = { name: string, script?: string, position: Vec3, rotation: Vec3, scale: Vec3, active?: () => boolean }
export type ScriptSession = { errors: string[], update(dt: number): void }

const blocked = ['globalThis', 'window', 'document', 'self', 'global', 'fetch', 'XMLHttpRequest', 'WebSocket', 'Function']

function message(error: unknown) {
  return error instanceof Error ? error.message : 'Script error'
}

function keysFor(pressed: ReadonlySet<string>): ScriptKeys {
  const down = (key: string) => {
    const name = String(key).toLowerCase()
    if (name === 'space' || name === ' ') return pressed.has(' ') || pressed.has('space')
    return pressed.has(name)
  }
  return new Proxy({ down } as ScriptKeys, {
    get(target, prop) {
      if (prop === 'down') return down
      if (typeof prop !== 'string' || prop === 'then') return undefined
      return prop in target ? target[prop as 'down'] : down(prop)
    },
    set() { return false },
  })
}

function instantiate(source: string, api: { position: Vec3, rotation: Vec3, scale: Vec3, keys: ScriptKeys, vars: ScriptVars, readonly time: number }) {
  if (source.length > maxScriptLength) throw Error(`Script exceeds ${maxScriptLength} characters`)
  const run = new Function(
    'api',
    ...blocked,
    'eval',
    `const runScript = function() {
       "use strict";
       const position = api.position, rotation = api.rotation, scale = api.scale, keys = api.keys, vars = api.vars;
       const time = { valueOf(){return api.time}, toString(){return String(api.time)}, [Symbol.toPrimitive](){return api.time} };
       ${source}
       return {
         onStart: typeof onStart === "function" ? onStart : null,
         onUpdate: typeof onUpdate === "function" ? onUpdate : null
       };
     };
     return runScript();`,
  ) as (api: unknown, ...rest: unknown[]) => { onStart: (() => void) | null, onUpdate: ((dt: number) => void) | null }
  return run(api, ...blocked.map(() => undefined), undefined)
}

export function scriptError(source: string) {
  if (!source.trim()) return ''
  if (source.length > maxScriptLength) return `Script exceeds ${maxScriptLength} characters`
  try {
    new Function('position', 'rotation', 'scale', 'keys', 'time', `"use strict";\n${source}`)
    return ''
  } catch (error) {
    return message(error)
  }
}

const emptyVars: ScriptVars = { get() { return undefined }, set() { return false }, has() { return false } }

function scriptVars(store?: ScriptVars): ScriptVars {
  if (!store) return emptyVars
  const api = {
    get: (name: string) => store.get(String(name)),
    set: (name: string, value: unknown) => store.set(String(name), value),
    has: (name: string) => store.has(String(name)),
  }
  return new Proxy(api, {
    get(target, prop) {
      if (prop === 'get' || prop === 'set' || prop === 'has') return target[prop]
      if (typeof prop !== 'string' || prop === 'then') return undefined
      return store.get(prop)
    },
    set(_target, prop, value) {
      if (typeof prop !== 'string' || prop === 'get' || prop === 'set' || prop === 'has') return false
      store.set(prop, value)
      return true
    },
  })
}

export function bindScripts(hosts: ScriptHost[], pressed: ReadonlySet<string>, now: () => number, vars?: ScriptVars): ScriptSession {
  const keys = keysFor(pressed)
  const shared = scriptVars(vars)
  const updates: { name: string, update(dt: number): void, active?: () => boolean }[] = []
  const errors: string[] = []
  for (const host of hosts) {
    const source = host.script?.trim()
    if (!source) continue
    const api = {
      position: host.position,
      rotation: host.rotation,
      scale: host.scale,
      keys,
      vars: shared,
      get time() { return now() },
    }
    try {
      const handlers = instantiate(source, api)
      handlers.onStart?.()
      if (handlers.onUpdate) updates.push({ name: host.name, update: handlers.onUpdate, active: host.active })
    } catch (error) {
      errors.push(`${host.name}: ${message(error)}`)
    }
  }
  return {
    errors,
    update(dt: number) {
      for (let index = 0; index < updates.length; index++) {
        if (updates[index].active && !updates[index].active?.()) {
          updates.splice(index, 1)
          index--
          continue
        }
        try { updates[index].update(dt) }
        catch (error) {
          errors.push(`${updates[index].name}: ${message(error)}`)
          updates.splice(index, 1)
          index--
        }
      }
    },
  }
}
