import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { strataWindTime } from './sun-sync'

const leafRects: [number, number, number, number][] = [
  [0.1661, 0.834, 0.3321, 0.917], [0.0, 0.75, 0.1661, 0.834], [0.1661, 0.75, 0.3321, 0.834], [0.5, 0.75, 0.6661, 0.834],
  [0.1661, 0.584, 0.3321, 0.667], [0.1661, 0.5, 0.3321, 0.584], [0.5, 0.5, 0.6661, 0.584], [0.1661, 0.334, 0.3321, 0.417],
  [0.5, 0.334, 0.6661, 0.417], [0.1661, 0.167, 0.3321, 0.25], [0.5, 0.167, 0.6661, 0.25], [0.8321, 0.084, 1.0, 0.167],
  [0.5, 0.0, 0.6661, 0.084], [0.3321, 0.917, 0.5, 1.0], [0.0, 0.834, 0.1661, 0.917], [0.5, 0.417, 0.6661, 0.5],
  [0.1661, 0.25, 0.3321, 0.334], [0.6661, 0.25, 0.8321, 0.334], [0.3321, 0.167, 0.5, 0.25], [0.1661, 0.084, 0.3321, 0.167],
]

const loader = new THREE.TextureLoader()
let leafMap: THREE.Texture | undefined
let barkMaps: { color: THREE.Texture, normal: THREE.Texture, roughness: THREE.Texture } | undefined
let ready: Promise<void> | undefined

function wire(texture: THREE.Texture, color: boolean) {
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 8
  texture.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace
  texture.needsUpdate = true
  return texture
}

function wait(texture: THREE.Texture) {
  return new Promise<void>((resolve, reject) => {
    const check = () => {
      const image = texture.image as HTMLImageElement | undefined
      if (!image) { setTimeout(check, 16); return }
      if (image.complete && image.naturalWidth) { resolve(); return }
      image.addEventListener('load', () => resolve(), { once: true })
      image.addEventListener('error', () => reject(new Error('Foliage texture failed')), { once: true })
    }
    check()
  })
}

export function usesProceduralFoliage(asset: string) {
  return /\/trees\/(oak|birch)\.glb$/.test(asset) || /\/foliage\/bush_detailed\.glb$/.test(asset)
}

export async function prepareTreeAssets() {
  if (leafMap && barkMaps) return
  if (ready) return ready
  ready = (async () => {
    leafMap = wire(loader.load('/assets/foliage/leaves_diff.png'), true)
    leafMap.wrapS = leafMap.wrapT = THREE.ClampToEdgeWrapping
    barkMaps = {
      color: wire(loader.load('/assets/pbr/bark/color.jpg'), true),
      normal: wire(loader.load('/assets/pbr/bark/normal.jpg'), false),
      roughness: wire(loader.load('/assets/pbr/bark/roughness.jpg'), false),
    }
    await Promise.all([wait(leafMap), wait(barkMaps.color), wait(barkMaps.normal), wait(barkMaps.roughness)])
  })().finally(() => { ready = undefined })
  return ready
}

