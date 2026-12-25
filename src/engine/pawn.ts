import * as THREE from 'three'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { PAWN_ASSET } from './builtin-assets'
import { getPreparedModel } from './models'

export type PawnLocomotion = 'idle' | 'walk' | 'run' | 'jump'

export type PawnRig = THREE.Group & {
  userData: {
    pawnMixer: THREE.AnimationMixer
    pawnActions: Record<PawnLocomotion, THREE.AnimationAction>
    pawnState: PawnLocomotion
    pawnBones?: PawnBoneRefs
    pawnBoneBase?: { hipsY: number, neck: THREE.Euler, head: THREE.Euler }
    pawnLook?: { yaw: number, pitch: number }
    pawnLookApplied?: { yaw: number, pitch: number, headYaw: number }
    pawnTilt?: { pitch: number, roll: number }
    pawnTiltApplied?: { pitch: number, roll: number }
    pawnGround?: { lift: number }
    pawnGroundApplied?: number
    footLift: number
  }
}

type PawnBoneRefs = {
  hips?: THREE.Bone
  neck?: THREE.Bone
  head?: THREE.Bone
  footL?: THREE.Bone
  footR?: THREE.Bone
}

const clipMatchers = {
  idle: /idle/i,
  walk: /walk/i,
  run: /run/i,
  jump: /jump/i,
}

/** Relaxed idle frame on the pier hero (`Idle_Neutral`, weight shifted, gaze toward the lake). */
export const PAWN_MARKETING_IDLE_TIME = 0.83

const legacyMeshName = /collider|collision|hitbox|proxy|physics|capsule/i

const tmpForward = new THREE.Vector3()
const tmpWorld = new THREE.Vector3()
const tmpFootL = new THREE.Vector3()
const tmpFootR = new THREE.Vector3()

function stripLegacyPawnMeshes(root: THREE.Object3D) {
  root.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return
    if (legacyMeshName.test(object.name)) object.visible = false
    const type = object.geometry?.type
    if (type === 'CapsuleGeometry' || (type === 'CylinderGeometry' && object.position.y < 1.4)) object.visible = false
  })
}

let contactShadowTexture: THREE.Texture | undefined

function contactShadowMap() {
  if (contactShadowTexture) return contactShadowTexture
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')!
  const gradient = ctx.createRadialGradient(64, 64, 6, 64, 64, 62)
  gradient.addColorStop(0, 'rgba(255,255,255,.88)')
  gradient.addColorStop(.28, 'rgba(255,255,255,.52)')
  gradient.addColorStop(.62, 'rgba(255,255,255,.16)')
  gradient.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 128, 128)
  contactShadowTexture = new THREE.CanvasTexture(canvas)
  contactShadowTexture.colorSpace = THREE.NoColorSpace
  contactShadowTexture.needsUpdate = true
  return contactShadowTexture
}

function addContactShadow(root: THREE.Object3D) {
  const inv = 1 / Math.max(root.scale.x, 1e-4)
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(.62, 48),
    new THREE.MeshBasicMaterial({
      color: 0x140c08,
      alphaMap: contactShadowMap(),
      transparent: true,
      depthWrite: false,
      opacity: .7,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    }),
  )
  shadow.name = 'pawnContactShadow'
  shadow.rotation.x = -Math.PI / 2
  shadow.scale.set(1.18 * inv, inv, 1.02 * inv)
  shadow.position.y = .038 * inv
  shadow.renderOrder = 3
  shadow.frustumCulled = false
  shadow.castShadow = false
  shadow.receiveShadow = false
  root.add(shadow)
}

function bindPawnBones(root: THREE.Object3D) {
  const refs: PawnBoneRefs = {}
  root.traverse(node => {
    if (!(node instanceof THREE.Bone)) return
    if (node.name === 'Hips') refs.hips = node
    else if (node.name === 'Neck') refs.neck = node
    else if (node.name === 'Head') refs.head = node
    else if (node.name === 'FootL' || node.name === 'Foot.L') refs.footL = node
    else if (node.name === 'FootR' || node.name === 'Foot.R') refs.footR = node
  })
  return refs
}

