import * as THREE from 'three'
import { prepareModels, preparePackagedAssets } from './models'
import { primeAudio } from './blueprint/effects'
import { mountHud } from './hud'
import { openLevelId, projectLevels } from './levels'
import { World, playerAnchor, type Level, type Scene } from './runtime'

export async function boot(scene: Scene) {
  const style = document.createElement('style')
  style.textContent = `html,body{margin:0;height:100%;background:#101215;color:#e8eef2;font:13px/1.4 Inter,system-ui,sans-serif;overflow:hidden}
    #stage{position:fixed;inset:0}#stage canvas{display:block;width:100%;height:100%;touch-action:none}
    #hud,#hint,#banner{position:fixed;z-index:2;pointer-events:none}
    #hud{top:14px;left:50%;translate:-50% 0;display:flex;gap:16px;padding:8px 16px;border-radius:99px;background:#0d1116cc;border:1px solid #ffffff26;font-variant-numeric:tabular-nums}
    #hud b[hidden]{display:none}
    #hint{left:13px;bottom:12px;padding:6px 9px;border-radius:7px;background:#14191fe8;border:1px solid #ffffff21}
    #banner{top:70px;left:50%;translate:-50% 0;padding:14px 22px;border-radius:12px;background:#0d1116e0;border:1px solid #ffffff2e}
    #banner[hidden]{display:none}#banner b{display:block;font-size:16px}#banner span{color:#969faa;font-size:12px}
    #crosshair{position:fixed;left:50%;top:50%;width:16px;height:16px;translate:-50% -50%;z-index:2;pointer-events:none;display:none}
    #crosshair.on{display:block}
    #crosshair::before,#crosshair::after{content:"";position:absolute;background:#fff;box-shadow:0 0 0 1px #0008}
    #crosshair::before{left:7px;top:0;width:2px;height:16px}
    #crosshair::after{top:7px;left:0;width:16px;height:2px}`
  document.head.append(style)
  const stage = document.createElement('div')
  stage.id = 'stage'
  const hud = document.createElement('div')
  hud.id = 'hud'
  const score = document.createElement('b')
  const clock = document.createElement('b')
  clock.textContent = '0.0s'
  hud.append(score, clock)
  const hint = document.createElement('div')
  hint.id = 'hint'
  const banner = document.createElement('div')
  banner.id = 'banner'
  banner.hidden = true
  const crosshair = document.createElement('div')
  crosshair.id = 'crosshair'
  document.body.append(stage, hud, hint, banner, crosshair)
  const layer = mountHud(stage)
  document.title = scene.name
  const book = projectLevels(scene)
  let current: Level = book.find(level => level.id === openLevelId(scene)) ?? book[0]
  try {
    await preparePackagedAssets()
    await prepareModels(book.flatMap(level => level.actors))
    const world = new World(stage)
    const armed = () => world.pawnKind === 'first' && current.actors.some(entry => entry.visible && ((entry.behaviors ?? []).includes('Target') || entry.body?.mode === 'dynamic'))
    const controls = () => `Click to look · WASD move · Space jump · Shift run${armed() ? ' · Click to shoot' : ''} · R restart`
    if (world.software) world.setQuality(0)
    world.setTerrain(scene.terrain)
    world.apply(scene.settings)
    world.camera.fov = 70
    world.camera.updateProjectionMatrix()
    const keys = new Set<string>()
    const up = new THREE.Vector3(0, 1, 0)
    const forward = new THREE.Vector3()
    let yaw = 0, pitch = 0, elapsed = 0, accumulator = 0, finished = 0, started = 0, generation = 0
    let display = current.settings.time
    const showScore = () => {
      score.hidden = !world.total
      score.textContent = world.total ? `${world.collected} / ${world.total}` : ''
    }
    const reset = async () => {
      const ticket = ++generation
      world.useBook(book, current.id)
      world.setTerrain(current.terrain)
      world.apply(current.settings)
      display = current.settings.time
      world.load(current.actors, true, false)
      world.mountAi()
      layer.sync(world.widgets, false)
      const simulation = await world.createSimulation(true)
      if (ticket !== generation) { simulation.dispose(); return }
      world.simulation?.dispose()
      world.simulation = simulation
      yaw = world.placePlayer(current.actors)
      pitch = 0
      world.present(yaw, pitch)
      const errors = world.startScripts(keys)
      started = performance.now()
      finished = 0
      elapsed = accumulator = 0
      banner.hidden = true
      showScore()
      const mode = world.pawnKind === 'third' ? 'Third person' : 'First person'
      crosshair.classList.toggle('on', armed())
      hint.textContent = errors[0] ? `${errors[0]} · ${controls()}` : `${mode} · ${controls()}`
    }
    world.onEvent = event => {
      showScore()
      if (event === 'respawn') {
        yaw = playerAnchor(current.actors).yaw
        pitch = 0
      }
      if (event === 'finish') {
        finished = performance.now()
        banner.hidden = false
        banner.replaceChildren()
        const title = document.createElement('b')
        title.textContent = 'Level complete'
        const detail = document.createElement('span')
        detail.textContent = `${((finished - started) / 1000).toFixed(2)}s · press R to run it again`
        banner.append(title, detail)
      }
    }
    void reset()
    const canvas = world.renderer.domElement
    canvas.addEventListener('pointerdown', event => {
      primeAudio()
      const locked = document.pointerLockElement === canvas
      if (event.button === 0 && locked && armed()) world.shoot()
      else if (!locked) canvas.requestPointerLock?.()?.catch?.(() => {})
    })
    canvas.addEventListener('pointermove', event => {
      if (document.pointerLockElement !== canvas) return
      yaw -= event.movementX * .0032
      pitch = THREE.MathUtils.clamp(pitch - event.movementY * .0032, -1.5, 1.5)
    })
    window.addEventListener('keydown', event => {
      const key = event.key.toLowerCase()
      if (key === ' ' || key.startsWith('arrow')) event.preventDefault()
      primeAudio()
      keys.add(key)
      if (!event.repeat && key === 'r') void reset()
    })
    window.addEventListener('keyup', event => keys.delete(event.key.toLowerCase()))
    window.addEventListener('blur', () => keys.clear())
    let last = performance.now()
    world.renderer.setAnimationLoop(now => {
      const seconds = THREE.MathUtils.clamp((now - last) / 1000, 0, .1)
      last = now
      if (current.settings.cycle) {
        display = (display + seconds * .25) % 24
        current.settings.time = display
        world.apply({ ...current.settings, time: display })
      }
      accumulator += seconds
      let swap: Level | undefined
      while (accumulator >= 1 / 60 && !swap) {
        elapsed += 1 / 60
        const speed = keys.has('shift') ? 1.7 : 1
        const moving = keys.has('w') || keys.has('a') || keys.has('s') || keys.has('d') || keys.has('arrowup') || keys.has('arrowdown') || keys.has('arrowleft') || keys.has('arrowright')
        const horizSpeed = moving ? 5.2 * speed : 0
        forward.set(
          +(keys.has('d') || keys.has('arrowright')) - +(keys.has('a') || keys.has('arrowleft')),
          0,
          +(keys.has('s') || keys.has('arrowdown')) - +(keys.has('w') || keys.has('arrowup')),
        ).normalize().multiplyScalar(5.2 * speed / 60)
        world.animate(elapsed, 1 / 60)
        world.updatePawnMotion(1 / 60, horizSpeed, keys.has('shift'))
        const problem = world.runScripts(elapsed, 1 / 60)
        if (problem) hint.textContent = problem
        world.step(forward.applyAxisAngle(up, yaw), keys.has(' '), false)
        world.tickAi(1 / 60, { x: world.eye.x, y: world.eye.y - .9, z: world.eye.z })
        world.pulseCaught(1 / 60)
        layer.values(name => world.vars.get(name))
        swap = world.pullLevel()
        accumulator -= 1 / 60
      }
      if (swap) {
        current = swap
        void reset()
      }
      world.present(yaw, pitch)
      if (started && !finished) clock.textContent = ((now - started) / 1000).toFixed(1) + 's'
      showScore()
      world.render(now / 1000)
    })
  } catch (error) {
    hint.textContent = error instanceof Error ? error.message : 'Could not start the scene'
  }
}

;(globalThis as { __strataBoot?: (scene: Scene) => Promise<void> }).__strataBoot = boot
