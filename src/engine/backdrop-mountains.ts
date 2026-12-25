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

function fbm(x: number, y: number, octaves = 5, seed = 0) {
  let sum = 0, amp = 0.5, freq = 1
  for (let octave = 0; octave < octaves; octave++) {
    sum += amp * valueNoise(x * freq + seed * 17.3, y * freq - seed * 9.1)
    freq *= 2.02
    amp *= 0.5
  }
  return sum
}

/** Ridged multifractal — sharp erosion-like crests for distant ranges. */
function ridgedMultifractal(x: number, z: number, seed = 0) {
  let sum = 0, amp = 0.62, freq = 0.011, weight = 1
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

export type ValleyMassSpec = {
  bearing: number
  centerDistance: number
  arcWidth: number
  radialDepth: number
  maxPeak: number
  seed: number
  segU: number
  segV: number
  /** Optional Y floor (lake shoreline masses). */
  floorY?: number
  meshPrefix?: string
}

function peakHeight(worldX: number, worldZ: number, maxPeak: number, seed: number) {
  const macro = fbm(worldX * 0.0048 + seed, worldZ * 0.0048 - seed, 5, seed)
  const ridges = ridgedMultifractal(worldX, worldZ, seed)
  const crests = Math.pow(ridges, 1.02) * (0.68 + macro * 0.95)
  const foothill = 0.24 + macro * 0.36
  const detail =
    0.18 * Math.sin(worldX * 0.11 + worldZ * 0.08 + seed * 2.1) +
    0.12 * Math.sin(worldX * 0.19 - worldZ * 0.14) +
    0.08 * fbm(worldX * 0.038 + seed, worldZ * 0.038, 4, seed + 4) +
    0.05 * Math.sin(worldX * 0.31 + worldZ * 0.27)
  const land = foothill + crests * (0.82 + macro * 0.32) + detail
  const crest = THREE.MathUtils.clamp(land * 0.42, 0, 1) * maxPeak
  return THREE.MathUtils.lerp(-4.5, crest, THREE.MathUtils.smoothstep(land, 0.08, 0.58))
}

export function buildValleyMountainMass(material: THREE.Material, spec: ValleyMassSpec) {
  const { bearing, centerDistance, arcWidth, radialDepth, maxPeak, seed, segU, segV, floorY } = spec
  const positions: number[] = []
  const indices: number[] = []
  const stride = segU + 1
  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV
    const radius = centerDistance - v * radialDepth
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU
      const angle = bearing - arcWidth * 0.5 + u * arcWidth
      const x = Math.sin(angle) * radius
      const z = Math.cos(angle) * radius
      const edgeU = Math.pow(Math.sin(Math.PI * u), 0.72)
      const edgeV = Math.pow(Math.sin(Math.PI * v), 0.85)
      const belt = edgeU * edgeV
      let y = peakHeight(x, z, maxPeak, seed) * belt
      if(floorY!==undefined)y=Math.max(y,floorY)
      const micro=(hash(x*.17+seed,z*.23)-.5)*2.8*belt
      y+=micro
      positions.push(x, y, z)
    }
  }
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * stride + iu
      const b = a + stride
      indices.push(a, a + 1, b, a + 1, b + 1, b)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = `${spec.meshPrefix??'valleyMountain'}_${spec.seed.toFixed(2)}`
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.layers.set(2)
  mesh.frustumCulled = true
  return mesh
}

/** Separate lit mountain masses at 400–1500 m — not a close sky ring. */
export function buildValleyBackdropMountains(
  scene: THREE.Scene,
  materialNear: THREE.Material,
  materialFar: THREE.Material,
) {
  const group = new THREE.Group()
  group.name = 'valleyBackdrop'
  group.layers.set(2)
  group.frustumCulled = false

  const masses: ValleyMassSpec[] = [
    { bearing: Math.PI + 0.18, centerDistance: 430, arcWidth: 0.42, radialDepth: 195, maxPeak: 46, seed: 0.35, segU: 108, segV: 50 },
    { bearing: Math.PI - 0.22, centerDistance: 505, arcWidth: 0.38, radialDepth: 225, maxPeak: 50, seed: 1.15, segU: 104, segV: 46 },
    { bearing: Math.PI + 0.52, centerDistance: 575, arcWidth: 0.34, radialDepth: 190, maxPeak: 44, seed: 2.05, segU: 92, segV: 42 },
    { bearing: Math.PI - 0.58, centerDistance: 680, arcWidth: 0.36, radialDepth: 255, maxPeak: 54, seed: 3.4, segU: 100, segV: 46 },
    { bearing: Math.PI + 0.78, centerDistance: 820, arcWidth: 0.32, radialDepth: 230, maxPeak: 48, seed: 4.2, segU: 88, segV: 40 },
    { bearing: Math.PI - 0.82, centerDistance: 980, arcWidth: 0.3, radialDepth: 270, maxPeak: 56, seed: 5.1, segU: 90, segV: 42 },
    { bearing: Math.PI + 0.04, centerDistance: 1180, arcWidth: 0.48, radialDepth: 310, maxPeak: 60, seed: 6.35, segU: 118, segV: 50 },
    { bearing: Math.PI - 0.38, centerDistance: 1420, arcWidth: 0.4, radialDepth: 330, maxPeak: 64, seed: 7.8, segU: 104, segV: 46 },
  ]

  const farMaterials = new Set([4, 5, 6, 7])
  masses.forEach((spec, index) => {
    const mat = farMaterials.has(index) ? materialFar : materialNear
    group.add(buildValleyMountainMass(mat, spec))
  })

  scene.add(group)
  return group
}