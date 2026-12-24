import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { foliageBacklightGlsl, foliageDesaturateGlsl, foliageKeepNormalsGlsl, leafAtlasAspect, leafClusterRect, leafSpriteCount, leafSpriteRect, oliveLeafAtlas } from './foliage-maps'
import { strataSunColorUniform, strataSunDirectionUniform, strataWindTime } from './sun-sync'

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
      const image = texture.image as HTMLImageElement | HTMLCanvasElement | undefined
      if (!image) { setTimeout(check, 16); return }
      if (typeof HTMLCanvasElement !== 'undefined' && image instanceof HTMLCanvasElement) { resolve(); return }
      const picture = image as HTMLImageElement
      if (picture.complete && picture.naturalWidth) { resolve(); return }
      picture.addEventListener('load', () => resolve(), { once: true })
      picture.addEventListener('error', () => reject(new Error('Foliage texture failed')), { once: true })
    }
    check()
  })
}

export function usesProceduralFoliage(asset: string) {
  return /\/trees\/(oak|birch)\.glb$/.test(asset) || /\/foliage\/(bush_detailed|flowers)\.glb$/.test(asset)
}

export async function prepareTreeAssets() {
  if (leafMap && barkMaps) return
  if (ready) return ready
  ready = (async () => {
    const source = wire(loader.load('/assets/foliage/leaves_diff.png'), true)
    source.wrapS = source.wrapT = THREE.ClampToEdgeWrapping
    barkMaps = {
      color: wire(loader.load('/assets/pbr/bark/color.jpg'), true),
      normal: wire(loader.load('/assets/pbr/bark/normal.jpg'), false),
      roughness: wire(loader.load('/assets/pbr/bark/roughness.jpg'), false),
    }
    await Promise.all([wait(source), wait(barkMaps.color), wait(barkMaps.normal), wait(barkMaps.roughness)])
    leafMap = oliveLeafAtlas(source.image as HTMLImageElement)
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

function attachFoliageShading(material: THREE.MeshStandardMaterial, amount: number, tag: string, wind: number) {
  material.onBeforeCompile = shader => {
    shader.uniforms.strataWindTime = strataWindTime
    shader.uniforms.strataSunDirection = strataSunDirectionUniform
    shader.uniforms.strataSunColor = strataSunColorUniform
    shader.vertexShader = `uniform float strataWindTime;\n` + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
float strataTreeWind = ${wind.toFixed(3)};
float strataCanopy = smoothstep( 0.18, 4.8, transformed.y );
float strataSway = sin( strataWindTime * 1.12 + transformed.x * 0.48 + transformed.z * 0.37 );
transformed.x += strataSway * strataTreeWind * strataCanopy;
transformed.z += cos( strataWindTime * 0.86 + transformed.z * 0.52 + transformed.x * 0.21 ) * strataTreeWind * 0.78 * strataCanopy;
transformed.y += sin( strataWindTime * 1.4 + transformed.x * 0.7 ) * strataTreeWind * 0.18 * strataCanopy;`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <color_fragment>', foliageDesaturateGlsl)
      .replace('#include <normal_fragment_begin>', foliageKeepNormalsGlsl)
      .replace('#include <lights_fragment_end>', foliageBacklightGlsl(amount))
  }
  material.customProgramCacheKey = () => `strata-proc-foliage-${tag}-${amount}-${wind}`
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
    alphaTest: .46,
    alphaToCoverage: true,
    transparent: false,
    side: THREE.DoubleSide,
    metalness: 0,
    roughness: .86,
    envMapIntensity: .55,
    shadowSide: THREE.DoubleSide,
  })
  material.userData.owned = true
  material.userData.strataLeaf = true
  attachFoliageShading(material, .48, 'leaf', .11)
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
  const uSpan = Math.max(rect[2] - rect[0], .02)
  const vSpan = Math.max(rect[3] - rect[1], .02)
  const geometry = new THREE.PlaneGeometry(size, size * (vSpan / uSpan) / Math.max(leafAtlasAspect(), .2), 1, 1)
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
  const sprite = random() > .28
  const rect = sprite ? leafSpriteRect(Math.floor(random() * leafSpriteCount())) : leafClusterRect(Math.floor(random() * 6))
  const yaw = random() * Math.PI * 2
  const pitch = (random() - .5) * 1.05
  const roll = (random() - .5) * .8
  const card = sprite ? size * .72 : size
  addLeafCard(target, origin, card, yaw, pitch, roll, rect)
  addLeafCard(target, origin, card * .92, yaw + Math.PI * .5, pitch * .65, roll * .55, rect)
  if (!sprite) addLeafCard(target, origin, card * .84, yaw + Math.PI * .25, pitch + .55, roll * .4, rect)
}

function bendLeafNormals(leaves: THREE.BufferGeometry[], center: THREE.Vector3) {
  const point = new THREE.Vector3()
  const outward = new THREE.Vector3()
  const mixed = new THREE.Vector3()
  for (const geometry of leaves) {
    const position = geometry.getAttribute('position')
    const normal = geometry.getAttribute('normal')
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i)
      outward.copy(point).sub(center)
      if (outward.lengthSq() < 1e-6) outward.set(0, 1, 0)
      else outward.normalize()
      mixed.set(normal.getX(i), normal.getY(i), normal.getZ(i)).multiplyScalar(.16).addScaledVector(outward, .84).normalize()
      normal.setXYZ(i, mixed.x, mixed.y, mixed.z)
    }
    normal.needsUpdate = true
  }
}

function grow(options: {
  seed: number
  birch: boolean
  bush: boolean
  flowers: boolean
}) {
  const random = rng(options.seed)
  const bark: THREE.BufferGeometry[] = []
  const leaves: THREE.BufferGeometry[] = []
  const up = new THREE.Vector3(0, 1, 0)
  const tips: { point: THREE.Vector3, dir: THREE.Vector3, depth: number }[] = []

  const limbs: { start: THREE.Vector3, end: THREE.Vector3, depth: number }[] = []
  const sprout = (start: THREE.Vector3, dir: THREE.Vector3, length: number, radius: number, depth: number) => {
    const end = start.clone().addScaledVector(dir, length)
    const radial = options.bush || options.flowers ? 6 : depth === 0 ? 10 : 7
    const geometry = new THREE.CylinderGeometry(radius * .58, radius, 1, radial, 1, false)
    placeBranch(geometry, start, end, radius, radius * .58)
    bark.push(geometry)
    limbs.push({ start: start.clone(), end: end.clone(), depth })
    const maxDepth = options.flowers ? 1 : options.bush ? 2 : 3
    if (depth >= maxDepth || length < .18) {
      tips.push({ point: end, dir: dir.clone(), depth })
      return
    }
    const branches = depth === 0 ? (options.flowers ? 3 : options.bush ? 4 : 5) : 2 + (random() > .5 ? 1 : 0)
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

  if (options.flowers) sprout(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0), .22, .028, 0)
  else if (options.bush) sprout(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0), .38, .055, 0)
  else if (options.birch) sprout(new THREE.Vector3(0, 0, 0), new THREE.Vector3((random() - .5) * .05, 1, (random() - .5) * .05).normalize(), 2.85, .085, 0)
  else sprout(new THREE.Vector3(0, 0, 0), new THREE.Vector3((random() - .5) * .04, 1, (random() - .5) * .04).normalize(), 2.35, .145, 0)

  const outer = limbs.filter(limb => limb.depth > 0)
  const clusters = options.flowers ? 10 : options.bush ? 42 : options.birch ? 78 : 92
  for (let i = 0; i < clusters; i++) {
    const pool = outer.length ? outer : limbs
    const limb = pool[Math.floor(random() * pool.length)] ?? { start: new THREE.Vector3(), end: new THREE.Vector3(0, 2.4, 0), depth: 1 }
    const along = limb.depth === 0 ? .72 + random() * .26 : .22 + random() * .76
    const origin = limb.start.clone().lerp(limb.end, along)
    const spread = options.flowers ? .12 : options.bush ? .26 : options.birch ? .38 : .48
    origin.add(new THREE.Vector3((random() - .5) * spread, (random() - .4) * spread * .55, (random() - .5) * spread))
    const size = (options.flowers ? .2 : options.bush ? .3 : .38) + random() * (options.flowers ? .08 : .14)
    addLeafCluster(leaves, origin, size, random)
  }
  for (const tip of tips) {
    const extra = options.flowers ? 2 : options.bush ? 3 : 4
    for (let i = 0; i < extra; i++) {
      const origin = tip.point.clone().add(new THREE.Vector3((random() - .5) * .28, (random() - .35) * .22, (random() - .5) * .28))
      addLeafCluster(leaves, origin, (options.flowers ? .18 : options.bush ? .28 : .34) + random() * .12, random)
    }
  }

  const canopy = new THREE.Box3()
  for (const geometry of leaves) {
    geometry.computeBoundingBox()
    if (geometry.boundingBox) canopy.union(geometry.boundingBox)
  }
  const center = canopy.getCenter(new THREE.Vector3())
  bendLeafNormals(leaves, center)

  const barkMesh = new THREE.Mesh(mergeGeometries(bark, false) ?? bark[0]!, barkMaterial(options.birch && !options.bush && !options.flowers))
  barkMesh.castShadow = true
  barkMesh.receiveShadow = true
  barkMesh.name = 'bark'
  const leafMesh = new THREE.Mesh(mergeGeometries(leaves, false) ?? leaves[0]!, leafMaterial())
  leafMesh.castShadow = false
  leafMesh.receiveShadow = false
  leafMesh.name = 'leaves'
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leafMap, alphaTest: .46 })
  leafMesh.customDepthMaterial = depth
  const root = new THREE.Group()
  root.add(barkMesh, leafMesh)
  return root
}

export function buildFoliageAsset(asset: string) {
  if (/flowers/.test(asset)) return grow({ seed: 441, birch: false, bush: false, flowers: true })
  if (/bush_detailed/.test(asset)) return grow({ seed: 9041, birch: false, bush: true, flowers: false })
  if (/birch/.test(asset)) return grow({ seed: 2207, birch: true, bush: false, flowers: false })
  return grow({ seed: 771, birch: false, bush: false, flowers: false })
}

export function tintFoliageInstance(root: THREE.Object3D, seed: number) {
  const random = rng(seed)
  const leaf = new THREE.Color().setRGB(
    .86 + random() * .16,
    .88 + random() * .12,
    .74 + random() * .16,
  )
  leaf.offsetHSL((random() - .5) * .06, (random() - .5) * .08, (random() - .5) * .1)
  const bark = new THREE.Color().setHSL(.08 + random() * .04, .22 + random() * .1, .46 + random() * .1)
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
