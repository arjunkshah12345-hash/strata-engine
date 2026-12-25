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

function attachFoliageShading(material: THREE.MeshStandardMaterial, amount: number, tag: string, wind: number, canopyCenter: THREE.Vector3) {
  const centerUniform = { value: canopyCenter.clone() }
  material.onBeforeCompile = shader => {
    shader.uniforms.strataWindTime = strataWindTime
    shader.uniforms.strataSunDirection = strataSunDirectionUniform
    shader.uniforms.strataSunColor = strataSunColorUniform
    shader.uniforms.strataCanopyCenter = centerUniform
    shader.vertexShader = `uniform float strataWindTime;
varying vec3 vStrataLeafWorld;
` + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
float strataTreeWind = ${wind.toFixed(3)};
float strataCanopy = smoothstep( 0.18, 4.8, transformed.y );
float strataSway = sin( strataWindTime * 1.12 + transformed.x * 0.48 + transformed.z * 0.37 );
transformed.x += strataSway * strataTreeWind * strataCanopy;
transformed.z += cos( strataWindTime * 0.86 + transformed.z * 0.52 + transformed.x * 0.21 ) * strataTreeWind * 0.78 * strataCanopy;
transformed.y += sin( strataWindTime * 1.4 + transformed.x * 0.7 ) * strataTreeWind * 0.18 * strataCanopy;`)
      .replace('#include <project_vertex>', `#ifdef USE_INSTANCING
	vStrataLeafWorld = ( modelMatrix * instanceMatrix * vec4( transformed, 1.0 ) ).xyz;
#else
	vStrataLeafWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
#endif
#include <project_vertex>`)
    shader.fragmentShader = `uniform vec3 strataCanopyCenter;
varying vec3 vStrataLeafWorld;
` + shader.fragmentShader
      .replace('#include <color_fragment>', foliageDesaturateGlsl + `
float strataHoriz = length( vStrataLeafWorld.xz - strataCanopyCenter.xz );
float strataVert = strataCanopyCenter.y - vStrataLeafWorld.y;
float strataInterior = clamp( smoothstep( 0.04, 1.25, strataHoriz ) * 0.55 + smoothstep( -0.12, 0.88, strataVert ) * 0.5, 0.0, 0.78 );
diffuseColor.rgb *= mix( 0.36, 1.0, 1.0 - strataInterior );`)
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

function leafMaterial(canopyCenter: THREE.Vector3) {
  if (!leafMap) throw Error('Leaf map missing')
  const material = new THREE.MeshStandardMaterial({
    color: '#d7e2c4',
    map: leafMap,
    alphaTest: .34,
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
  attachFoliageShading(material, .48, 'leaf', .11, canopyCenter)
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

function branchControlPoints(start: THREE.Vector3, dir: THREE.Vector3, length: number, random: () => number, bend: number) {
  const forward = dir.clone().normalize()
  const side = new THREE.Vector3(random() - .5, 0, random() - .5).cross(forward)
  if (side.lengthSq() < 1e-4) side.set(1, 0, 0)
  side.normalize()
  const upBlend = new THREE.Vector3(0, 1, 0)
  const points: THREE.Vector3[] = [start.clone()]
  const segments = 5
  for (let i = 1; i < segments; i++) {
    const t = i / segments
    const point = start.clone().addScaledVector(forward, length * t)
    const curve = Math.sin(t * Math.PI)
    point.addScaledVector(side, bend * curve * (.55 + random() * .45))
    point.addScaledVector(upBlend, bend * .22 * curve * (random() - .35))
    point.x += (random() - .5) * bend * .08
    point.z += (random() - .5) * bend * .08
    points.push(point)
  }
  points.push(start.clone().addScaledVector(forward, length))
  return points
}

function taperTubeGeometry(curve: THREE.CatmullRomCurve3, tubular: number, radiusStart: number, radiusEnd: number, radial: number) {
  const geometry = new THREE.TubeGeometry(curve, tubular, radiusStart, radial, false)
  const center = new THREE.Vector3()
  const tangent = new THREE.Vector3()
  const position = geometry.getAttribute('position')
  const count = tubular + 1
  const ring = radial + 1
  for (let row = 0; row <= tubular; row++) {
    const t = row / tubular
    const radius = THREE.MathUtils.lerp(radiusStart, radiusEnd, t)
    curve.getPointAt(t, center)
    curve.getTangentAt(t, tangent).normalize()
    for (let col = 0; col <= radial; col++) {
      const index = row * ring + col
      const vertex = new THREE.Vector3(position.getX(index), position.getY(index), position.getZ(index))
      vertex.sub(center)
      const len = vertex.length()
      if (len > 1e-5) vertex.multiplyScalar(radius / Math.max(radiusStart, 1e-4))
      vertex.add(center)
      position.setXYZ(index, vertex.x, vertex.y, vertex.z)
    }
  }
  position.needsUpdate = true
  geometry.computeVertexNormals()
  return geometry
}

function addCurvedBranch(target: THREE.BufferGeometry[], start: THREE.Vector3, dir: THREE.Vector3, length: number, radiusStart: number, radiusEnd: number, radial: number, random: () => number, bend: number) {
  const points = branchControlPoints(start, dir, length, random, bend)
  const curve = new THREE.CatmullRomCurve3(points)
  target.push(taperTubeGeometry(curve, 18, radiusStart, radiusEnd, radial))
  return { end: points[points.length - 1]!, curve }
}

function scatterLeavesOnBranch(curve: THREE.CatmullRomCurve3, leaves: THREE.BufferGeometry[], random: () => number, count: number, size: number, t0 = .32) {
  const point = new THREE.Vector3()
  for (let i = 0; i < count; i++) {
    const t = Math.min(.97, t0 + (1 - t0) * ((i + random() * .45) / Math.max(count, 1)))
    curve.getPointAt(t, point)
    point.add(new THREE.Vector3((random() - .5) * .2, random() * .14, (random() - .5) * .2))
    addLeafCluster(leaves, point, size * (.82 + random() * .24), random)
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
  const rect = leafSpriteRect(Math.floor(random() * leafSpriteCount()))
  const yaw = random() * Math.PI * 2
  const pitch = (random() - .5) * 1.05
  const roll = (random() - .5) * .8
  const card = size * .72
  const cards = 4
  for (let i = 0; i < cards; i++) {
    const leafRect = leafSpriteRect(Math.floor(random() * leafSpriteCount()))
    const spread = new THREE.Vector3((random() - .5) * size * .55, (random() - .5) * size * .35, (random() - .5) * size * .55)
    addLeafCard(
      target,
      origin.clone().add(spread),
      card * (.78 + random() * .22),
      yaw + i * (Math.PI * 2 / cards) + random() * .4,
      pitch + (random() - .5) * .65,
      roll + (random() - .5) * .75,
      leafRect,
    )
  }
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

  const sprout = (start: THREE.Vector3, dir: THREE.Vector3, length: number, radius: number, depth: number) => {
    const radial = options.bush || options.flowers ? 6 : depth === 0 ? 12 : 8
    const bend = options.flowers ? .04 : options.bush ? .08 : options.birch ? length * (.14 + random() * .06) : length * (.12 + random() * .05)
    const branch = addCurvedBranch(bark, start, dir, length, radius, radius * .52, radial, random, bend)
    const leafBand = options.flowers ? 2 : options.bush ? 3 : 4
    if (depth > 0 || options.bush || options.flowers) {
      scatterLeavesOnBranch(branch.curve, leaves, random, leafBand, (options.flowers ? .11 : options.bush ? .14 : .15) + length * .018, depth === 0 ? .22 : .38)
    }
    const end = branch.end
    const maxDepth = options.flowers ? 1 : options.bush ? 2 : 2
    if (depth >= maxDepth || length < .2) {
      tips.push({ point: end, dir: dir.clone(), depth })
      return end
    }
    const branches = depth === 0
      ? (options.flowers ? 3 : options.bush ? 3 : options.birch ? 3 : 3)
      : 1 + (random() > .45 ? 1 : 0)
    const golden = 2.399963
    const baseYaw = random() * Math.PI * 2
    for (let i = 0; i < branches; i++) {
      const yaw = baseYaw + i * golden + (random() - .5) * .35
      const lift = depth === 0
        ? (options.birch ? .48 : .32) + random() * .18
        : .18 + random() * .22
      const next = dir.clone().multiplyScalar(.22).add(new THREE.Vector3(Math.cos(yaw) * .9, lift, Math.sin(yaw) * .9)).normalize()
      if (next.dot(up) < .12) { next.y += .12; next.normalize() }
      const childLen = length * (.52 + random() * .12)
      const childRad = radius * (.44 + random() * .06)
      sprout(end, next, childLen, childRad, depth + 1)
    }
    return end
  }

  const limb = (start: THREE.Vector3, dir: THREE.Vector3, length: number, radius: number) => {
    const radial = options.bush || options.flowers ? 6 : 8
    const bend = options.bush ? .09 : options.birch ? length * (.16 + random() * .05) : length * (.14 + random() * .06)
    const branch = addCurvedBranch(bark, start, dir, length, radius, radius * .48, radial, random, bend)
    const along = options.birch ? 7 : 8
    scatterLeavesOnBranch(branch.curve, leaves, random, along, (options.birch ? .16 : .18) + length * .022, .24)
    tips.push({ point: branch.end, dir: dir.clone(), depth: 2 })
    return branch.end
  }

  if (options.flowers) {
    sprout(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0), .22, .028, 0)
  }
  else if (options.bush) {
    sprout(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0), .38, .055, 0)
  }
  else if (options.birch) {
    const lean = new THREE.Vector3((random() - .5) * .06, 1, (random() - .5) * .06).normalize()
    const trunkH = 2.55
    const trunkBranch = addCurvedBranch(bark, new THREE.Vector3(0, 0, 0), lean, trunkH, .11, .075, 12, random, .14)
    const trunkEnd = trunkBranch.end
    const crown = trunkEnd.clone().addScaledVector(lean, -.12)
    const limbs = 3
    for (let i = 0; i < limbs; i++) {
      const yaw = i * Math.PI * 2 / limbs + random() * .4
      const dir = new THREE.Vector3(Math.cos(yaw) * .75, .42 + random() * .2, Math.sin(yaw) * .75).normalize()
      const joint = crown.clone().lerp(trunkEnd, .08)
      limb(joint, dir, 1.05 + random() * .35, .042 + random() * .008)
    }
    for (let i = 0; i < 12; i++) {
      const origin = crown.clone().add(new THREE.Vector3((random() - .5) * .95, .12 + random() * .78, (random() - .5) * .95))
      addLeafCluster(leaves, origin, .15 + random() * .09, random)
    }
  }
  else {
    const lean = new THREE.Vector3((random() - .5) * .05, 1, (random() - .5) * .05).normalize()
    const trunkH = 1.95
    const trunkBranch = addCurvedBranch(bark, new THREE.Vector3(0, 0, 0), lean, trunkH, .178, .12, 14, random, .11)
    const trunkEnd = trunkBranch.end
    const crown = trunkEnd.clone()
    const limbs = 4
    for (let i = 0; i < limbs; i++) {
      const yaw = i * Math.PI * 2 / limbs + random() * .5
      const dir = new THREE.Vector3(Math.cos(yaw) * .82, .28 + random() * .18, Math.sin(yaw) * .82).normalize()
      limb(crown, dir, .85 + random() * .25, .058 + random() * .01)
    }
    for (let i = 0; i < 14; i++) {
      const origin = crown.clone().add(new THREE.Vector3((random() - .5) * 1.05, .15 + random() * .65, (random() - .5) * 1.05))
      addLeafCluster(leaves, origin, .17 + random() * .1, random)
    }
  }

  for (const tip of tips) {
    const extra = options.flowers ? 4 : options.bush ? 7 : options.birch ? 10 : 11
    for (let i = 0; i < extra; i++) {
      const lift = options.birch ? .14 : .1
      const spread = options.birch ? .38 : .42
      const origin = tip.point.clone().add(new THREE.Vector3(
        (random() - .5) * spread,
        lift + random() * .2,
        (random() - .5) * spread,
      ))
      addLeafCluster(leaves, origin, (options.flowers ? .12 : options.bush ? .17 : .2) + random() * .08, random)
    }
  }
  if (options.bush || options.flowers) {
    const fill = options.flowers ? 18 : 42
    for (let i = 0; i < fill; i++) {
      const origin = new THREE.Vector3((random() - .5) * .42, .22 + random() * .34, (random() - .5) * .42)
      addLeafCluster(leaves, origin, .14 + random() * .06, random)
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
  const leafMesh = new THREE.Mesh(mergeGeometries(leaves, false) ?? leaves[0]!, leafMaterial(center))
  leafMesh.castShadow = false
  leafMesh.receiveShadow = false
  leafMesh.name = 'leaves'
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leafMap, alphaTest: .34 })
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

export function foliageTintColors(seed: number) {
  const random = rng(seed >>> 0 || 1)
  const leaf = new THREE.Color().setRGB(
    .86 + random() * .16,
    .88 + random() * .12,
    .74 + random() * .16,
  )
  leaf.offsetHSL((random() - .5) * .06, (random() - .5) * .08, (random() - .5) * .1)
  const bark = new THREE.Color().setHSL(.08 + random() * .04, .22 + random() * .1, .46 + random() * .1)
  return { leaf, bark }
}

/** Per-instance tints are applied via instancing; singletons get material colors here. */
export function tintFoliageInstance(root: THREE.Object3D, seed: number, sharedMaterials = false) {
  const { leaf, bark } = foliageTintColors(seed)
  root.userData.strataFoliageSeed = seed
  if (sharedMaterials) return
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
