import * as THREE from 'three'
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { Actor, Kind, Prefab } from './runtime'
import { model, actor } from './runtime'
import { instantiateModel } from './models'
import { linkObjects } from './hierarchy'

const layoutKey = 'strata.editor.layout.v1'

export type ShadingMode = 'lit' | 'unlit' | 'wireframe'
export type ViewAngle = 'perspective' | 'top' | 'front' | 'side'

export type CommandAction = {
  id: string
  title: string
  group?: string
  run: () => void
}

export type ChromeHost = {
  main: HTMLElement
  view: HTMLElement
  orbit: OrbitControls
  perspective: THREE.PerspectiveCamera
  ortho: THREE.OrthographicCamera
  scene: THREE.Scene
  setPassCamera: (camera: THREE.Camera) => void
  getCommands: () => CommandAction[]
  onShadingChange?: (mode: ShadingMode) => void
}

const thumbCache = new Map<string, string>()

export function renderKindThumb(kind: Kind, kinds: readonly Kind[]): string {
  const key = `kind:${kind}`
  const hit = thumbCache.get(key)
  if (hit) return hit
  const preview = new THREE.WebGLRenderer({ alpha: true, antialias: true })
  preview.setSize(180, 120)
  preview.toneMapping = THREE.ACESFilmicToneMapping
  preview.toneMappingExposure = .9
  const stage = new THREE.Scene()
  const sun = new THREE.DirectionalLight(0xfff3de, 3)
  sun.position.set(3, 5, 2)
  stage.add(sun, new THREE.HemisphereLight(0xffffff, 0x8888aa, 2))
  const lens = new THREE.PerspectiveCamera(35, 1.5, .01, 200)
  if (kind !== 'Model') {
    const object = model(actor(kind))
    stage.add(object)
    if (kind === 'Coin') object.rotation.y = .6
    const sphere = new THREE.Box3().setFromObject(object).getBoundingSphere(new THREE.Sphere())
    lens.position.copy(sphere.center).addScaledVector(new THREE.Vector3(1, .65, 1.5).normalize(), sphere.radius * 3.4)
    lens.lookAt(sphere.center)
    preview.render(stage, lens)
    stage.remove(object)
  }
  const url = preview.domElement.toDataURL()
  preview.dispose()
  preview.forceContextLoss()
  thumbCache.set(key, url)
  void kinds
  return url
}

export function renderPrefabThumb(prefab: Prefab): string {
  const key = `prefab:${prefab.id}`
  const hit = thumbCache.get(key)
  if (hit) return hit
  const preview = new THREE.WebGLRenderer({ alpha: true, antialias: true })
  preview.setSize(180, 120)
  preview.toneMapping = THREE.ACESFilmicToneMapping
  preview.toneMappingExposure = .9
  const stage = new THREE.Scene()
  const sun = new THREE.DirectionalLight(0xfff3de, 2.8)
  sun.position.set(3, 5, 2)
  stage.add(sun, new THREE.HemisphereLight(0xffffff, 0x8888aa, 1.8))
  const group = new THREE.Group()
  const clones = prefab.actors.map(entry => model({ ...entry }))
  linkObjects(prefab.actors, clones)
  clones.forEach(node => group.add(node))
  stage.add(group)
  const sphere = new THREE.Box3().setFromObject(group).getBoundingSphere(new THREE.Sphere())
  const lens = new THREE.PerspectiveCamera(35, 1.5, .01, 200)
  lens.position.copy(sphere.center).addScaledVector(new THREE.Vector3(1, .65, 1.5).normalize(), Math.max(sphere.radius * 3.2, 2))
  lens.lookAt(sphere.center)
  preview.render(stage, lens)
  const url = preview.domElement.toDataURL()
  preview.dispose()
  preview.forceContextLoss()
  thumbCache.set(key, url)
  return url
}