function pickClip(clips: Map<string, THREE.AnimationClip>, key: keyof typeof clipMatchers) {
  if (key === 'idle') {
    for (const [name, clip] of clips) {
      if (/Idle_Neutral$/i.test(name) || name.endsWith('|Idle_Neutral')) return clip
    }
    for (const [name, clip] of clips) {
      if ((name.endsWith('|Idle') || name === 'Idle') && !/neutral|gun|sword|shoot/i.test(name)) return clip
    }
  }
  const token = key.charAt(0).toUpperCase() + key.slice(1)
  const exact = new RegExp(`(^|\\|)${token}$`, 'i')
  let loose: THREE.AnimationClip | undefined
  for (const [name, clip] of clips) {
    if (!clipMatchers[key].test(name)) continue
    if (/gun|sword|shoot/i.test(name)) continue
    if (exact.test(name) || name === token) return clip
    loose ??= clip
  }
  return loose ?? clips.values().next().value
}

function crossfadeDuration(from: PawnLocomotion, to: PawnLocomotion) {
  if (to === 'jump' || from === 'jump') return from === 'jump' ? .22 : .11
  if (from === 'idle' && to === 'run') return .24
  if (from === 'run' && to === 'idle') return .26
  if (from === 'walk' && to === 'run') return .15
  if (from === 'run' && to === 'walk') return .17
  if (from === 'idle' || to === 'idle') return .24
  return .2
}

export function makeCharacter(_color: string) {
  const template = getPreparedModel(PAWN_ASSET)
  if (!template) throw Error('Pawn model not prepared')
  const root = clone(template.scene) as PawnRig
  root.name = 'pawn'
  root.scale.setScalar(1)
  root.updateMatrixWorld(true)
  const raw = new THREE.Box3().setFromObject(root)
  const height = Math.max(raw.max.y - raw.min.y, 1e-3)
  root.scale.setScalar(1.72 / height)
  const mixer = new THREE.AnimationMixer(root)
  const idleClip = pickClip(template.clips, 'idle')
  const walkClip = pickClip(template.clips, 'walk')
  const runClip = pickClip(template.clips, 'run')
  const jumpClip = pickClip(template.clips, 'jump')
  if (!idleClip || !walkClip || !runClip) throw Error('Pawn model is missing locomotion clips')
  const idle = mixer.clipAction(idleClip)
  const walk = mixer.clipAction(walkClip)
  const run = mixer.clipAction(runClip)
  const jump = mixer.clipAction(jumpClip ?? idleClip)
  for (const action of [idle, walk, run, jump]) {
    action.setLoop(THREE.LoopRepeat, Infinity)
    action.enabled = true
  }
  if (jumpClip) {
    jump.setLoop(THREE.LoopOnce, 1)
    jump.clampWhenFinished = true
  } else {
    jump.setLoop(THREE.LoopRepeat, Infinity)
    jump.timeScale = 1.18
  }
  idle.play()
  const bones = bindPawnBones(root)
  root.userData.pawnMixer = mixer
  root.userData.pawnActions = { idle, walk, run, jump }
  root.userData.pawnState = 'idle'
  root.userData.pawnBones = bones
  root.userData.pawnLook = { yaw: 0, pitch: 0 }
  root.userData.pawnTilt = { pitch: 0, roll: 0 }
  root.userData.pawnGround = { lift: 0 }
  if (bones.hips && bones.neck && bones.head) {
    root.userData.pawnBoneBase = {
      hipsY: bones.hips.position.y,
      neck: bones.neck.rotation.clone(),
      head: bones.head.rotation.clone(),
    }
  }
  stripLegacyPawnMeshes(root)
  root.updateMatrixWorld(true)
  const bounds = new THREE.Box3().setFromObject(root)
  root.userData.footLift = -bounds.min.y
  root.position.y += root.userData.footLift
  addContactShadow(root)
  return root
}

function crossfade(rig: PawnRig, next: PawnLocomotion, duration?: number) {
  if (rig.userData.pawnState === next) return
  const actions = rig.userData.pawnActions
  const fromKey = rig.userData.pawnState
  const from = actions[fromKey]
  const to = actions[next]
  const span = duration ?? crossfadeDuration(fromKey, next)
  to.paused = false
  to.enabled = true
  to.timeScale = 1
  if (from.getEffectiveWeight() < 0.05 || !from.isRunning()) {
    from.stop()
    to.reset().fadeIn(span).play()
  } else {
    to.play()
    from.crossFadeTo(to, span, false)
  }
  rig.userData.pawnState = next
}

