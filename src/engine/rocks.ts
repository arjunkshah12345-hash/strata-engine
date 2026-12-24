import * as THREE from 'three'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { loadPbrSet, pbrTerrainBase, valleySculptedRockMaterial } from './pbr'

function hash(x: number, y: number) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return n - Math.floor(n)
}

function valueNoise(x: number, y: number) {
  const x0 = Math.floor(x), y0 = Math.floor(y)
  const fx = x - x0, fy = y - y0
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy)
  const a = hash(x0, y0), b = hash(x0 + 1, y0), c = hash(x0, y0 + 1), d = hash(x0 + 1, y0 + 1)
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy
}

function fbm(x: number, y: number, octaves = 5) {
  let sum = 0, amp = 0.5, freq = 1
  for (let octave = 0; octave < octaves; octave++) {
    sum += amp * valueNoise(x * freq, y * freq)
    freq *= 2.03
    amp *= 0.5
  }
  return sum
}

export function usesProceduralRock(asset: string) {
  return /\/rocks\/sculpted_rock(_[bc])?\.glb$/.test(asset)
}

export async function prepareSculptedRocks() {
  await loadPbrSet(pbrTerrainBase('rock'))
}

function seedFor(asset: string) {
  if (asset.includes('_b')) return 4.17
  if (asset.includes('_c')) return 8.63
  return 1.29
}

/** Rounded noise-sculpted boulder with the valley rock PBR set. */
export function buildSculptedRock(asset: string) {
  const seed = seedFor(asset)
  const geometry = new THREE.IcosahedronGeometry(0.58, 3)
  const position = geometry.attributes.position as THREE.BufferAttribute
  const vertex = new THREE.Vector3()
  for (let index = 0; index < position.count; index++) {
    vertex.fromBufferAttribute(position, index)
    const dir = vertex.clone().normalize()
    const warp = fbm(dir.x * 1.85 + seed, dir.z * 1.85 - seed * 0.4, 5)
    const lumps = fbm(dir.x * 3.6 + dir.y * 1.4 + seed, dir.z * 3.6 - dir.y * 0.9, 4)
    const pits = fbm(dir.y * 5.2 - seed, dir.x * 5.2 + dir.z * 2.1, 3)
    const radius = 0.48 + warp * 0.2 + lumps * 0.12 - pits * 0.055
    const squashX = 1.08 + 0.1 * Math.sin(seed * 1.7)
    const squashZ = 0.92 + 0.08 * Math.cos(seed * 2.1)
    let x = dir.x * radius * squashX
    let y = dir.y * radius * 0.74
    let z = dir.z * radius * squashZ
    if (y < -0.08) y = -0.08 + (y + 0.08) * 0.28
    y += 0.1
    position.setXYZ(index, x, y, z)
  }
  geometry.deleteAttribute('normal')
  geometry.deleteAttribute('uv')
  const welded = mergeVertices(geometry, 1e-4)
  welded.computeVertexNormals()
  welded.computeBoundingBox()
  geometry.dispose()
  const mesh = new THREE.Mesh(welded, valleySculptedRockMaterial())
  mesh.name = 'sculptedRock'
  mesh.castShadow = true
  mesh.receiveShadow = true
  const group = new THREE.Group()
  group.add(mesh)
  return group
}
