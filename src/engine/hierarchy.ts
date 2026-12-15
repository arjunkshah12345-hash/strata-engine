import * as THREE from 'three'
import type { Actor } from './runtime'

const round = (value: number, digits = 4) => {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

export function makeId(used?: Set<string>) {
  let id = ''
  do {
    id = `a${Math.random().toString(36).slice(2, 10)}`
  } while (id.length < 4 || used?.has(id))
  return id
}

export function ensureActors(entries: Actor[]) {
  const used = new Set<string>()
  for (const entry of entries) {
    if (typeof entry.id !== 'string' || !/^[\w-]{1,40}$/.test(entry.id) || used.has(entry.id)) entry.id = makeId(used)
    used.add(entry.id)
  }
  const byId = new Map(entries.map(entry => [entry.id!, entry]))
  const state = new Map<string, number>()
  const visit = (id: string): boolean => {
    const mark = state.get(id) ?? 0
    if (mark === 1) return false
    if (mark === 2) return true
    state.set(id, 1)
    const entry = byId.get(id)
    const parent = entry?.parent
    if (parent && (!byId.has(parent) || !visit(parent))) delete entry?.parent
    state.set(id, 2)
    return true
  }
  for (const entry of entries) if (entry.id) visit(entry.id)
}

export function parentIndex(entries: Actor[], index: number) {
  const id = entries[index]?.parent
  if (!id) return -1
  return entries.findIndex(entry => entry.id === id)
}

export function childIndices(entries: Actor[], index: number) {
  const id = entries[index]?.id
  if (!id) return []
  const children: number[] = []
  entries.forEach((entry, child) => { if (entry.parent === id) children.push(child) })
  return children
}

export function isDescendant(entries: Actor[], ancestor: number, index: number) {
  let parent = parentIndex(entries, index)
  for (let guard = 0; parent >= 0 && guard < 64; guard++) {
    if (parent === ancestor) return true
    parent = parentIndex(entries, parent)
  }
  return false
}

export function topmost(entries: Actor[], indices: number[]) {
  const chosen = new Set(indices)
  return indices.filter(index => {
    if (!entries[index]) return false
    let parent = parentIndex(entries, index)
    for (let guard = 0; parent >= 0 && guard < 64; guard++) {
      if (chosen.has(parent)) return false
      parent = parentIndex(entries, parent)
    }
    return true
  })
}

export function subtree(entries: Actor[], roots: number[]) {
  const ordered: number[] = []
  const seen = new Set<number>()
  const visit = (index: number) => {
    if (seen.has(index) || !entries[index]) return
    seen.add(index)
    ordered.push(index)
    for (const child of childIndices(entries, index)) visit(child)
  }
  for (const index of roots) visit(index)
  return ordered
}

export function localMatrix(entry: Actor) {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(entry.position[0], entry.position[1], entry.position[2]),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(entry.rotation[0], entry.rotation[1], entry.rotation[2], 'XYZ')),
    new THREE.Vector3(entry.scale[0] || 1, entry.scale[1] || 1, entry.scale[2] || 1),
  )
}

export function worldMatrix(entries: Actor[], index: number) {
  const chain: number[] = []
  const seen = new Set<number>()
  let cursor = index
  while (cursor >= 0 && !seen.has(cursor)) {
    seen.add(cursor)
    chain.push(cursor)
    cursor = parentIndex(entries, cursor)
  }
  const matrix = new THREE.Matrix4()
  for (const cursor of chain.reverse()) matrix.multiply(localMatrix(entries[cursor]))
  return matrix
}

export function writeLocal(entry: Actor, matrix: THREE.Matrix4) {
  const position = new THREE.Vector3()
  const quaternion = new THREE.Quaternion()
  const scale = new THREE.Vector3()
  matrix.decompose(position, quaternion, scale)
  const euler = new THREE.Euler().setFromQuaternion(quaternion, 'XYZ')
  const clamp = (value: number) => Math.min(10000, Math.max(-10000, value))
  entry.position = [clamp(round(position.x)), clamp(round(position.y)), clamp(round(position.z))]
  entry.rotation = [round(euler.x, 5), round(euler.y, 5), round(euler.z, 5)]
  entry.scale = [clamp(round(scale.x)), clamp(round(scale.y)), clamp(round(scale.z))]
}

export function reparent(entries: Actor[], indices: number[], parent: number) {
  ensureActors(entries)
  if (parent >= 0 && !entries[parent]?.id) return 0
  const next = parent >= 0 ? entries[parent].id : undefined
  const tops = topmost(entries, indices).filter(index => {
    if (parent >= 0 && (index === parent || isDescendant(entries, index, parent))) return false
    return entries[index].parent !== next
  })
  if (!tops.length) return 0
  const worlds = new Map(tops.map(index => [index, worldMatrix(entries, index)]))
  const inverse = (parent >= 0 ? worldMatrix(entries, parent) : new THREE.Matrix4()).invert()
  for (const index of tops) {
    writeLocal(entries[index], inverse.clone().multiply(worlds.get(index)!))
    if (next) entries[index].parent = next
    else delete entries[index].parent
  }
  return tops.length
}

export function releaseRemoved(entries: Actor[], removed: Set<number>) {
  const plans: {index: number, parent: number, world: THREE.Matrix4}[] = []
  entries.forEach((_, index) => {
    if (removed.has(index)) return
    let parent = parentIndex(entries, index)
    if (parent < 0 || !removed.has(parent)) return
    while (parent >= 0 && removed.has(parent)) parent = parentIndex(entries, parent)
    plans.push({index, parent, world: worldMatrix(entries, index)})
  })
  const basis = new Map<number, THREE.Matrix4>()
  for (const plan of plans) if (plan.parent >= 0 && !basis.has(plan.parent)) basis.set(plan.parent, worldMatrix(entries, plan.parent))
  for (const plan of plans) {
    const parentWorld = plan.parent >= 0 ? basis.get(plan.parent)! : new THREE.Matrix4()
    writeLocal(entries[plan.index], parentWorld.clone().invert().multiply(plan.world))
    if (plan.parent >= 0 && entries[plan.parent]?.id) entries[plan.index].parent = entries[plan.parent].id
    else delete entries[plan.index].parent
  }
}

export function linkObjects(entries: Actor[], objects: THREE.Object3D[]) {
  const byId = new Map<string, THREE.Object3D>()
  entries.forEach((entry, index) => { if (entry.id && objects[index]) byId.set(entry.id, objects[index]) })
  entries.forEach((entry, index) => {
    const child = objects[index]
    const parent = entry.parent ? byId.get(entry.parent) : undefined
    if (child && parent && parent !== child) parent.add(child)
  })
}

export function writeWorldPosition(object: THREE.Object3D, x: number, y: number, z: number) {
  const parent = object.parent
  if (!parent) {
    object.position.set(x, y, z)
    return
  }
  parent.updateWorldMatrix(true, false)
  object.position.set(x, y, z).applyMatrix4(new THREE.Matrix4().copy(parent.matrixWorld).invert())
}
