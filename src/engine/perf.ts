import * as THREE from 'three'
import type { Actor, Live } from './runtime'
import { actorUsesArt } from './builtin-assets'
import { defaultBody } from './body'
import { hasBlueprint } from './blueprint/graph'
import { foliageTintColors, tintFoliageInstance, usesProceduralFoliage } from './trees'

const batchKinds = new Set<Actor['kind']>(['Pine', 'Boulder', 'Column', 'Crate', 'Sphere', 'Coin', 'Pad', 'Platform'])

function quantScale(scale: number[]) {
  return scale.map(value => (Math.round(value * 4) / 4).toFixed(2)).join(',')
}

export function canBatch(live: Live, playing: boolean) {
  if (!live.entry.visible || live.destroyed) return false
  if (!actorUsesArt(live.entry) && !batchKinds.has(live.entry.kind)) return false
  const tags = live.entry.behaviors ?? []
  if (tags.some(tag => tag === 'Spin' || tag === 'Bob')) return false
  if (live.entry.script?.trim() || hasBlueprint(live.entry.blueprint)) return false
  const mode = live.entry.body?.mode ?? defaultBody.mode
  if (mode === 'dynamic' || mode === 'none') return false
  if (live.moving) return false
  if (playing && (tags.includes('Collectible') || tags.includes('Target') || tags.includes('Hazard'))) return false
  return true
}

function batchKey(live: Live, coarse = false) {
  const entry = live.entry
  if (entry.name?.startsWith('Pier') && entry.map) {
    return `pier|${entry.color}|${entry.roughness ?? ''}|${entry.map}`
  }
  const id = entry.asset && actorUsesArt(entry) ? entry.asset : entry.kind
  const foliage = /\/trees\/|bush_detailed|\/foliage\//.test(entry.asset ?? '')
  const scale = (coarse || foliage) && entry.asset ? '' : `|${quantScale(entry.scale)}`
  return `${id}|${entry.color}${scale}`
}

function foliageSeed(entry: Actor) {
  return Math.abs(Math.round((entry.position[0] * 73856093) ^ (entry.position[2] * 19349663) ^ (entry.position[1] * 83492791))) || 1
}

function applyInstanceFoliageTint(instanced: THREE.InstancedMesh, material: THREE.Material, actors: Live[]) {
  if (!(material instanceof THREE.MeshStandardMaterial)) return
  if (material.userData.strataLeaf || material.userData.strataBark) {
    instanced.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(actors.length * 3), 3)
  }
  actors.forEach((actor, slot) => {
    const { leaf, bark } = foliageTintColors(foliageSeed(actor.entry))
    if (material.userData.strataLeaf) instanced.setColorAt(slot, leaf)
    else if (material.userData.strataBark) instanced.setColorAt(slot, bark)
  })
  if (instanced.instanceColor) instanced.instanceColor.needsUpdate = true
}

export class StaticBatcher {
  readonly root = new THREE.Group()
  private slots: THREE.InstancedMesh[] = []
  dispose() {
    for (const mesh of this.slots) this.root.remove(mesh)
    this.slots = []
    this.root.removeFromParent()
    this.root.clear()
  }

