import RAPIER from '@dimforge/rapier3d-compat'

type BodyDesc = {
  kind: string
  scale: [number, number, number]
  position: [number, number, number]
  rotation: [number, number, number, number]
  mode: 'static' | 'dynamic' | 'kinematic'
  mass: number
  friction: number
  bounce: number
  pad: boolean
}

type InitMessage = {
  type: 'init'
  terrain: { vertices: Float32Array; indices: Uint32Array }
  bodies: BodyDesc[]
}

type KinUpdate = { index: number; position: [number, number, number]; rotation: [number, number, number, number] }
type StepMessage = { type: 'step'; kinematic: KinUpdate[] }

let world: RAPIER.World
const bodies: RAPIER.RigidBody[] = []
const dynamicSlots: number[] = []
let pads = new Set<number>()

function shapeFor(desc: BodyDesc) {
  const [sx, sy, sz] = desc.scale
  const hx = Math.max(.01, sx * .55)
  const hy = Math.max(.01, sy * .55)
  const hz = Math.max(.01, sz * .55)
  if (desc.kind === 'Sphere') return RAPIER.ColliderDesc.ball(hx)
  if (desc.kind === 'Pad') return RAPIER.ColliderDesc.cylinder(Math.max(.01, .095 * sy), Math.max(hx, hz))
  if (desc.kind === 'Tower' || desc.kind === 'Pine' || desc.kind === 'Column')
    return RAPIER.ColliderDesc.cylinder(hy, Math.max(hx, hz) * (desc.kind === 'Pine' ? .28 : 1))
  return RAPIER.ColliderDesc.cuboid(hx, hy, hz)
}

function build(msg: InitMessage) {
  world = new RAPIER.World({ x: 0, y: -16, z: 0 })
  world.timestep = 1 / 60
  const terrain = msg.terrain
  world.createCollider(RAPIER.ColliderDesc.trimesh(terrain.vertices, terrain.indices))
  bodies.length = 0
  dynamicSlots.length = 0
  for (const desc of msg.bodies) {
    const shape = shapeFor(desc)
    const descriptor =
      desc.mode === 'dynamic'
        ? RAPIER.RigidBodyDesc.dynamic().setCcdEnabled(true)
        : desc.mode === 'kinematic'
          ? RAPIER.RigidBodyDesc.kinematicPositionBased()
          : RAPIER.RigidBodyDesc.fixed()
    const [px, py, pz] = desc.position
    const [qx, qy, qz, qw] = desc.rotation
    const body = world.createRigidBody(descriptor.setTranslation(px, py, pz).setRotation({ x: qx, y: qy, z: qz, w: qw }))
    const collider = world.createCollider(
      shape.setMass(desc.mass).setFriction(desc.friction).setRestitution(desc.bounce),
      body,
    )
    if (desc.pad) pads.add(collider.handle)
    bodies.push(body)
    if (desc.mode === 'dynamic') dynamicSlots.push(bodies.length - 1)
  }
  world.updateSceneQueries()
}

self.onmessage = async (event: MessageEvent<InitMessage | StepMessage>) => {
  const msg = event.data
  if (msg.type === 'init') {
    await RAPIER.init()
    build(msg)
    self.postMessage({ type: 'ready' })
    return
  }
  if (msg.type === 'step') {
    for (const kin of msg.kinematic) {
      const body = bodies[kin.index]
      if (!body?.isKinematic()) continue
      body.setNextKinematicTranslation({ x: kin.position[0], y: kin.position[1], z: kin.position[2] })
      body.setNextKinematicRotation({ x: kin.rotation[0], y: kin.rotation[1], z: kin.rotation[2], w: kin.rotation[3] })
    }
    world.step()
    const out = new Float32Array(dynamicSlots.length * 7)
    dynamicSlots.forEach((slot, index) => {
      const body = bodies[slot]!
      const t = body.translation()
      const r = body.rotation()
      const base = index * 7
      out[base] = t.x
      out[base + 1] = t.y
      out[base + 2] = t.z
      out[base + 3] = r.x
      out[base + 4] = r.y
      out[base + 5] = r.z
      out[base + 6] = r.w
    })
    self.postMessage({ type: 'poses', buffer: out }, { transfer: [out.buffer] })
  }
}