function attachWind(material: THREE.MeshStandardMaterial, amount: number, tag: string) {
  material.onBeforeCompile = shader => {
    shader.uniforms.strataWindTime = strataWindTime
    shader.vertexShader = `uniform float strataWindTime;\n` + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
float strataTreeWind = ${amount.toFixed(3)};
float strataCanopy = smoothstep( 0.18, 4.8, transformed.y );
float strataSway = sin( strataWindTime * 1.12 + transformed.x * 0.48 + transformed.z * 0.37 );
transformed.x += strataSway * strataTreeWind * strataCanopy;
transformed.z += cos( strataWindTime * 0.86 + transformed.z * 0.52 + transformed.x * 0.21 ) * strataTreeWind * 0.78 * strataCanopy;
transformed.y += sin( strataWindTime * 1.4 + transformed.x * 0.7 ) * strataTreeWind * 0.18 * strataCanopy;`)
  }
  material.customProgramCacheKey = () => `strata-proc-wind-${tag}-${amount}`
}

function barkMaterial(birch: boolean) {
  if (!barkMaps) throw Error('Bark maps missing')
  const material = new THREE.MeshStandardMaterial({
    color: birch ? '#efe6d4' : '#ffffff',
    map: barkMaps.color,
    normalMap: barkMaps.normal,
    roughnessMap: barkMaps.roughness,
    metalness: 0,
    roughness: 1,
    envMapIntensity: .72,
  })
  material.normalScale = new THREE.Vector2(birch ? .55 : 1.05, birch ? .55 : 1.05)
  material.userData.owned = true
  material.userData.strataBark = true
  attachWind(material, birch ? .035 : .028, birch ? 'birch-bark' : 'oak-bark')
  return material
}

function leafMaterial() {
  if (!leafMap) throw Error('Leaf map missing')
  const material = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: leafMap,
    alphaTest: .38,
    transparent: false,
    side: THREE.DoubleSide,
    metalness: 0,
    roughness: .78,
    envMapIntensity: .7,
    shadowSide: THREE.DoubleSide,
  })
  material.userData.owned = true
  material.userData.strataLeaf = true
  attachWind(material, .11, 'leaf')
  return material
}

function rng(seed: number) {
  let state = seed >>> 0 || 1
  return () => {
    state = Math.imul(state ^ state >>> 15, 1 | state)
    state ^= state + Math.imul(state ^ state >>> 7, 61 | state)
    return ((state ^ state >>> 14) >>> 0) / 4294967296
  }
}

function placeBranch(geometry: THREE.BufferGeometry, start: THREE.Vector3, end: THREE.Vector3, radiusStart: number, radiusEnd: number) {
  const dir = end.clone().sub(start)
  const length = Math.max(dir.length(), .04)
  geometry.scale(1, length, 1)
  const mid = start.clone().add(end).multiplyScalar(.5)
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize())
  geometry.applyQuaternion(quat)
  geometry.translate(mid.x, mid.y, mid.z)
  const uv = geometry.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * Math.max(.6, radiusStart * 8), uv.getY(i) * length * 1.4)
  }
}

function addLeafCard(target: THREE.BufferGeometry[], origin: THREE.Vector3, size: number, yaw: number, pitch: number, roll: number, rect: [number, number, number, number]) {
  const geometry = new THREE.PlaneGeometry(size, size * (.78 + (rect[3] - rect[1]) * .35))
  const uv = geometry.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i), v = uv.getY(i)
    uv.setXY(i, rect[0] + (rect[2] - rect[0]) * u, rect[1] + (rect[3] - rect[1]) * v)
  }
  geometry.rotateY(yaw)
  geometry.rotateX(pitch)
  geometry.rotateZ(roll)
  geometry.translate(origin.x, origin.y, origin.z)
  target.push(geometry)
}

function addLeafCluster(target: THREE.BufferGeometry[], origin: THREE.Vector3, size: number, random: () => number) {
  const rect = leafRects[Math.floor(random() * leafRects.length)]!
  const yaw = random() * Math.PI * 2
  const pitch = (random() - .5) * .9
  const roll = (random() - .5) * .7
  addLeafCard(target, origin, size, yaw, pitch, roll, rect)
  addLeafCard(target, origin, size * .94, yaw + Math.PI * .5, pitch * .7, roll * .6, rect)
}

function grow(options: {
  seed: number
  birch: boolean
  bush: boolean
}) {
  const random = rng(options.seed)
  const bark: THREE.BufferGeometry[] = []
  const leaves: THREE.BufferGeometry[] = []
  const up = new THREE.Vector3(0, 1, 0)
  const tips: { point: THREE.Vector3, dir: THREE.Vector3, depth: number }[] = []

  const limbs: { start: THREE.Vector3, end: THREE.Vector3, depth: number }[] = []
  const sprout = (start: THREE.Vector3, dir: THREE.Vector3, length: number, radius: number, depth: number) => {
    const end = start.clone().addScaledVector(dir, length)
    const radial = options.bush ? 6 : depth === 0 ? 10 : 7
    const geometry = new THREE.CylinderGeometry(radius * .58, radius, 1, radial, 1, false)
    placeBranch(geometry, start, end, radius, radius * .58)
    bark.push(geometry)
    limbs.push({ start: start.clone(), end: end.clone(), depth })
    const maxDepth = options.bush ? 2 : 3
    if (depth >= maxDepth || length < .22) {
      tips.push({ point: end, dir: dir.clone(), depth })
      return
    }
    const branches = depth === 0 ? (options.bush ? 4 : options.birch ? 5 : 5) : 2 + (random() > .5 ? 1 : 0)
    for (let i = 0; i < branches; i++) {
      const yaw = (i / branches) * Math.PI * 2 + random() * .55
      const lift = depth === 0 ? (options.birch ? .55 : .38) + random() * .22 : .22 + random() * .34
      const next = dir.clone().multiplyScalar(depth === 0 ? .28 : .38).add(new THREE.Vector3(Math.cos(yaw), lift, Math.sin(yaw))).normalize()
      if (next.dot(up) < .1) next.y = .14
      next.normalize()
      sprout(end, next, length * (.58 + random() * .1), radius * (.48 + random() * .08), depth + 1)
    }
    if (depth > 0) tips.push({ point: end.clone().lerp(start, .28), dir: dir.clone(), depth })
  }

  if (options.bush) sprout(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0), .38, .055, 0)
  else if (options.birch) sprout(new THREE.Vector3(0, 0, 0), new THREE.Vector3((random() - .5) * .05, 1, (random() - .5) * .05).normalize(), 2.85, .085, 0)
  else sprout(new THREE.Vector3(0, 0, 0), new THREE.Vector3((random() - .5) * .04, 1, (random() - .5) * .04).normalize(), 2.35, .145, 0)

  const outer = limbs.filter(limb => limb.depth > 0)
  const clusters = options.bush ? 28 : options.birch ? 46 : 52
  for (let i = 0; i < clusters; i++) {
    const pool = outer.length ? outer : limbs
    const limb = pool[Math.floor(random() * pool.length)] ?? { start: new THREE.Vector3(), end: new THREE.Vector3(0, 2.4, 0), depth: 1 }
    const along = limb.depth === 0 ? .72 + random() * .26 : .28 + random() * .7
    const origin = limb.start.clone().lerp(limb.end, along)
    const spread = options.bush ? .22 : options.birch ? .34 : .42
    origin.add(new THREE.Vector3((random() - .5) * spread, (random() - .4) * spread * .55, (random() - .5) * spread))
    const size = (options.bush ? .26 : .34) + random() * (options.bush ? .12 : .16)
    addLeafCluster(leaves, origin, size, random)
  }
  for (const tip of tips) {
    const extra = options.bush ? 2 : 3
    for (let i = 0; i < extra; i++) {
      const origin = tip.point.clone().add(new THREE.Vector3((random() - .5) * .28, (random() - .35) * .22, (random() - .5) * .28))
      addLeafCluster(leaves, origin, (options.bush ? .24 : .32) + random() * .12, random)
    }
  }

  const barkMesh = new THREE.Mesh(mergeGeometries(bark, false) ?? bark[0]!, barkMaterial(options.birch && !options.bush))
  barkMesh.castShadow = true
  barkMesh.receiveShadow = true
  barkMesh.name = 'bark'
  const leafMesh = new THREE.Mesh(mergeGeometries(leaves, false) ?? leaves[0]!, leafMaterial())
  leafMesh.castShadow = false
  leafMesh.receiveShadow = false
  leafMesh.name = 'leaves'
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leafMap, alphaTest: .38 })
  leafMesh.customDepthMaterial = depth
  const root = new THREE.Group()
  root.add(barkMesh, leafMesh)
  return root
}

export function buildFoliageAsset(asset: string) {
  if (/bush_detailed/.test(asset)) return grow({ seed: 9041, birch: false, bush: true })
  if (/birch/.test(asset)) return grow({ seed: 2207, birch: true, bush: false })
  return grow({ seed: 771, birch: false, bush: false })
}

export function tintFoliageInstance(root: THREE.Object3D, seed: number) {
  const random = rng(seed)
  const hue = .24 + random() * .1
  const sat = .38 + random() * .22
  const lit = .46 + random() * .12
  const leaf = new THREE.Color().setHSL(hue, sat, lit)
  const bark = new THREE.Color().setHSL(.08 + random() * .04, .28 + random() * .12, .42 + random() * .1)
  root.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return
    const source = object.material
    if (!(source instanceof THREE.MeshStandardMaterial)) return
    const material = source.clone()
    material.userData.owned = true
    if (source.userData.strataLeaf) material.color.copy(leaf)
    else if (source.userData.strataBark) material.color.multiply(bark)
    object.material = material
  })
}
