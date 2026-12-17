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

function stylizePawnMaterials(root: THREE.Object3D) {
  root.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return
    for (const material of [object.material].flat()) {
      if (!(material instanceof THREE.MeshStandardMaterial)) continue
      material.metalness = Math.min(material.metalness, .12)
      material.roughness = Math.max(material.roughness, .82)
      material.envMapIntensity = Math.min(Math.max(material.envMapIntensity, .72), .95)
    }
  })
}

function pickClip(clips: Map<string, THREE.AnimationClip>, key: keyof typeof clipMatchers) {
  for (const [name, clip] of clips) {
    if (clipMatchers[key].test(name)) return clip
  }
  return clips.values().next().value
}

export function makeCharacter(_color: string) {
  const template = getPreparedModel(PAWN_ASSET)
  if (!template) throw Error('Pawn model not prepared')
  const root = clone(template.scene) as PawnRig
  root.name = 'pawn'
  root.scale.setScalar(.9)
  const mixer = new THREE.AnimationMixer(root)
  const idleClip = pickClip(template.clips, 'idle')
  const walkClip = pickClip(template.clips, 'walk')
  const runClip = pickClip(template.clips, 'run')
  const jumpClip = pickClip(template.clips, 'jump')
  if (!idleClip || !walkClip || !runClip || !jumpClip) throw Error('Pawn model is missing locomotion clips')
  const idle = mixer.clipAction(idleClip)
  const walk = mixer.clipAction(walkClip)
  const run = mixer.clipAction(runClip)
  const jump = mixer.clipAction(jumpClip)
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
  stylizePawnMaterials(root)
  const bounds = new THREE.Box3().setFromObject(root)
  root.position.y -= bounds.min.y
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