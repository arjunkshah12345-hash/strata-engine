import type { Actor, Kind } from './runtime'
import { actor } from './runtime'

export type BuiltinPrefab = {
  id: string
  label: string
  kind: Kind
  asset: string
  scale?: [number, number, number]
  color?: string
}

export const PAWN_ASSET = '/assets/character/knight.glb'

export const builtinPrefabs: BuiltinPrefab[] = [
  { id: 'rock-kenney', label: 'Rock', kind: 'Boulder', asset: '/assets/rocks/rock_large.glb' },
  { id: 'rock-quaternius', label: 'Moss rock', kind: 'Boulder', asset: '/assets/rocks/quaternius_rock.glb' },
  { id: 'rock-polyhaven', label: 'Coast rocks', kind: 'Boulder', asset: '/assets/polyhaven/coast_rocks_01/coast_rocks.gltf', scale: [.55, .55, .55] },
  { id: 'cliff-kenney', label: 'Cliff', kind: 'Boulder', asset: '/assets/cliffs/cliff_large.glb', scale: [1.15, 1.15, 1.15] },
  { id: 'tree-oak', label: 'Oak tree', kind: 'Pine', asset: '/assets/trees/oak.glb' },
  { id: 'tree-birch', label: 'Birch tree', kind: 'Pine', asset: '/assets/trees/birch.glb' },
  { id: 'bush', label: 'Bush', kind: 'Pine', asset: '/assets/foliage/bush_detailed.glb', scale: [.9, .9, .9] },
  { id: 'flowers', label: 'Wildflowers', kind: 'Pine', asset: '/assets/foliage/flowers.glb', scale: [.7, .7, .7] },
  { id: 'ruin-crypt', label: 'Crypt', kind: 'Tower', asset: '/assets/ruins/crypt.glb', scale: [.35, .35, .35] },
  { id: 'ruin-pillar', label: 'Obelisk', kind: 'Column', asset: '/assets/ruins/pillar_obelisk.glb', scale: [1.1, 1.1, 1.1] },
  { id: 'ruin-cross', label: 'Grave cross', kind: 'Column', asset: '/assets/ruins/gravestone.glb', scale: [.55, .55, .55] },
]

const artKinds = new Set<Kind>(['Pine', 'Boulder', 'Column', 'Tower', 'Crate', 'Sphere'])

export function isPackagedAsset(asset: string) {
  return asset.startsWith('/assets/')
}

export function actorUsesArt(entry: Pick<Actor, 'kind' | 'asset'>) {
  return !!entry.asset && isPackagedAsset(entry.asset) && artKinds.has(entry.kind)
}

export function builtinActor(def: BuiltinPrefab, x = 0, z = 0, y = 0): Actor {
  const entry = actor(def.kind, x, z, y)
  entry.name = def.label
  entry.asset = def.asset
  if (def.scale) entry.scale = [...def.scale]
  if (def.color) entry.color = def.color
  return entry
}

export function allPackagedUrls() {
  const urls = new Set<string>([PAWN_ASSET])
  for (const prefab of builtinPrefabs) urls.add(prefab.asset)
  return [...urls]
}