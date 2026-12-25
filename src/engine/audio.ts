import * as THREE from 'three'

let listener: THREE.AudioListener | undefined
const buffers = new Map<string, Promise<AudioBuffer>>()
const voices = new WeakMap<THREE.Object3D, THREE.PositionalAudio>()
const pending = new WeakSet<THREE.Object3D>()

export function bindListener(camera: THREE.Camera) {
  listener ??= new THREE.AudioListener()
  if (listener.parent !== camera) camera.add(listener)
  return listener
}

export function resumePositional() {
  const context = listener?.context
  if (context && context.state === 'suspended') void context.resume()
}

function decode(url: string, context: AudioContext) {
  let job = buffers.get(url)
  if (!job) {
    const comma = url.indexOf(',')
    const binary = atob(url.slice(comma + 1))
    const bytes = new Uint8Array(binary.length)
    for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index)
    job = context.decodeAudioData(bytes.buffer.slice(0)).catch(error => {
      buffers.delete(url)
      throw error
    })
    buffers.set(url, job)
  }
  return job
}

export function playActorSound(object: THREE.Object3D, url: string, loop: boolean) {
  if (!listener || !url) return
  resumePositional()
  let sound = voices.get(object)
  if (!sound || sound.listener !== listener) {
    if (sound?.isPlaying) sound.stop()
    sound = new THREE.PositionalAudio(listener)
    sound.setRefDistance(3)
    sound.setRolloffFactor(1.25)
    sound.setDistanceModel('inverse')
    object.add(sound)
    voices.set(object, sound)
  }
  if (sound.isPlaying || pending.has(object)) return
  pending.add(object)
  const voice = sound
  decode(url, listener.context).then(buffer => {
    pending.delete(object)
    if (voices.get(object) !== voice) return
    if (voice.isPlaying) voice.stop()
    voice.setBuffer(buffer)
    voice.setLoop(loop)
    voice.setVolume(.9)
    voice.play()
  }).catch(() => { pending.delete(object) })
}

export function beginActorAudio(actors: { destroyed?: boolean, object: THREE.Object3D, entry: { visible: boolean, audio?: string, audioPlayOnStart?: boolean, audioLoop?: boolean } }[]) {
  for (const actor of actors) {
    if (actor.destroyed || !actor.entry.visible || !actor.entry.audio || actor.entry.audioPlayOnStart === false) continue
    playActorSound(actor.object, actor.entry.audio, actor.entry.audioLoop === true)
  }
}

export function stopActorAudio(root: THREE.Object3D) {
  root.traverse(object => {
    pending.delete(object)
    const sound = voices.get(object)
    if (!sound) return
    if (sound.isPlaying) sound.stop()
    sound.disconnect()
    sound.removeFromParent()
    voices.delete(object)
  })
}

export function retainAudio(keep: Set<string>) {
  for (const url of buffers.keys()) if (!keep.has(url)) buffers.delete(url)
}
