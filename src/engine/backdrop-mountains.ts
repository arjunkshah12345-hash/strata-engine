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
function ridgedMultifractal(x: number, z: number) {
  let sum = 0, amp = 0.62, freq = 0.011, weight = 1
  for (let layer = 0; layer < 6; layer++) {
    let n = valueNoise(x * freq + 41.2, z * freq - 17.8)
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

function backdropHeight(worldX: number, worldZ: number, ridgeBias = 0) {
  const macro = fbm(worldX * 0.0045, worldZ * 0.0045, 4)
  const ridges = ridgedMultifractal(worldX, worldZ)
  const erosion = Math.pow(ridges, 1.35) * (0.55 + macro * 0.9)
  const valleyPull = THREE.MathUtils.smoothstep(Math.hypot(worldX, worldZ), 72, 118)
  const shoulder = 1 - valleyPull * 0.42
  const detail =
    0.18 * Math.sin(worldX * 0.09 + worldZ * 0.07) +
    0.11 * Math.sin(worldX * 0.16 - worldZ * 0.12 + ridgeBias)
  return (erosion * 38 + macro * 9 + detail * 4) * shoulder - 6.2
}

function buildRidgeSegment(
  material: THREE.Material,
  angle: number,
  distance: number,
  width: number,
  depth: number,
  seed: number,
) {
  const segW = 128, segD = 92
  const geom = new THREE.PlaneGeometry(width, depth, segW, segD)
  geom.rotateX(-Math.PI / 2)
  const pos = geom.attributes.position as THREE.BufferAttribute
  const cx = Math.cos(angle) * distance, cz = Math.sin(angle) * distance

  const halfW = width * 0.5, halfD = depth * 0.5
  for (let index = 0; index < pos.count; index++) {
    const lx = pos.getX(index), lz = pos.getZ(index)
    const wx = cx + lx, wz = cz + lz
    const edgeX = 1 - Math.pow(THREE.MathUtils.clamp(Math.abs(lx) / halfW, 0, 1), 1.35)
    const edgeZ = 1 - Math.pow(THREE.MathUtils.clamp(Math.abs(lz) / halfD, 0, 1), 1.35)
    const falloff = edgeX * edgeZ
    const rise = Math.pow(THREE.MathUtils.smoothstep(falloff, 0.0, 0.90), 1.42)
    const peak = backdropHeight(wx, wz, seed)
    pos.setY(index, THREE.MathUtils.lerp(-6.8, peak, rise))
  }
  geom.computeVertexNormals()

  const mesh = new THREE.Mesh(geom, material)
  mesh.position.set(cx, 0, cz)
  mesh.castShadow = false
  mesh.receiveShadow = false
  mesh.layers.set(2)
  return mesh
}

/** Sky-ring terrain meshes replacing low-poly rock instances. */
export function buildValleyBackdropMountains(
  scene: THREE.Scene,
  materialNear: THREE.Material,
  materialFar: THREE.Material,
) {
  const group = new THREE.Group()
  group.name = 'valleyBackdrop'
  const count = 12
  for (let index = 0; index < count; index++) {
    const angle = (index / count) * Math.PI * 2 + 0.31
    const wobble = Math.sin(index * 1.7) * 0.08
    const distance = 102 + (index % 3) * 11 + wobble * 14
    const width = 52 + (index % 4) * 8
    const depth = 36 + (index % 5) * 5
    const material = index % 2 ? materialFar : materialNear
    group.add(buildRidgeSegment(material, angle, distance, width, depth, index * 2.17))
  }
  scene.add(group)
  return group
}