export function renderModelThumb(entry: Actor): string | undefined {
  if (!entry.asset) return undefined
  const key = `model:${entry.asset.slice(0, 48)}`
  const hit = thumbCache.get(key)
  if (hit) return hit
  try {
    const root = instantiateModel(entry)
    const preview = new THREE.WebGLRenderer({ alpha: true, antialias: true })
    preview.setSize(180, 120)
    preview.toneMapping = THREE.ACESFilmicToneMapping
    preview.toneMappingExposure = .9
    const stage = new THREE.Scene()
    const sun = new THREE.DirectionalLight(0xfff3de, 2.8)
    sun.position.set(3, 5, 2)
    stage.add(sun, new THREE.HemisphereLight(0xffffff, 0x8888aa, 1.8), root)
    const sphere = new THREE.Box3().setFromObject(root).getBoundingSphere(new THREE.Sphere())
    const lens = new THREE.PerspectiveCamera(35, 1.5, .01, 200)
    lens.position.copy(sphere.center).addScaledVector(new THREE.Vector3(1, .7, 1.4).normalize(), Math.max(sphere.radius * 2.8, 1.5))
    lens.lookAt(sphere.center)
    preview.render(stage, lens)
    const url = preview.domElement.toDataURL()
    preview.dispose()
    preview.forceContextLoss()
    thumbCache.set(key, url)
    return url
  } catch {
    return undefined
  }
}

type Layout = { left: number; right: number; bottom: number; outliner: boolean; details: boolean; assets: boolean; output: boolean }

function readLayout(): Layout {
  try {
    const raw = localStorage.getItem(layoutKey)
    if (!raw) throw 0
    const parsed = JSON.parse(raw) as Partial<Layout>
    return {
      left: clamp(parsed.left, 140, 420, 215),
      right: clamp(parsed.right, 180, 480, 250),
      bottom: clamp(parsed.bottom, 120, 420, 200),
      outliner: parsed.outliner !== false,
      details: parsed.details !== false,
      assets: parsed.assets !== false,
      output: parsed.output !== false,
    }
  } catch {
    return { left: 215, right: 250, bottom: 200, outliner: true, details: true, assets: true, output: true }
  }
}

function clamp(value: unknown, min: number, max: number, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : fallback
}

