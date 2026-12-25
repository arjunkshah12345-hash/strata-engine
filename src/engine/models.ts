import * as THREE from 'three'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import type { Actor } from './runtime'
import { actorUsesArt, isPackagedAsset, PAWN_ASSET, builtinPrefabs } from './builtin-assets'

export function packagedAssetsForActors(entries: Actor[]) {
  const urls = new Set<string>()
  for (const entry of entries) {
    if (entry.kind === 'Model' && typeof entry.asset === 'string' && isPackagedAsset(entry.asset)) urls.add(entry.asset)
    else if (actorUsesArt(entry) && entry.asset) urls.add(entry.asset)
  }
  return [...urls]
}

export function packagedModelsReady(urls: string[]) {
  return urls.length > 0 && urls.every(url => models.has(url))
}
import { installActorLod } from './perf'
import { applyKenneyNature, applyPawnAsset, applyQuaterniusRock, applyQuaterniusTree, applyValleyStone, usesKenneyNature, usesQuaterniusRock, usesQuaterniusTree, usesValleyStone } from './pbr'
import { buildFoliageAsset, prepareTreeAssets, tintFoliageInstance, usesProceduralFoliage } from './trees'
import { buildSculptedRock, prepareSculptedRocks, usesProceduralRock } from './rocks'

const maxBytes = 8 * 1024 * 1024
const tooLarge = 'GLB exceeds 8 MiB'
const embeddedOnly = 'Use a self-contained GLB with embedded textures and buffers'
type Model = { scene: THREE.Group, clips: Map<string, THREE.AnimationClip> }
const models = new Map<string, Model>()
const mixers = new WeakMap<THREE.Object3D, THREE.AnimationMixer>()
const inflight = new Map<string, Promise<void>>()

export { isPackagedAsset }

export function assetStorageWeight(asset: string) {
  return isPackagedAsset(asset) ? 0 : asset.length
}

function validateEmbeddedGlb(buffer: ArrayBuffer) {
  const view = new DataView(buffer)
  const word = (offset: number) => view.getUint32(offset, true)
  if (buffer.byteLength < 20 || word(0) !== 0x46546c67 || word(4) !== 2 || word(8) !== buffer.byteLength || word(16) !== 0x4e4f534a) throw Error('Expected a GLB 2.0 file')
  const end = 20 + word(12)
  if (end > buffer.byteLength || end % 4 || end !== buffer.byteLength && (end + 8 > buffer.byteLength || word(end + 4) !== 0x004e4942 || end + 8 + word(end) !== buffer.byteLength)) throw Error('Invalid GLB chunks')
  const data = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, end - 20)))
  for (const resource of [...data.buffers ?? [], ...data.images ?? []]) {
    if (resource.uri !== undefined && (typeof resource.uri !== 'string' || !/^data:[^,]*;base64,/i.test(resource.uri))) throw Error(embeddedOnly)
  }
  let elements = 0
  for (const accessor of data.accessors ?? []) {
    if (!Number.isSafeInteger(accessor.count) || accessor.count < 0 || (elements += accessor.count) > 12_000_000) throw Error('Invalid or oversized GLB geometry')
  }
}

function finishModel(scene: THREE.Group, animations: THREE.AnimationClip[], asset: string) {
  const bounds = new THREE.Box3().setFromObject(scene)
  if (bounds.isEmpty() || !Number.isFinite(bounds.getSize(new THREE.Vector3()).length())) throw Error('GLB has no usable geometry')
  const procedural = usesProceduralFoliage(asset) || usesProceduralRock(asset)
  const softShadow = !procedural && /\/foliage\/|flowers\.glb|bush_detailed|\/trees\//.test(asset)
  scene.traverse(object => {
    if (!object.name) object.name = object.uuid
    if (object instanceof THREE.Mesh) {
      object.castShadow = procedural ? object.name !== 'leaves' : !softShadow
      object.receiveShadow = true
      if (object instanceof THREE.SkinnedMesh) object.frustumCulled = false
    }
  })
  if (asset === PAWN_ASSET) applyPawnAsset(scene)
  else if (usesValleyStone(asset)) applyValleyStone(scene, asset)
  else if (usesQuaterniusRock(asset)) applyQuaterniusRock(scene)
  else if (procedural) { /* materials already authored on the generated tree */ }
  else if (usesKenneyNature(asset)) applyKenneyNature(scene, asset)
  else if (usesQuaterniusTree(asset)) applyQuaterniusTree(scene)
  const clips = new Map<string, THREE.AnimationClip>()
  animations.forEach((clip, index) => {
    const label = clip.name.trim() || `Animation ${index + 1}`
    let name = label, suffix = 2
    while (clips.has(name)) name = `${label} (${suffix++})`
    clips.set(name, clip)
  })
  models.set(asset, { scene, clips })
}

async function prepare(asset: string) {
  if (models.has(asset)) return
  const pending = inflight.get(asset)
  if (pending) return pending
  const job = loadAssetBody(asset).finally(() => inflight.delete(asset))
  inflight.set(asset, job)
  return job
}