  rebuild(live: Live[], host: THREE.Object3D, playing: boolean, lean = false, coarse = false) {
    this.dispose()
    const groups = new Map<string, Live[]>()
    for (const actor of live) {
      if (!canBatch(actor, playing)) {
        delete actor.object.userData.batched
        continue
      }
      const key = batchKey(actor, coarse)
      const bucket = groups.get(key)
      if (bucket) bucket.push(actor)
      else groups.set(key, [actor])
    }
    const matrix = new THREE.Matrix4()
    for (const actors of groups.values()) {
      if (actors.length < 2) {
        delete actors[0].object.userData.batched
        const solo = actors[0]!
        if (solo.entry.asset && usesProceduralFoliage(solo.entry.asset)) {
          tintFoliageInstance(solo.object, foliageSeed(solo.entry), false)
        }
        continue
      }
      const template = actors[0].object
      template.updateWorldMatrix(true, true)
      const batchRoot = lodFullMeshRoot(template)
      const subMeshes: THREE.Mesh[] = []
      batchRoot.traverse(node => {
        if (!(node instanceof THREE.Mesh)) return
        if (node.userData.strataLodImpostor) return
        subMeshes.push(node)
      })
      if (!subMeshes.length) continue
      const meshCount = subMeshes.length
      for (let index = 0; index < meshCount; index++) {
        const source = subMeshes[index]
        const material = Array.isArray(source.material) ? source.material[0]! : source.material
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
        applyInstanceFoliageTint(instanced, material, actors)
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
const shadowCenter = new THREE.Vector3()

export type PerfStats = { frustumCulled: number; lodSwapped: number; instances: number }

const shadowBudget = [0, 22, 44]

export function applyShadowCasters(camera: THREE.Camera, quality: number, roots: THREE.Object3D[], always: THREE.Object3D[] = []) {
  const budget = shadowBudget[THREE.MathUtils.clamp(quality, 0, 2)] ?? 44
  const casters: THREE.Object3D[] = []
  const collect = (root: THREE.Object3D) => {
    root.traverse(node => {
      if ((node instanceof THREE.Mesh || node instanceof THREE.InstancedMesh) && node.userData.strataShadow !== false) {
        casters.push(node)
      }
    })
  }
  for (const root of roots) collect(root)
  for (const mesh of always) mesh.castShadow = true
  if (budget <= 0) {
    for (const node of casters) node.castShadow = false
    return
  }
  const cam = camera.position
  casters.sort((a, b) => {
    shadowCenter.setFromMatrixPosition(a.matrixWorld)
    const da = cam.distanceToSquared(shadowCenter)
    shadowCenter.setFromMatrixPosition(b.matrixWorld)
    const db = cam.distanceToSquared(shadowCenter)
    return da - db
  })
  for (let index = 0; index < casters.length; index++) casters[index].castShadow = index < budget
}

export function updateScenePerf(
  camera: THREE.Camera,
  live: Live[],
  quality: number,
  batches: StaticBatcher | undefined,
  bench = false,
  marketingCapture = false,
): PerfStats {
  const instances = batches?.root.children.reduce((sum, child) => sum + ((child as THREE.InstancedMesh).count ?? 0), 0) ?? 0
  if (quality === 0 && live.length > 400 && !bench && !marketingCapture) {
    return { frustumCulled: 0, lodSwapped: 0, instances }
  }
  projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
  frustum.setFromProjectionMatrix(projScreen)
  let frustumCulled = 0
  let lodSwapped = 0
  const near = quality === 0 ? 34 : quality === 1 ? 48 : 68
  const far = marketingCapture ? 2400 : quality === 0 ? 96 : quality === 1 ? 142 : 220
  for (const actor of live) {
    if (actor.destroyed || actor.object.userData.batched) continue
    if (actor.object.userData.captureHidden) {
      actor.object.visible = false
      continue
    }
    if (!actor.bounds.isEmpty()) {
      lodPoint.copy(actor.bounds.getCenter(new THREE.Vector3()))
      const dist = camera.position.distanceTo(lodPoint)
      const visible = actor.entry.visible && dist < far && frustum.intersectsBox(actor.bounds)
      if (!visible) frustumCulled++
      if (actor.object.visible !== visible) actor.object.visible = visible
    }
    const lod = actor.object.userData.lod as THREE.LOD | undefined
    if (!lod || !actor.object.visible) continue
    actor.bounds.getCenter(lodPoint)
    const previous = lod.getCurrentLevel()
    if (marketingCapture) {
      for (let level = 1; level < lod.levels.length; level++) lod.levels[level]!.distance = 1e7
    }
    lod.update(camera)
    const next = lod.getCurrentLevel()
    if (previous !== next) lodSwapped++
  }
  return { frustumCulled, lodSwapped, instances }
}

export function lodFullMeshRoot(root: THREE.Object3D) {
  const lod = root.userData.lod as THREE.LOD | undefined
  if (!lod) return root
  const full = lod.children.find(child => child.name === 'lod-full')
  return full ?? lod.children[0] ?? root
}

/** Grey box impostors are for simple primitives only — foliage and GLB art keep full meshes at every distance. */
export function installActorLod(root: THREE.Group, options?: { impostor?: boolean }) {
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
  const useImpostor = options?.impostor !== false
  if (!useImpostor || Math.max(size.x, size.y, size.z) < 2.4) {
    root.add(full)
    return
  }
  const center = bounds.getCenter(new THREE.Vector3())
  const paint = new THREE.MeshStandardMaterial({ color: '#7c8578', flatShading: true })
  const mid = new THREE.Mesh(new THREE.BoxGeometry(size.x * .92, size.y * .92, size.z * .92), paint)
  mid.position.copy(center)
  mid.userData.strataLodImpostor = true
  const far = new THREE.Mesh(new THREE.BoxGeometry(size.x * .75, size.y * .75, size.z * .75), paint.clone())
  far.position.copy(center)
  far.userData.strataLodImpostor = true
  const lod = new THREE.LOD()
  lod.addLevel(full, 0)
  lod.addLevel(mid, 48)
  lod.addLevel(far, 110)
  root.add(lod)
  root.userData.lod = lod
}