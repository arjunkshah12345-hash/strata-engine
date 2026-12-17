import * as THREE from 'three'

export type EmitterProps = {
  color: string
  emitRate?: number
  emitLife?: number
  emitVelocity?: number[]
  emitSize?: number
}

const pool = 192
type Spray = {
  positions: Float32Array
  velocities: Float32Array
  alive: Uint8Array
  ages: Float32Array
  lives: Float32Array
  count: number
  carry: number
  cursor: number
  source: EmitterProps
}

let sprite: THREE.Texture | undefined

function particleSprite() {
  if (sprite) return sprite
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const context = canvas.getContext('2d')
  if (!context) return null
  const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32)
  gradient.addColorStop(0, 'rgba(255,255,255,1)')
  gradient.addColorStop(.45, 'rgba(255,255,255,.65)')
  gradient.addColorStop(1, 'rgba(255,255,255,0)')
  context.fillStyle = gradient
  context.fillRect(0, 0, 64, 64)
  sprite = new THREE.CanvasTexture(canvas)
  sprite.colorSpace = THREE.SRGBColorSpace
  return sprite
}

export function createEmitter(entry: EmitterProps) {
  const positions = new Float32Array(pool * 3)
  positions.fill(-10000)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.boundingBox = new THREE.Box3(new THREE.Vector3(-.5, 0, -.5), new THREE.Vector3(.5, 2.2, .5))
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .8, 0), 1.6)
  const material = new THREE.PointsMaterial({
    color: entry.color,
    size: entry.emitSize ?? .16,
    map: particleSprite() ?? null,
    transparent: true,
    opacity: .9,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
    alphaTest: .04,
  })
  const points = new THREE.Points(geometry, material)
  points.frustumCulled = false
  points.castShadow = false
  points.renderOrder = 2
  const spray: Spray = {
    positions,
    velocities: new Float32Array(pool * 3),
    alive: new Uint8Array(pool),
    ages: new Float32Array(pool),
    lives: new Float32Array(pool),
    count: pool,
    carry: 0,
    cursor: 0,
    source: entry,
  }
  points.userData.emitter = spray
  return points
}

function step(points: THREE.Points, spray: Spray, dt: number) {
  const entry = spray.source
  const rate = entry.emitRate ?? 24
  const life = entry.emitLife ?? 1.6
  const size = entry.emitSize ?? .16
  const velocity = entry.emitVelocity ?? [0, 3, 0]
  const material = points.material as THREE.PointsMaterial
  material.size = size
  material.color.set(entry.color)
  spray.carry = Math.min(spray.carry + Math.max(0, rate) * dt, 48)
  let born = Math.floor(spray.carry)
  spray.carry -= born
  born = Math.min(born, 24)
  while (born-- > 0) {
    const index = spray.cursor
    spray.cursor = (spray.cursor + 1) % spray.count
    spray.alive[index] = 1
    spray.ages[index] = 0
    spray.lives[index] = Math.max(.05, life) * (.75 + Math.random() * .5)
    const offset = index * 3
    spray.positions[offset] = (Math.random() - .5) * .06
    spray.positions[offset + 1] = .42
    spray.positions[offset + 2] = (Math.random() - .5) * .06
    spray.velocities[offset] = (velocity[0] ?? 0) + (Math.random() - .5) * .45
    spray.velocities[offset + 1] = (velocity[1] ?? 3) + (Math.random() - .5) * .45
    spray.velocities[offset + 2] = (velocity[2] ?? 0) + (Math.random() - .5) * .45
  }
  for (let index = 0; index < spray.count; index++) {
    const offset = index * 3
    if (!spray.alive[index]) {
      spray.positions[offset + 1] = -10000
      continue
    }
    spray.ages[index] += dt
    if (spray.ages[index] >= spray.lives[index]) {
      spray.alive[index] = 0
      spray.positions[offset + 1] = -10000
      continue
    }
    spray.velocities[offset + 1] -= 2.4 * dt
    spray.positions[offset] += spray.velocities[offset] * dt
    spray.positions[offset + 1] += spray.velocities[offset + 1] * dt
    spray.positions[offset + 2] += spray.velocities[offset + 2] * dt
  }
  const attribute = points.geometry.getAttribute('position') as THREE.BufferAttribute
  attribute.needsUpdate = true
}

export function tickEmitters(root: THREE.Object3D, dt: number, quality = 2) {
  if (dt <= 0 || quality === 0) return
  const rateScale = quality === 0 ? .55 : quality === 1 ? .78 : 1
  if (rateScale < 1) dt *= rateScale
  root.traverse(object => {
    const spray = object.userData.emitter as Spray | undefined
    if (spray && object instanceof THREE.Points) step(object, spray, dt)
  })
}