function freezePawnClip(pawn: PawnRig, key: PawnLocomotion, time: number) {
  const mixer = pawn.userData.pawnMixer
  const actions = pawn.userData.pawnActions
  if (!mixer || !actions) return
  for (const action of Object.values(actions)) action.stop()
  const action = actions[key]
  action.reset().play()
  pawn.userData.pawnState = key
  mixer.setTime(time)
  action.paused = true
  action.timeScale = 0
}

export type PawnSecondaryOpts = {
  lookAt?: THREE.Vector3
  sampleGround?: (x: number, z: number) => number
  airborne?: boolean
  snap?: boolean
}

function damp(current: number, target: number, dt: number, speed: number) {
  const t = 1 - Math.exp(-speed * dt)
  return current + (target - current) * t
}

function clearPawnSecondaryOffsets(pawn: PawnRig) {
  const bones = pawn.userData.pawnBones
  if (!bones?.hips || !bones.neck || !bones.head) return
  const lookPrev = pawn.userData.pawnLookApplied
  if (lookPrev) {
    bones.neck.rotation.y -= lookPrev.yaw
    bones.head.rotation.x -= lookPrev.pitch
    bones.head.rotation.y -= lookPrev.headYaw
  }
  const tiltPrev = pawn.userData.pawnTiltApplied
  if (tiltPrev) {
    bones.hips.rotation.x -= tiltPrev.pitch
    bones.hips.rotation.z -= tiltPrev.roll
  }
  const liftPrev = pawn.userData.pawnGroundApplied ?? 0
  if (liftPrev) bones.hips.position.y -= liftPrev
}

export function applyPawnSecondary(rig: THREE.Group | undefined, dt: number, opts: PawnSecondaryOpts) {
  if (!rig) return
  const pawn = rig as PawnRig
  const bones = pawn.userData.pawnBones
  if (!bones?.hips || !bones.neck || !bones.head) return
  clearPawnSecondaryOffsets(pawn)
  const state = pawn.userData.pawnState
  const look = pawn.userData.pawnLook ?? { yaw: 0, pitch: 0 }
  const tilt = pawn.userData.pawnTilt ?? { pitch: 0, roll: 0 }
  const ground = pawn.userData.pawnGround ?? { lift: 0 }
  pawn.userData.pawnLook = look
  pawn.userData.pawnTilt = tilt
  pawn.userData.pawnGround = ground

  const lookWeight = opts.airborne ? .12 : state === 'run' ? .28 : state === 'walk' ? .42 : .58
  let targetYaw = 0
  let targetPitch = 0
  if (opts.lookAt) {
    bones.neck.getWorldPosition(tmpWorld)
    tmpForward.copy(opts.lookAt).sub(tmpWorld)
    const localYaw = Math.atan2(tmpForward.x, tmpForward.z) - pawn.rotation.y
    const horiz = Math.hypot(tmpForward.x, tmpForward.z)
    targetYaw = THREE.MathUtils.clamp(localYaw, -.62, .62)
    targetPitch = THREE.MathUtils.clamp(Math.atan2(-tmpForward.y, Math.max(horiz, .2)), -.32, .38)
    targetYaw *= lookWeight
    targetPitch *= lookWeight
  }
  if (opts.snap) {
    look.yaw = targetYaw
    look.pitch = targetPitch
  } else {
    look.yaw = damp(look.yaw, targetYaw, dt, 10)
    look.pitch = damp(look.pitch, targetPitch, dt, 10)
  }
  const neckYaw = look.yaw * .55
  const headPitch = look.pitch
  const headYaw = look.yaw * .35
  bones.neck.rotation.y += neckYaw
  bones.head.rotation.x += headPitch
  bones.head.rotation.y += headYaw
  pawn.userData.pawnLookApplied = { yaw: neckYaw, pitch: headPitch, headYaw }

  let targetLift = 0
  let targetPitchTilt = 0
  let targetRoll = 0
  if (opts.sampleGround && bones.footL && bones.footR && !opts.airborne) {
    pawn.updateMatrixWorld(true)
    bones.footL.getWorldPosition(tmpFootL)
    bones.footR.getWorldPosition(tmpFootR)
    const gL = opts.sampleGround(tmpFootL.x, tmpFootL.z)
    const gR = opts.sampleGround(tmpFootR.x, tmpFootR.z)
    const errL = gL - tmpFootL.y
    const errR = gR - tmpFootR.y
    targetLift = THREE.MathUtils.clamp((errL + errR) * .42, -.14, .14)
    const span = Math.max(.22, tmpFootR.distanceTo(tmpFootL))
    targetRoll = THREE.MathUtils.clamp((errR - errL) / span, -.22, .22)
    const fwd = tmpForward.set(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), pawn.rotation.y)
    const cx = (tmpFootL.x + tmpFootR.x) * .5
    const cz = (tmpFootL.z + tmpFootR.z) * .5
    const ahead = opts.sampleGround(cx + fwd.x * .38, cz + fwd.z * .38)
    const behind = opts.sampleGround(cx - fwd.x * .38, cz - fwd.z * .38)
    targetPitchTilt = THREE.MathUtils.clamp(Math.atan2(ahead - behind, .76), -.18, .18)
    const moveWeight = state === 'idle' ? .85 : state === 'walk' ? .65 : .45
    targetLift *= moveWeight
    targetRoll *= moveWeight
    targetPitchTilt *= moveWeight
  }
  if (opts.snap) {
    ground.lift = targetLift
    tilt.pitch = targetPitchTilt
    tilt.roll = targetRoll
  } else {
    ground.lift = damp(ground.lift, targetLift, dt, 12)
    tilt.pitch = damp(tilt.pitch, targetPitchTilt, dt, 9)
    tilt.roll = damp(tilt.roll, targetRoll, dt, 9)
  }
  bones.hips.position.y += ground.lift
  bones.hips.rotation.x += tilt.pitch
  bones.hips.rotation.z += tilt.roll
  pawn.userData.pawnGroundApplied = ground.lift
  pawn.userData.pawnTiltApplied = { pitch: tilt.pitch, roll: tilt.roll }
}