export function mountEditorChrome(host: ChromeHost) {
  const { main, view, orbit, perspective, ortho, scene, setPassCamera, getCommands } = host
  let layout = readLayout()
  let shading: ShadingMode = 'lit'
  let viewAngle: ViewAngle = 'perspective'
  let frameMs = 0
  const wireSaved = new WeakMap<THREE.Material, { wireframe: boolean }>()
  let override: THREE.MeshBasicMaterial | undefined
  const savedAngles = { target: orbit.target.clone(), position: perspective.position.clone() }

  const resizeColLeft = document.createElement('div')
  const resizeColRight = document.createElement('div')
  const resizeRowBottom = document.createElement('div')
  resizeColLeft.className = 'dock-resize dock-resize-left'
  resizeColRight.className = 'dock-resize dock-resize-right'
  resizeRowBottom.className = 'dock-resize dock-resize-bottom'
  resizeColLeft.title = 'Resize outliner'
  resizeColRight.title = 'Resize inspector'
  resizeRowBottom.title = 'Resize bottom panels'

  const outputPanel = document.createElement('section')
  outputPanel.id = 'output'
  outputPanel.innerHTML = '<h2><span>Output</span><span class="spacer"></span><button type="button" id="outputClear" title="Clear log">Clear</button><button type="button" id="outputCollapse" title="Collapse output">▾</button></h2><div id="outputLog" role="log"></div>'

  const outputLog = outputPanel.querySelector('#outputLog') as HTMLElement
  const statsOverlay = document.createElement('div')
  statsOverlay.id = 'viewStats'
  statsOverlay.hidden = true
  view.append(statsOverlay)

  const viewBar = document.createElement('div')
  viewBar.id = 'viewBar'
  viewBar.className = 'cluster'
  viewBar.innerHTML = `
<label>Shading<select id="viewShading" aria-label="Viewport shading"><option value="lit">Lit</option><option value="unlit">Unlit</option><option value="wireframe">Wireframe</option></select></label>
<label>View<select id="viewAngle" aria-label="Viewport camera"><option value="perspective">Perspective</option><option value="top">Top</option><option value="front">Front</option><option value="side">Side</option></select></label>
<button type="button" id="viewStatsToggle" title="Toggle stats overlay">Stats</button>`
  view.append(viewBar)

  const palette = document.createElement('div')
  palette.id = 'commandPalette'
  palette.hidden = true
  palette.innerHTML = '<div class="sheet palette"><label><input id="commandInput" placeholder="Type a command or actor…" autocomplete="off"></label><div id="commandResults"></div></div>'
  document.body.append(palette)
  const commandInput = palette.querySelector('#commandInput') as HTMLInputElement
  const commandResults = palette.querySelector('#commandResults') as HTMLElement

  const outliner = document.getElementById('outliner')!
  const details = document.getElementById('details')!
  const assets = document.getElementById('assets')!
  outliner.after(resizeColLeft)
  details.before(resizeColRight)
  assets.before(resizeRowBottom)
  assets.before(outputPanel)

  function applyLayout() {
    document.documentElement.style.setProperty('--dock-left', `${layout.outliner ? layout.left : 32}px`)
    document.documentElement.style.setProperty('--dock-right', `${layout.details ? layout.right : 32}px`)
    document.documentElement.style.setProperty('--dock-bottom', `${layout.assets ? layout.bottom : 32}px`)
    document.documentElement.style.setProperty('--dock-output', layout.output && layout.assets ? '140px' : '0px')
    document.body.classList.toggle('dock-outliner-off', !layout.outliner)
    document.body.classList.toggle('dock-details-off', !layout.details)
    document.body.classList.toggle('dock-assets-off', !layout.assets)
    document.body.classList.toggle('dock-output-off', !layout.output)
    document.body.dataset.dockLayout = JSON.stringify(layout)
    localStorage.setItem(layoutKey, JSON.stringify(layout))
  }

  function togglePanel(key: keyof Pick<Layout, 'outliner' | 'details' | 'assets' | 'output'>) {
    layout[key] = !layout[key]
    applyLayout()
  }

  for (const [panel, key] of [['#outliner h2', 'outliner'], ['#details h2', 'details'], ['#assets h2', 'assets'], ['#output h2', 'output']] as const) {
    const head = document.querySelector(panel)
    if (!head) continue
    const toggle = document.createElement('button')
    toggle.type = 'button'
    toggle.className = 'dock-toggle'
    toggle.title = 'Collapse panel'
    toggle.textContent = '▾'
    toggle.onclick = () => togglePanel(key)
    head.querySelector('.spacer')?.before(toggle)
  }

  outputPanel.querySelector('#outputCollapse')!.addEventListener('click', () => togglePanel('output'))
  outputPanel.querySelector('#outputClear')!.addEventListener('click', () => {
    outputLog.replaceChildren()
    syncLogMeta()
  })

  function syncLogMeta() {
    outputLog.dataset.lineCount = String(outputLog.childElementCount)
    view.dataset.outputLines = String(outputLog.childElementCount)
  }

  function logLine(text: string, kind: 'print' | 'error' | 'info' = 'info') {
    const line = document.createElement('div')
    line.className = `log-line log-${kind}`
    line.textContent = text.slice(0, 500)
    outputLog.append(line)
    while (outputLog.childElementCount > 200) outputLog.firstElementChild?.remove()
    syncLogMeta()
    outputLog.scrollTop = outputLog.scrollHeight
  }

  document.addEventListener('strata-log', event => {
    const detail = (event as CustomEvent<{ text: string; kind?: string }>).detail
    if (detail?.text) logLine(detail.text, detail.kind === 'error' ? 'error' : detail.kind === 'print' ? 'print' : 'info')
  })

  window.addEventListener('error', event => logLine(event.message || 'Script error', 'error'))
  window.addEventListener('unhandledrejection', event => {
    const reason = event.reason instanceof Error ? event.reason.message : String(event.reason ?? 'Promise rejection')
    logLine(reason, 'error')
  })

  function applyShading(mode: ShadingMode) {
    shading = mode
    view.dataset.viewShading = mode
    if (mode !== 'wireframe') {
      scene.traverse(node => {
        if (!(node instanceof THREE.Mesh)) return
        const materials = Array.isArray(node.material) ? node.material : [node.material]
        for (const material of materials) {
          if (wireSaved.has(material) && 'wireframe' in material) {
            ;(material as THREE.MeshStandardMaterial).wireframe = wireSaved.get(material)!.wireframe
          }
        }
      })
    }
    if (mode === 'wireframe') {
      scene.traverse(node => {
        if (!(node instanceof THREE.Mesh)) return
        const materials = Array.isArray(node.material) ? node.material : [node.material]
        for (const material of materials) {
          if (!(material instanceof THREE.Material) || !('wireframe' in material)) continue
          if (!wireSaved.has(material)) wireSaved.set(material, { wireframe: !!(material as THREE.MeshStandardMaterial).wireframe })
          ;(material as THREE.MeshStandardMaterial).wireframe = true
        }
      })
      scene.overrideMaterial = null
    } else if (mode === 'unlit') {
      override ??= new THREE.MeshBasicMaterial({ color: 0xffffff })
      scene.overrideMaterial = override
    } else scene.overrideMaterial = null
    host.onShadingChange?.(mode)
  }

  function updateOrtho() {
    const distance = perspective.position.distanceTo(orbit.target)
    const span = Math.max(6, distance * .55)
    const rect = view.getBoundingClientRect()
    const aspect = rect.width / Math.max(rect.height, 1)
    ortho.left = -span * aspect
    ortho.right = span * aspect
    ortho.top = span
    ortho.bottom = -span
    ortho.near = .05
    ortho.far = 2400
    ortho.position.copy(perspective.position)
    ortho.quaternion.copy(perspective.quaternion)
    ortho.updateProjectionMatrix()
  }

  function applyViewAngle(angle: ViewAngle) {
    viewAngle = angle
    view.dataset.viewAngle = angle
    const target = orbit.target
    const dist = perspective.position.distanceTo(target) || 18
    if (angle === 'perspective') {
      orbit.enableRotate = true
      perspective.position.copy(savedAngles.position)
      orbit.target.copy(savedAngles.target)
      orbit.update()
      setPassCamera(perspective)
      return
    }
    orbit.enableRotate = false
    savedAngles.target.copy(target)
    savedAngles.position.copy(perspective.position)
    const offset = new THREE.Vector3()
    if (angle === 'top') offset.set(0, dist, .001)
    else if (angle === 'front') offset.set(0, 0, dist)
    else offset.set(dist, 0, 0)
    perspective.position.copy(target).add(offset)
    perspective.lookAt(target)
    orbit.update()
    updateOrtho()
    setPassCamera(ortho)
  }

  const shadingSelect = viewBar.querySelector('#viewShading') as HTMLSelectElement
  const angleSelect = viewBar.querySelector('#viewAngle') as HTMLSelectElement
  shadingSelect.onchange = () => applyShading(shadingSelect.value as ShadingMode)
  angleSelect.onchange = () => applyViewAngle(angleSelect.value as ViewAngle)

  viewBar.querySelector('#viewStatsToggle')!.addEventListener('click', () => {
    statsOverlay.hidden = !statsOverlay.hidden
    view.dataset.statsOverlay = statsOverlay.hidden ? '0' : '1'
  })

  function dragResize(axis: 'left' | 'right' | 'bottom', event: PointerEvent) {
    event.preventDefault()
    const start = { x: event.clientX, y: event.clientY, left: layout.left, right: layout.right, bottom: layout.bottom }
    const move = (ev: PointerEvent) => {
      if (axis === 'left') layout.left = clamp(start.left + (ev.clientX - start.x), 140, 420, start.left)
      if (axis === 'right') layout.right = clamp(start.right + (ev.clientX - start.x) * -1, 180, 480, start.right)
      if (axis === 'bottom') layout.bottom = clamp(start.bottom + (ev.clientY - start.y) * -1, 120, 420, start.bottom)
      applyLayout()
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  resizeColLeft.onpointerdown = event => dragResize('left', event)
  resizeColRight.onpointerdown = event => dragResize('right', event)
  resizeRowBottom.onpointerdown = event => dragResize('bottom', event)

  let paletteOpen = false
  function closePalette() {
    paletteOpen = false
    palette.hidden = true
    commandInput.value = ''
    commandResults.replaceChildren()
    document.body.classList.remove('palette-open')
  }

  function openPalette(seed = '') {
    paletteOpen = true
    palette.hidden = false
    document.body.classList.add('palette-open')
    commandInput.value = seed
    renderPaletteResults(commandInput.value)
    commandInput.focus()
    commandInput.select()
  }

  function renderPaletteResults(query: string) {
    const q = query.trim().toLowerCase()
    const actions = getCommands().filter(item => !q || item.title.toLowerCase().includes(q) || item.id.toLowerCase().includes(q) || item.group?.toLowerCase().includes(q))
    commandResults.replaceChildren()
    actions.slice(0, 14).forEach((item, index) => {
      const row = document.createElement('button')
      row.type = 'button'
      row.className = 'command-row' + (index === 0 ? ' active' : '')
      row.dataset.id = item.id
      row.innerHTML = `<span>${item.title}</span>${item.group ? `<small>${item.group}</small>` : ''}`
      row.onclick = () => {
        closePalette()
        item.run()
      }
      commandResults.append(row)
    })
    palette.dataset.resultCount = String(actions.length)
  }

  commandInput.oninput = () => renderPaletteResults(commandInput.value)
  commandInput.onkeydown = event => {
    if (event.key === 'Escape') {
      event.preventDefault()
      closePalette()
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      const first = commandResults.querySelector('.command-row') as HTMLButtonElement | null
      first?.click()
    }
  }
  palette.onclick = event => {
    if (event.target === palette) closePalette()
  }

  window.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'p') {
      event.preventDefault()
      if (paletteOpen) closePalette()
      else openPalette()
    }
  })

  applyLayout()
  applyShading('lit')
  applyViewAngle('perspective')

  return {
    logLine,
    applyShading,
    applyViewAngle,
    openPalette,
    updateStats(info: { ms: number; draws: number; tris: number; mem?: number }) {
      frameMs = info.ms
      const mem = info.mem ?? (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize
      const memMb = mem ? (mem / (1024 * 1024)).toFixed(0) : '—'
      const text = `${info.ms.toFixed(1)} ms · ${info.draws} draws · ${(info.tris / 1000).toFixed(0)}k tris · ${memMb} MB`
      statsOverlay.textContent = text
      view.dataset.stats = `${info.ms.toFixed(2)},${info.draws},${info.tris},${mem ?? 0}`
      if (!statsOverlay.hidden) view.dataset.statsOverlay = '1'
    },
    beforeRender() {
      if (viewAngle !== 'perspective') {
        updateOrtho()
        setPassCamera(ortho)
      } else setPassCamera(perspective)
    },
    getLayout: () => layout,
    setLayout(partial: Partial<Layout>) {
      layout = { ...layout, ...partial }
      applyLayout()
    },
  }
}

export function thumbForContent(item: { kind: string; prefab?: Prefab; model?: Actor }): string | undefined {
  if (item.kind === 'prefab' && item.prefab) return renderPrefabThumb(item.prefab)
  if (item.kind === 'model' && item.model) return renderModelThumb(item.model)
  return undefined
}