async function loadAssetBody(asset: string) {
  if (models.has(asset)) return
  if (usesProceduralFoliage(asset)) {
    await prepareTreeAssets()
    finishModel(buildFoliageAsset(asset), [], asset)
    return
  }
  if (usesProceduralRock(asset)) {
    await prepareSculptedRocks()
    finishModel(buildSculptedRock(asset), [], asset)
    return
  }
  if (isPackagedAsset(asset)) {
    const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js')
    const loader = new GLTFLoader()
    const root = asset.slice(0, asset.lastIndexOf('/') + 1)
    const file = asset.slice(root.length)
    loader.setPath(root)
    const gltf = await loader.loadAsync(file)
    finishModel(gltf.scene as THREE.Group, gltf.animations, asset)
    return
  }
  if (asset.length > 4 * Math.ceil(maxBytes / 3)) throw Error(tooLarge)
  const bytes = Uint8Array.from(atob(asset), char => char.charCodeAt(0))
  if (bytes.length > maxBytes) throw Error(tooLarge)
  validateEmbeddedGlb(bytes.buffer)
  const manager = new THREE.LoadingManager().setURLModifier(url => {
    if (!/^(blob:|data:)/i.test(url)) throw Error(embeddedOnly)
    return url
  })
  let failed = false
  manager.onError = () => { failed = true }
  const { parseGlb } = await import('./gltf')
  const { scene, animations } = await parseGlb(bytes.buffer as ArrayBuffer, manager)
  if (failed) throw Error('Could not decode embedded GLB resources')
  finishModel(scene, animations, asset)
}

export async function preparePackagedAssets() {
  await prepare(PAWN_ASSET)
}

/** Browser thumbnails — skips the 19 MiB Poly Haven pack (loads on placement via prepareModels). */
export async function prepareCatalogAssets() {
  for (const prefab of builtinPrefabs) {
    if (prefab.asset.includes('/polyhaven/')) continue
    await prepare(prefab.asset)
    await new Promise<void>(resolve => { setTimeout(resolve, 0) })
  }
}

export async function importModel(file: File) {
  if (file.size > maxBytes) throw Error(tooLarge)
  const bytes = new Uint8Array(await file.arrayBuffer())
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000))
  const asset = btoa(binary)
  await prepare(asset)
  return { asset, animation: animationNames(asset)[0] ?? '' }
}

export async function prepareModels(entries: Actor[]) {
  for (const entry of entries) {
    const usesArt = actorUsesArt(entry)
    if (entry.kind !== 'Model' && !usesArt) {
      if (entry.asset !== undefined || entry.animation !== undefined) throw Error('Unexpected model data')
      continue
    }
    if (typeof entry.asset !== 'string' || !entry.asset) throw Error('Missing GLB data')
    await prepare(entry.asset)
    if (entry.animation !== undefined && entry.animation !== '' && !models.get(entry.asset)!.clips.has(entry.animation)) throw Error('Invalid animation clip')
  }
}

export function animationNames(asset: string) { return Array.from(models.get(asset)?.clips.keys() ?? []) }

export function getPreparedModel(asset: string) { return models.get(asset) }

export function releaseModelsExcept(keep: Set<string>) {
  for (const [asset, model] of models) {
    if (keep.has(asset)) continue
    models.delete(asset)
    model.scene.traverse(object => {
      if (!(object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Points)) return
      object.geometry.dispose()
      for (const material of [object.material].flat()) {
        for (const value of Object.values(material)) if (value instanceof THREE.Texture) value.dispose()
        material.dispose()
      }
    })
  }
}

export function instantiateModel(entry: Actor): THREE.Group {
  const model = models.get(entry.asset ?? '')
  if (!model) throw Error('GLB not prepared')
  const instance = clone(model.scene) as THREE.Group
  if (usesProceduralFoliage(entry.asset ?? '')) {
    const seed = Math.abs(Math.round((entry.position[0] * 73856093) ^ (entry.position[2] * 19349663) ^ (entry.position[1] * 83492791)))
    tintFoliageInstance(instance, seed || 1, true)
  }
  const clip = model.clips.get(entry.animation ?? '')
  if (clip) {
    const mixer = new THREE.AnimationMixer(instance)
    const action = mixer.clipAction(clip)
    if (entry.loop === false) {
      action.setLoop(THREE.LoopOnce, 1)
      action.clampWhenFinished = true
    } else action.setLoop(THREE.LoopRepeat, Infinity)
    action.play()
    mixers.set(instance, mixer)
  }
  const asset = entry.asset ?? ''
  const richArt = /\/trees\/|\/foliage\/|\/cliffs\/|\/ruins\/|\/polyhaven\//.test(asset)
    || (/\/rocks\//.test(asset) && !usesProceduralRock(asset))
  installActorLod(instance, { impostor: !richArt })
  return instance
}

export function tickModel(root: THREE.Object3D, delta: number) {
  root.traverse(object => mixers.get(object)?.update(delta))
}