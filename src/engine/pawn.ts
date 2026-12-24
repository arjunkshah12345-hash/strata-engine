import * as THREE from 'three'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { PAWN_ASSET } from './builtin-assets'
import { getPreparedModel, tickModel } from './models'

export type PawnRig = THREE.Group & {
  userData: {
    pawnMixer: THREE.AnimationMixer
    pawnActions: { idle: THREE.AnimationAction, walk: THREE.AnimationAction, run: THREE.AnimationAction, jump: THREE.AnimationAction }
    pawnState: 'idle' | 'walk' | 'run' | 'jump'
  }
}

const clipMatchers = {
  idle: /idle/i,
  walk: /walk/i,
  run: /run/i,
  jump: /jump/i,
}

const legacyMeshName = /collider|collision|hitbox|proxy|physics|capsule/i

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

function pickClip(clips: Map<string, THREE.AnimationClip>, key: keyof typeof clipMatchers) {
  const token = key.charAt(0).toUpperCase() + key.slice(1)
  const exact = new RegExp(`(^|\\|)${token}$`, 'i')
  let loose: THREE.AnimationClip | undefined
  for (const [name, clip] of clips) {
    if (!clipMatchers[key].test(name)) continue
    if (exact.test(name) || name === token) return clip
    loose ??= clip
  }
  return loose ?? clips.values().next().value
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
  jump.setLoop(THREE.LoopOnce, 1)
  jump.clampWhenFinished = true
  idle.play()
  root.userData.pawnMixer = mixer
  root.userData.pawnActions = { idle, walk, run, jump }
  root.userData.pawnState = 'idle'
  stripLegacyPawnMeshes(root)
  root.updateMatrixWorld(true)
  const bounds = new THREE.Box3().setFromObject(root)
  root.userData.footLift = -bounds.min.y
  root.position.y += root.userData.footLift
  addContactShadow(root)
  return root
}

function crossfade(rig: PawnRig, next: 'idle' | 'walk' | 'run' | 'jump', duration = .2) {
  if (rig.userData.pawnState === next) return
  const actions = rig.userData.pawnActions
  const from = actions[rig.userData.pawnState]
  const to = actions[next]
  to.reset().play()
  from.crossFadeTo(to, duration, false)
  rig.userData.pawnState = next
}

export function posePawnIdle(rig: THREE.Group | undefined, time = .42) {
  if (!rig) return
  const pawn = rig as PawnRig
  const mixer = pawn.userData.pawnMixer
  const actions = pawn.userData.pawnActions
  if (!mixer || !actions) return
  for (const action of Object.values(actions)) action.stop()
  actions.idle.reset().play()
  pawn.userData.pawnState = 'idle'
  mixer.update(time)
}

export function tickPawn(rig: THREE.Group | undefined, dt: number, horizontalSpeed: number, running: boolean, airborne: boolean) {
  if (!rig) return
  const pawn = rig as PawnRig
  if (!pawn.userData.pawnMixer) return
  tickModel(pawn, dt)
  const move = horizontalSpeed > .35
  if (airborne) crossfade(pawn, 'jump', .12)
  else if (!move) crossfade(pawn, 'idle')
  else if (running && horizontalSpeed > 4.5) crossfade(pawn, 'run')
  else crossfade(pawn, 'walk')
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