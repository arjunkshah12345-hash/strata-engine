import * as THREE from 'three'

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
    freq *= 2.02
    amp *= 0.5
  }
  return sum
}

/** Ridged multifractal — sharp erosion-like crests for distant ranges. */
function ridgedMultifractal(x: number, z: number, seed = 0) {
  let sum = 0, amp = 0.62, freq = 0.013, weight = 1
  for (let layer = 0; layer < 6; layer++) {
    let n = valueNoise(x * freq + 41.2 + seed, z * freq - 17.8 - seed * 0.37)
    n = 1 - Math.abs(n * 2 - 1)
    n *= n
    n *= weight
    weight = THREE.MathUtils.clamp(n * 2.15, 0, 1)
    sum += n * amp
    freq *= 2.17
    amp *= 0.52
  }
  return sum
}

function rangeHeight(
  worldX: number,
  worldZ: number,
  inner: number,
  crest: number,
  outer: number,
  seed: number,
  peakScale: number,
) {
  const radius = Math.hypot(worldX, worldZ)
  const rise = THREE.MathUtils.smoothstep(radius, inner, inner + 9.5)
  const fall = 1 - THREE.MathUtils.smoothstep(radius, outer - 12, outer)
  const belt = rise * fall
  const crestBand = THREE.MathUtils.smoothstep(radius, inner + 6, crest - 4)
    * (1 - THREE.MathUtils.smoothstep(radius, crest + 10, outer - 8))
  const macro = fbm(worldX * 0.0052 + seed, worldZ * 0.0052 - seed, 4)
  const ridges = ridgedMultifractal(worldX, worldZ, seed)
  const peaks = Math.pow(ridges, 1.18) * (0.62 + macro * 0.85)
  const viewTowardBay = THREE.MathUtils.clamp(-worldZ / Math.max(radius, 1), 0, 1)
  const foothill = 1.55 + macro * 1.85 + viewTowardBay * 2.4
  const detail =
    0.22 * Math.sin(worldX * 0.085 + worldZ * 0.06 + seed) +
    0.14 * Math.sin(worldX * 0.15 - worldZ * 0.11)
  const land = foothill + peaks * peakScale * crestBand * (1 + viewTowardBay * 0.28) + detail * (0.6 + crestBand)
  return THREE.MathUtils.lerp(-5.6, land, Math.pow(belt, 0.76))
}

function islandHeight(
  worldX: number,
  worldZ: number,
  centerX: number,
  centerZ: number,
  radius: number,
  peak: number,
  seed: number,
) {
  const dx = worldX - centerX
  const dz = worldZ - centerZ
  const radial = Math.hypot(dx, dz)
  const edge = 1 - THREE.MathUtils.smoothstep(radius * 0.72, radius, radial)
  if (edge <= 0) return -5.8
  const macro = fbm(worldX * 0.028 + seed, worldZ * 0.028 - seed, 4)
  const ridges = ridgedMultifractal(worldX + seed * 12, worldZ - seed * 8, seed)
  const crest = Math.pow(ridges, 1.12) * (0.5 + macro * 0.95)
  const shore = THREE.MathUtils.smoothstep(-1.45, 0.35, -1.35 + edge * (peak + 1.2))
  const lift = edge * shore * (3.4 + crest * peak * 1.08 + macro * 3.1)
  return THREE.MathUtils.lerp(-5.4, lift - 0.85, Math.pow(edge, 0.74))
}

function buildMidIsland(
  material: THREE.Material,
  centerX: number,
  centerZ: number,
  radius: number,
  peak: number,
  seed: number,
) {
  const grid = 34
  const positions: number[] = []
  const indices: number[] = []
  for (let row = 0; row <= grid; row++) {
    const tz = row / grid
    const z = centerZ + (tz - 0.5) * radius * 2.05
    for (let col = 0; col <= grid; col++) {
      const tx = col / grid
      const x = centerX + (tx - 0.5) * radius * 2.05
      positions.push(x, islandHeight(x, z, centerX, centerZ, radius, peak, seed), z)
    }
  }
  const stride = grid + 1
  for (let row = 0; row < grid; row++) {
    for (let col = 0; col < grid; col++) {
      const a = row * stride + col
      const b = a + stride
      indices.push(a, a + 1, b, a + 1, b + 1, b)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const mesh = new THREE.Mesh(geometry, material)
  mesh.castShadow = false
  mesh.receiveShadow = false
  mesh.layers.set(2)
  mesh.frustumCulled = false
  return mesh
}

function buildRangeRing(
  material: THREE.Material,
  inner: number,
  crest: number,
  outer: number,
  seed: number,
  peakScale: number,
) {
  const radial = 72, angular = 220
  const positions: number[] = []
  const indices: number[] = []
  for (let ring = 0; ring <= radial; ring++) {
    const t = ring / radial
    const radius = THREE.MathUtils.lerp(inner, outer, t)
    for (let step = 0; step <= angular; step++) {
      const angle = (step / angular) * Math.PI * 2
      const x = Math.sin(angle) * radius
      const z = Math.cos(angle) * radius
      positions.push(x, rangeHeight(x, z, inner, crest, outer, seed, peakScale), z)
    }
  }
  const stride = angular + 1
  for (let ring = 0; ring < radial; ring++) {
    for (let step = 0; step < angular; step++) {
      const a = ring * stride + step
      const b = a + stride
      indices.push(a, a + 1, b, a + 1, b + 1, b)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const mesh = new THREE.Mesh(geometry, material)
  mesh.castShadow = false
  mesh.receiveShadow = false
  mesh.layers.set(2)
  mesh.frustumCulled = false
  return mesh
}

/** Continuous sky-ring ranges that rise from the water and sink again — no plane-edge plateau. */
export function buildValleyBackdropMountains(
  scene: THREE.Scene,
  materialNear: THREE.Material,
  materialFar: THREE.Material,
) {
  const group = new THREE.Group()
  group.name = 'valleyBackdrop'
  group.layers.set(2)
  group.frustumCulled = false
  group.scale.set(1, 1.42, 1)
  const hills: Array<[number, number, number, number, number]> = [
    [-1.5, -10.5, 14, 18, 0.45],
    [2.5, -14.8, 15, 19, 0.95],
    [-5.2, -17.5, 12, 15, 1.45],
    [4.8, -21.5, 13, 17, 1.95],
    [-0.5, -26.5, 16, 20, 0.65],
    [-8.2, -25.5, 11, 14, 2.15],
  ]
  for (const [cx, cz, rad, peak, seed] of hills) {
    group.add(buildMidIsland(materialNear, cx, cz, rad, peak, seed))
  }
  group.add(buildRangeRing(materialNear, 74, 98, 126, 0.55, 30))
  group.add(buildRangeRing(materialNear, 98, 122, 152, 1.05, 34))
  group.add(buildRangeRing(materialFar, 120, 144, 184, 2.8, 32))
  scene.add(group)
  return group
}
