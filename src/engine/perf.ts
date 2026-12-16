import * as THREE from 'three'
import type { Actor, Live } from './runtime'
import { defaultBody } from './body'
import { hasBlueprint } from './blueprint/graph'

const batchKinds = new Set<Actor['kind']>(['Pine', 'Boulder', 'Column', 'Crate', 'Sphere', 'Coin', 'Pad'])

export function canBatch(live: Live, playing: boolean) {
  if (!live.entry.visible || live.destroyed) return false
  if (!batchKinds.has(live.entry.kind)) return false
  const tags = live.entry.behaviors ?? []
  if (tags.some(tag => tag === 'Spin' || tag === 'Bob')) return false
  if (live.entry.script?.trim() || hasBlueprint(live.entry.blueprint)) return false
  const mode = live.entry.body?.mode ?? defaultBody.mode
  if (mode === 'dynamic' || mode === 'none') return false
  if (live.moving) return false
  if (playing && (tags.includes('Collectible') || tags.includes('Target') || tags.includes('Hazard'))) return false
  return true
}

function batchKey(live: Live) {
  const scale = live.entry.scale
  return `${live.entry.kind}|${live.entry.color}|${scale[0].toFixed(3)}|${scale[1].toFixed(3)}|${scale[2].toFixed(3)}`
}

export class StaticBatcher {
  readonly root = new THREE.Group()
  private slots: THREE.InstancedMesh[] = []

  dispose() {
    for (const mesh of this.slots) {
      this.root.remove(mesh)
    }
    this.slots = []
    this.root.removeFromParent()
    this.root.clear()
  }

  rebuild(live: Live[], host: THREE.Object3D, playing: boolean, lean = false) {
    this.dispose()
    const groups = new Map<string, Live[]>()
    for (const actor of live) {
      if (!canBatch(actor, playing)) {
        delete actor.object.userData.batched
        continue
      }
      const key = batchKey(actor)
      const bucket = groups.get(key)
      if (bucket) bucket.push(actor)
      else groups.set(key, [actor])
    }
    const matrix = new THREE.Matrix4()
    for (const actors of groups.values()) {
      if (actors.length < 2) {
        delete actors[0].object.userData.batched
        continue
      }
      const template = actors[0].object
      template.updateWorldMatrix(true, true)
      const subMeshes: THREE.Mesh[] = []
      template.traverse(node => {
        if (node instanceof THREE.Mesh) subMeshes.push(node)
      })
      if (!subMeshes.length) continue
      const meshCount = lean ? 1 : subMeshes.length
      for (let index = 0; index < meshCount; index++) {
        const source = subMeshes[index]
        const material = source.material
        const matrices: THREE.Matrix4[] = []
        for (const actor of actors) {
          actor.object.updateWorldMatrix(true, true)
          let target: THREE.Mesh | undefined
          let at = 0
          actor.object.traverse(node => {
            if (!(node instanceof THREE.Mesh)) return
            if (at++ === index) target = node
          })
          if (!target) continue
          matrix.copy(target.matrixWorld)
          matrices.push(matrix.clone())
        }
        if (matrices.length < 2) continue
        const instanced = new THREE.InstancedMesh(source.geometry, material, matrices.length)
        matrices.forEach((value, slot) => instanced.setMatrixAt(slot, value))
        instanced.instanceMatrix.needsUpdate = true
        instanced.castShadow = source.castShadow
        instanced.receiveShadow = source.receiveShadow
        instanced.frustumCulled = true
        instanced.computeBoundingSphere()
        this.root.add(instanced)
        this.slots.push(instanced)
      }
      for (const actor of actors) {
        actor.object.userData.batched = '1'
        actor.object.visible = false
      }
    }
    this.root.frustumCulled = true
    host.add(this.root)
  }

  unhide(live: Live[]) {
    for (const actor of live) {
      if (actor.object.userData.batched) {
        delete actor.object.userData.batched
        actor.object.visible = actor.entry.visible
      }
    }
  }
}

const frustum = new THREE.Frustum()
const projScreen = new THREE.Matrix4()
const lodPoint = new THREE.Vector3()

export type PerfStats = { frustumCulled: number; lodSwapped: number; instances: number }

export function updateScenePerf(camera: THREE.Camera, live: Live[], quality: number, batches: StaticBatcher | undefined): PerfStats {
  const instances = batches?.root.children.reduce((sum, child) => sum + ((child as THREE.InstancedMesh).count ?? 0), 0) ?? 0
  if (quality === 0 && live.length > 400) return { frustumCulled: 0, lodSwapped: 0, instances }
  projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
  frustum.setFromProjectionMatrix(projScreen)
  let frustumCulled = 0
  let lodSwapped = 0
  const near = quality === 0 ? 38 : quality === 1 ? 52 : 72
  const far = quality === 0 ? 110 : quality === 1 ? 160 : 240
  for (const actor of live) {
    if (actor.destroyed || actor.object.userData.batched) continue
    if (!actor.bounds.isEmpty()) {
      const visible = actor.entry.visible && frustum.intersectsBox(actor.bounds)
      if (!visible) frustumCulled++
      if (actor.object.visible !== visible) actor.object.visible = visible
    }
    const lod = actor.object.userData.lod as THREE.LOD | undefined
    if (!lod || !actor.object.visible) continue
    actor.bounds.getCenter(lodPoint)
    const distance = camera.position.distanceTo(lodPoint)
    const previous = lod.getCurrentLevel()
    lod.update(camera)
    const next = lod.getCurrentLevel()
    if (previous !== next) lodSwapped++
  }
  return { frustumCulled, lodSwapped, instances }
}

export function installActorLod(root: THREE.Group) {
  if (root.userData.lod) return
  const full = new THREE.Group()
  full.name = 'lod-full'
  while (root.children.length) full.add(root.children[0]!)
  const bounds = new THREE.Box3().setFromObject(full)
  if (bounds.isEmpty()) {
    root.add(full)
    return
  }
  const size = bounds.getSize(new THREE.Vector3())
  const center = bounds.getCenter(new THREE.Vector3())
  const paint = new THREE.MeshStandardMaterial({ color: '#7c8578', flatShading: true })
  const mid = new THREE.Mesh(new THREE.BoxGeometry(size.x * .92, size.y * .92, size.z * .92), paint)
  mid.position.copy(center)
  const far = new THREE.Mesh(new THREE.BoxGeometry(size.x * .75, size.y * .75, size.z * .75), paint.clone())
  far.position.copy(center)
  const lod = new THREE.LOD()
  lod.addLevel(full, 0)
  lod.addLevel(mid, 36)
  lod.addLevel(far, 88)
  root.add(lod)
  root.userData.lod = lod
}