import * as THREE from 'three'
import { buildValleyMountainMass, type ValleyMassSpec } from './backdrop-mountains'
import { valleyLakeIslandMaterial, valleySculptedRockMaterial } from './pbr'
import { buildFoliageAsset, tintFoliageInstance } from './trees'

type LakeIslandSpec = { cx: number; cz: number; radius: number; height: number; seed: number; trees: number }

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

function islandFbm(x: number, z: number, seed: number) {
  let sum = 0, amp = 0.5, freq = 1.4
  for (let o = 0; o < 4; o++) {
    sum += amp * valueNoise(x * freq + seed * 3.1, z * freq - seed * 1.7)
    freq *= 2.05
    amp *= 0.48
  }
  return sum
}

function islandHeight(localX: number, localZ: number, radius: number, peak: number, seed: number) {
  const r = Math.hypot(localX, localZ) / radius
  const edge = THREE.MathUtils.clamp(1 - r, 0, 1)
  if (edge <= 0) return -1.45
  const dome = Math.pow(Math.cos(Math.min(r, 1) * Math.PI * 0.5), 1.28) * edge
  const noise =
    (hash(localX * 1.7 + seed, localZ * 1.3) - 0.5) * 0.38 +
    (hash(localX * 3.1 - seed, localZ * 2.7) - 0.5) * 0.2 +
    (islandFbm(localX, localZ, seed) - 0.5) * 0.28
  const ridge = Math.pow(Math.sin(localX * 0.85 + seed), 2) * 0.06 * edge
  const sand = -1.38 + dome * (peak + 1.38) * (0.86 + noise * 0.3) + ridge
  return sand
}