/** Frozen walk phase + gaze target for pier stills (more natural than a bind-style idle). */
export function posePawnMarketing(rig: THREE.Group | undefined, lookAt: THREE.Vector3, time = .26) {
  if (!rig) return
  const pawn = rig as PawnRig
  if (!pawn.userData.pawnMixer || !pawn.userData.pawnActions) return
  clearPawnSecondaryOffsets(pawn)
  pawn.userData.pawnLookApplied = undefined
  pawn.userData.pawnTiltApplied = undefined
  pawn.userData.pawnGroundApplied = 0
  freezePawnClip(pawn, 'walk', time)
  applyPawnSecondary(pawn, 0, { lookAt, snap: true })
}

export function posePawnIdle(rig: THREE.Group | undefined, time = PAWN_MARKETING_IDLE_TIME, lookAt?: THREE.Vector3) {
  if (!rig) return
  const pawn = rig as PawnRig
  if (!pawn.userData.pawnMixer || !pawn.userData.pawnActions) return
  clearPawnSecondaryOffsets(pawn)
  pawn.userData.pawnLookApplied = undefined
  pawn.userData.pawnTiltApplied = undefined
  pawn.userData.pawnGroundApplied = 0
  freezePawnClip(pawn, 'idle', time)
  applyPawnSecondary(pawn, 0, { lookAt, snap: true })
}

function resumePawnActions(pawn: PawnRig) {
  const actions = pawn.userData.pawnActions
  if (!actions) return
  for (const action of Object.values(actions)) {
    action.paused = false
    action.timeScale = 1
  }
}

export function tickPawn(rig: THREE.Group | undefined, dt: number, horizontalSpeed: number, running: boolean, airborne: boolean) {
  if (!rig) return
  const pawn = rig as PawnRig
  if (!pawn.userData.pawnMixer) return
  resumePawnActions(pawn)
  pawn.userData.pawnMixer.update(dt)
  const move = horizontalSpeed > .35
  if (airborne) crossfade(pawn, 'jump')
  else if (!move) crossfade(pawn, 'idle')
  else if (running && horizontalSpeed > 4.5) crossfade(pawn, 'run')
  else crossfade(pawn, 'walk')
}

export function pawnLocomotionState(rig: THREE.Group | undefined): PawnLocomotion | '' {
  if (!rig) return ''
  return (rig as PawnRig).userData.pawnState ?? ''
}

export function disposeCharacter(root: THREE.Object3D) {
  const rig = root as PawnRig
  rig.userData.pawnMixer?.stopAllAction()
  root.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return
    for (const material of [object.material].flat()) material.dispose()
  })
  root.removeFromParent()
}