function buildLakeIsland(spec: LakeIslandSpec) {
  const group = new THREE.Group()
  group.name = `valleyLakeIsland_${spec.seed.toFixed(1)}`
  group.position.set(spec.cx, 0, spec.cz)
  const seg = 28
  const positions: number[] = []
  const indices: number[] = []
  for (let iz = 0; iz <= seg; iz++) {
    const tz = (iz / seg - 0.5) * 2
    for (let ix = 0; ix <= seg; ix++) {
      const tx = (ix / seg - 0.5) * 2
      const localX = tx * spec.radius
      const localZ = tz * spec.radius
      positions.push(localX, islandHeight(localX, localZ, spec.radius, spec.height, spec.seed), localZ)
    }
  }
  const stride = seg + 1
  for (let iz = 0; iz < seg; iz++) {
    for (let ix = 0; ix < seg; ix++) {
      const a = iz * stride + ix
      const b = a + stride
      indices.push(a, a + 1, b, a + 1, b + 1, b)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const land = new THREE.Mesh(geometry, valleyLakeIslandMaterial())
  land.receiveShadow = true
  land.castShadow = true
  land.layers.set(2)
  group.add(land)

  const rockMat = valleySculptedRockMaterial()
  for (let rock = 0; rock < 7; rock++) {
    const angle = spec.seed * 2.1 + rock * 0.92
    const dist = spec.radius * (0.82 + hash(rock, spec.seed) * 0.22)
    const rx = Math.sin(angle) * dist
    const rz = Math.cos(angle) * dist
    const ry = islandHeight(rx, rz, spec.radius, spec.height, spec.seed + rock)
    if (ry < -1.22) continue
    const scale = 0.14 + hash(rock * 3, spec.seed) * 0.16
    const boulder = new THREE.Mesh(new THREE.IcosahedronGeometry(scale, 1), rockMat)
    boulder.position.set(rx, ry + scale * 0.3, rz)
    boulder.rotation.set(0, angle, (hash(rock, spec.seed) - 0.5) * 0.15)
    boulder.castShadow = true
    boulder.layers.set(2)
    group.add(boulder)
  }

  for (let tree = 0; tree < spec.trees; tree++) {
    const angle = spec.seed * 0.7 + tree * (Math.PI * 2) / spec.trees + hash(tree, spec.seed)
    const dist = spec.radius * (0.08 + hash(tree + 1, spec.seed) * 0.38)
    const tx = Math.sin(angle) * dist
    const tz = Math.cos(angle) * dist
    const ty = islandHeight(tx, tz, spec.radius, spec.height, spec.seed + tree)
    if (ty < -1.12) continue
    const asset = tree % 3 === 0 ? '/assets/trees/birch.glb' : '/assets/trees/oak.glb'
    const foliage = buildFoliageAsset(asset)
    tintFoliageInstance(foliage, Math.floor(spec.seed * 1000 + tree * 97))
    const scale = 0.48 + hash(tree * 2, spec.seed) * 0.18
    foliage.scale.setScalar(scale)
    foliage.position.set(tx, ty, tz)
    foliage.rotation.y = angle + hash(tree * 4, spec.seed) * 0.6
    foliage.traverse(node => { node.layers.set(2) })
    group.add(foliage)
  }

  return group
}

type BirdFlock = {
  center: THREE.Vector3
  orbit: number
  height: number
  speed: number
  phase: number
  birds: number
}

const birdMatrix = new THREE.Matrix4()
const birdPos = new THREE.Vector3()
const birdRot = new THREE.Quaternion()
const birdScale = new THREE.Vector3(1, 1, 1)
const birdEuler = new THREE.Euler()

export function tickValleyBirds(group: THREE.Object3D, time: number) {
  const flocks = group.userData.flocks as BirdFlock[] | undefined
  const mesh = group.userData.mesh as THREE.InstancedMesh | undefined
  if (!flocks || !mesh) return
  let index = 0
  for (const flock of flocks) {
    for (let bird = 0; bird < flock.birds; bird++) {
      const t = time * flock.speed + flock.phase + bird * 0.85
      const angle = t * 0.9
      const wobble = Math.sin(t * 3.2 + bird) * 0.35
      const x = flock.center.x + Math.cos(angle) * (flock.orbit + wobble)
      const z = flock.center.z + Math.sin(angle) * (flock.orbit + wobble * 0.6)
      const y = flock.height + Math.sin(t * 4.1 + bird * 1.3) * 0.45
      birdPos.set(x, y, z)
      birdEuler.set(Math.sin(t * 6) * 0.18, -angle + Math.PI * 0.5, 0)
      birdRot.setFromEuler(birdEuler)
      birdMatrix.compose(birdPos, birdRot, birdScale)
      mesh.setMatrixAt(index++, birdMatrix)
    }
  }
  mesh.instanceMatrix.needsUpdate = true
}

function buildBirds() {
  const flocks: BirdFlock[] = [
    { center: new THREE.Vector3(8, 0, 12), orbit: 5.5, height: 11, speed: 0.22, phase: 0.4, birds: 6 },
    { center: new THREE.Vector3(-18, 0, 22), orbit: 7, height: 13.5, speed: 0.18, phase: 1.8, birds: 5 },
    { center: new THREE.Vector3(28, 0, -8), orbit: 6.2, height: 10.5, speed: 0.25, phase: 3.1, birds: 4 },
  ]
  const total = flocks.reduce((sum, flock) => sum + flock.birds, 0)
  const wing = new THREE.PlaneGeometry(0.22, 0.08)
  const body = new THREE.MeshStandardMaterial({ color: '#242a30', roughness: 0.9, metalness: 0, side: THREE.DoubleSide })
  const birds = new THREE.InstancedMesh(wing, body, total)
  birds.name = 'valleyBirdInstances'
  birds.castShadow = false
  birds.receiveShadow = false
  birds.layers.set(2)
  birds.frustumCulled = false
  const group = new THREE.Group()
  group.name = 'valleyBirds'
  group.userData.flocks = flocks
  group.userData.mesh = birds
  group.add(birds)
  tickValleyBirds(group, 0)
  return group
}

const shoreFoothills: ValleyMassSpec[] = [
  { bearing: 0.25, centerDistance: 78, arcWidth: 0.68, radialDepth: 34, maxPeak: 18, seed: 11.2, segU: 58, segV: 30, floorY: -1.42, meshPrefix: 'valleyShore' },
  { bearing: 1.35, centerDistance: 86, arcWidth: 0.62, radialDepth: 38, maxPeak: 20, seed: 12.4, segU: 54, segV: 28, floorY: -1.42, meshPrefix: 'valleyShore' },
  { bearing: 2.55, centerDistance: 96, arcWidth: 0.64, radialDepth: 42, maxPeak: 22, seed: 13.6, segU: 56, segV: 30, floorY: -1.42, meshPrefix: 'valleyShore' },
  { bearing: -0.55, centerDistance: 108, arcWidth: 0.7, radialDepth: 46, maxPeak: 24, seed: 14.8, segU: 60, segV: 32, floorY: -1.42, meshPrefix: 'valleyShore' },
  { bearing: 0.92, centerDistance: 124, arcWidth: 0.58, radialDepth: 50, maxPeak: 26, seed: 15.3, segU: 58, segV: 30, floorY: -1.42, meshPrefix: 'valleyShore' },
  { bearing: 2.05, centerDistance: 142, arcWidth: 0.6, radialDepth: 54, maxPeak: 28, seed: 16.1, segU: 62, segV: 32, floorY: -1.42, meshPrefix: 'valleyShore' },
  { bearing: -1.1, centerDistance: 168, arcWidth: 0.52, radialDepth: 58, maxPeak: 30, seed: 17.5, segU: 60, segV: 32, floorY: -1.42, meshPrefix: 'valleyShore' },
]

const lakeIslands: LakeIslandSpec[] = [
  { cx: 26, cz: 16, radius: 3.6, height: 0.95, seed: 3.2, trees: 5 },
  { cx: -34, cz: 28, radius: 2.6, height: 0.72, seed: 5.8, trees: 4 },
  { cx: 42, cz: -24, radius: 2.9, height: 0.78, seed: 7.4, trees: 3 },
]

/** Mid-field shoreline hills, lake islets, and bird flocks — not part of `valleyBackdrop`. */
export function buildValleyWorldComposition(scene: THREE.Scene, _shoreMaterial: THREE.Material) {
  const group = new THREE.Group()
  group.name = 'valleyWorld'
  group.layers.set(2)
  group.frustumCulled = false

  const foothillMat = valleyLakeIslandMaterial()
  for (const spec of shoreFoothills) {
    group.add(buildValleyMountainMass(foothillMat, spec))
  }
  for (const spec of lakeIslands) {
    group.add(buildLakeIsland(spec))
  }
  group.add(buildBirds())

  scene.add(group)
  return group
}