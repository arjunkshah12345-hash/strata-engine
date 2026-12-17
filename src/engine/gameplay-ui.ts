import { makeId } from './hierarchy'
import { anchors, maxWidgets, type HudAnchor, type HudKind, type HudWidget } from './hud'
import { levelCatalog, maxLevels, openLevelId, openLevelName } from './levels'
import type { Scene } from './runtime'
import { coerceVar, maxVars, varName, type GameVar, type VarType } from './variables'

export type GameplayApi = {
  scene: () => Scene
  hudFocus: () => string
  transact: (change: () => void) => void
  status: (text: string) => void
  refresh: () => void
  addLevel: (mode: 'empty' | 'copy') => void
  openLevel: (id: string) => void
  deleteLevel: (id: string) => void
  selectWidget: (id: string) => void
  icon: (name: string) => string
}

const reserved = new Set(['get', 'set', 'has'])

function heading(api: { icon: (name: string) => string }, symbol: string, text: string) {
  const node = document.createElement('h3')
  node.innerHTML = `${api.icon(symbol)}${text}`
  return node
}

function note(text: string) {
  const node = document.createElement('p')
  node.className = 'note'
  node.textContent = text
  return node
}

function row() {
  const node = document.createElement('div')
  node.className = 'rowish'
  return node
}

function button(label: string, title: string, action: () => void) {
  const node = document.createElement('button')
  node.type = 'button'
  node.textContent = label
  node.title = title
  node.onclick = action
  return node
}

function field(label: string, control: HTMLElement) {
  const node = document.createElement('label')
  node.className = 'prop'
  node.append(label, control)
  return node
}

function nextName(existing: string[], base: string) {
  if (!existing.includes(base)) return base
  for (let index = 2; index < 100; index++) {
    const name = `${base}${index}`
    if (!existing.includes(name)) return name
  }
  return `${base}${existing.length + 1}`
}

export function mountProjectPanel(parent: HTMLElement, api: GameplayApi) {
  const scene = api.scene()
  parent.append(heading(api, 'puzzle', 'Variables'))
  parent.append(note('Number, bool, and string values for this level. Blueprints and scripts can read and write them. Names are Score-style identifiers.'))
  const vars = scene.variables ?? []
  const stack = document.createElement('div')
  stack.className = 'stack'
  for (const item of vars) stack.append(variableCard(item, api))
  const add = row()
  const type = document.createElement('select')
  type.ariaLabel = 'New variable type'
  for (const option of [['number', 'Number'], ['bool', 'Bool'], ['string', 'String']] as const) type.add(new Option(option[1], option[0]))
  add.append(type, button('Add variable', 'Add a game variable', () => {
    if (vars.length >= maxVars) {
      api.status(`Variable limit: ${maxVars}`)
      return
    }
    const kind = type.value as VarType
    const name = nextName(vars.map(entry => entry.name), kind === 'bool' ? 'Flag' : kind === 'string' ? 'Title' : 'Score')
    api.transact(() => {
      const list = api.scene().variables ??= []
      list.push({ name, type: kind, value: coerceVar(kind, kind === 'string' ? 'Hello' : kind === 'bool' ? false : 0) })
    })
  }))
  stack.append(add)
  parent.append(stack)

  parent.append(heading(api, 'image', 'HUD'))
  parent.append(note('Text, image, and progress bars anchor to the screen. Bind a widget to a variable. Drag one in the view. They show in Play and in exported HTML.'))
  const widgets = scene.hud ?? []
  const hud = document.createElement('div')
  hud.className = 'stack'
  for (const widget of widgets) hud.append(widgetCard(widget, vars, api))
  const create = row()
  const kind = document.createElement('select')
  kind.ariaLabel = 'New widget'
  kind.add(new Option('Text', 'text'))
  kind.add(new Option('Image', 'image'))
  kind.add(new Option('Progress bar', 'bar'))
  create.append(kind, button('Add widget', 'Add a HUD widget', () => {
    if (widgets.length >= maxWidgets) {
      api.status(`HUD limit: ${maxWidgets}`)
      return
    }
    const widgetKind = kind.value as HudKind
    api.transact(() => {
      const list = api.scene().hud ??= []
      const id = makeId(new Set(list.map(entry => entry.id)))
      list.push(blankWidget(widgetKind, id, list.length))
      api.selectWidget(id)
    })
  }))
  hud.append(create)
  parent.append(hud)

  parent.append(heading(api, 'layers', 'Levels'))
  parent.append(note('A project can hold several levels. Load Level in a blueprint uses the level name. Play starts on the open level.'))
  const levels = document.createElement('div')
  levels.className = 'stack'
  const name = document.createElement('input')
  name.maxLength = 60
  name.ariaLabel = 'Level name'
  name.value = openLevelName(scene)
  name.onchange = () => {
    const next = name.value.trim().slice(0, 60) || 'Level'
    api.transact(() => { api.scene().levelName = next })
  }
  levels.append(field('Level name', name))
  const catalog = levelCatalog(scene)
  for (const level of catalog) {
    const line = document.createElement('div')
    line.className = 'level-row'
    const label = document.createElement('span')
    label.textContent = level.current ? `${level.name} · open` : level.name
    line.append(label)
    if (!level.current) line.append(button('Open', `Open ${level.name}`, () => api.openLevel(level.id)))
    if (catalog.length > 1) line.append(button('Delete', `Delete ${level.name}`, () => api.deleteLevel(level.id)))
    levels.append(line)
  }
  const actions = row()
  actions.append(
    button('Add empty', 'Add a level with a Player Start', () => {
      if (catalog.length >= maxLevels) api.status(`Level limit: ${maxLevels}`)
      else api.addLevel('empty')
    }),
    button('Duplicate', 'Duplicate the open level', () => {
      if (catalog.length >= maxLevels) api.status(`Level limit: ${maxLevels}`)
      else api.addLevel('copy')
    }),
  )
  levels.append(actions)
  parent.append(levels)
  api.refresh()
}

function variableCard(item: GameVar, api: GameplayApi) {
  const card = document.createElement('div')
  card.className = 'hud-card'
  const name = document.createElement('input')
  name.value = item.name
  name.maxLength = 32
  name.ariaLabel = `Variable ${item.name}`
  name.onchange = () => {
    const next = name.value.trim()
    const list = api.scene().variables ?? []
    if (!varName.test(next) || reserved.has(next) || list.some(entry => entry !== item && entry.name === next)) {
      api.status('Use a unique name like Score or HasKey')
      name.value = item.name
      return
    }
    api.transact(() => {
      const found = api.scene().variables?.find(entry => entry.name === item.name && entry.type === item.type)
      if (found) found.name = next
      for (const widget of api.scene().hud ?? []) if (widget.bind === item.name) widget.bind = next
    })
  }
  const type = document.createElement('select')
  type.ariaLabel = `${item.name} type`
  for (const option of [['number', 'Number'], ['bool', 'Bool'], ['string', 'String']] as const) type.add(new Option(option[1], option[0]))
  type.value = item.type
  type.onchange = () => {
    const next = type.value as VarType
    api.transact(() => {
      const found = api.scene().variables?.find(entry => entry.name === item.name)
      if (!found) return
      found.type = next
      found.value = coerceVar(next, found.value)
    })
  }
  const value = valueControl(item, api)
  const head = row()
  head.append(name, type, button('Delete', `Delete ${item.name}`, () => {
    api.transact(() => {
      const current = api.scene()
      current.variables = current.variables?.filter(entry => entry.name !== item.name)
      if (!current.variables?.length) delete current.variables
    })
  }))
  card.append(head, value)
  return card
}

function valueControl(item: GameVar, api: GameplayApi) {
  if (item.type === 'bool') {
    const input = document.createElement('input')
    input.type = 'checkbox'
    input.checked = item.value === true
    input.onchange = () => api.transact(() => {
      const found = api.scene().variables?.find(entry => entry.name === item.name)
      if (found) found.value = input.checked
    })
    return field('Value', input)
  }
  const input = document.createElement('input')
  input.ariaLabel = `${item.name} value`
  if (item.type === 'number') {
    input.type = 'number'
    input.step = '0.1'
    input.value = String(item.value)
    input.onchange = () => api.transact(() => {
      const found = api.scene().variables?.find(entry => entry.name === item.name)
      if (found && Number.isFinite(input.valueAsNumber)) found.value = coerceVar('number', input.valueAsNumber)
    })
  } else {
    input.type = 'text'
    input.maxLength = 120
    input.value = String(item.value)
    input.onchange = () => api.transact(() => {
      const found = api.scene().variables?.find(entry => entry.name === item.name)
      if (found) found.value = input.value.slice(0, 120)
    })
  }
  return field('Value', input)
}

function blankWidget(kind: HudKind, id: string, index: number): HudWidget {
  const base: HudWidget = {
    id,
    kind,
    name: kind === 'bar' ? 'Bar' : kind === 'image' ? 'Image' : 'Text',
    anchor: kind === 'bar' ? 'bottom-left' : 'top-left',
    x: 16,
    y: kind === 'bar' ? -36 : 68 + index * 36,
    w: kind === 'text' ? 180 : 200,
    h: kind === 'bar' ? 16 : kind === 'image' ? 72 : 28,
    text: kind === 'text' ? 'Score' : '',
    bind: '',
    color: kind === 'bar' ? '#67e2bd' : '#f4f7fb',
    size: 20,
    min: 0,
    max: 100,
    amount: 65,
  }
  base.name = `${base.name} ${index + 1}`
  return base
}

function widgetCard(widget: HudWidget, vars: GameVar[], api: GameplayApi) {
  const card = document.createElement('div')
  card.className = `hud-card${api.hudFocus() === widget.id ? ' on' : ''}`
  const title = document.createElement('input')
  title.value = widget.name
  title.maxLength = 40
  title.ariaLabel = 'Widget name'
  title.onchange = () => api.transact(() => { widget.name = title.value.trim().slice(0, 40) || widget.kind })
  const head = row()
  head.append(title, button(widget.kind === 'bar' ? 'Bar' : widget.kind === 'image' ? 'Image' : 'Text', 'Select widget', () => api.selectWidget(widget.id)))
  head.append(button('Delete', 'Delete widget', () => api.transact(() => {
    const current = api.scene()
    current.hud = current.hud?.filter(entry => entry.id !== widget.id)
    if (!current.hud?.length) delete current.hud
  })))
  card.append(head)
  const anchor = document.createElement('select')
  anchor.ariaLabel = 'Anchor'
  for (const value of anchors) anchor.add(new Option(value, value))
  anchor.value = widget.anchor
  anchor.onchange = () => api.transact(() => { widget.anchor = anchor.value as HudAnchor })
  card.append(field('Anchor', anchor))
  const bind = document.createElement('select')
  bind.ariaLabel = 'Bound variable'
  bind.add(new Option('None', ''))
  const pool = widget.kind === 'bar' ? vars.filter(item => item.type === 'number') : widget.kind === 'image' ? vars.filter(item => item.type === 'string') : vars
  for (const item of pool) bind.add(new Option(item.name, item.name))
  if (widget.bind && !pool.some(item => item.name === widget.bind)) bind.add(new Option(widget.bind, widget.bind))
  bind.value = widget.bind
  bind.onchange = () => api.transact(() => { widget.bind = bind.value })
  card.append(field('Bind', bind))
  if (widget.kind === 'text') {
    const text = document.createElement('input')
    text.value = widget.text
    text.maxLength = 80
    text.ariaLabel = 'Widget text'
    text.onchange = () => api.transact(() => { widget.text = text.value.slice(0, 80) })
    card.append(field('Text', text))
  }
  const color = document.createElement('input')
  color.type = 'color'
  color.value = widget.color
  color.oninput = () => { widget.color = color.value }
  color.onchange = () => api.transact(() => { widget.color = color.value })
  card.append(field(widget.kind === 'text' ? 'Color' : 'Fill', color))
  if (widget.kind === 'image') card.append(imageRow(widget, api))
  if (widget.kind === 'bar') {
    card.append(numberField('Min', widget.min, value => { widget.min = value }))
    card.append(numberField('Max', widget.max, value => { widget.max = value }))
    const commit = () => api.transact(() => {
      if (widget.max <= widget.min) widget.max = widget.min + 1
    })
    card.querySelectorAll('input').forEach(input => {
      if ((input as HTMLInputElement).type === 'number') input.addEventListener('change', commit)
    })
  }
  return card
}

function numberField(label: string, value: number, assign: (value: number) => void) {
  const input = document.createElement('input')
  input.type = 'number'
  input.step = '1'
  input.value = String(value)
  input.onchange = () => { if (Number.isFinite(input.valueAsNumber)) assign(input.valueAsNumber) }
  return field(label, input)
}

function imageRow(widget: HudWidget, api: GameplayApi) {
  const line = row()
  const file = document.createElement('input')
  file.type = 'file'
  file.accept = 'image/png,image/jpeg,image/webp,image/gif'
  file.hidden = true
  file.onchange = () => {
    const picked = file.files?.[0]
    file.value = ''
    if (!picked) return
    if (picked.size > 400_000) {
      api.status('HUD image exceeds 400 KB')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      const url = String(reader.result ?? '')
      if (!/^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(url) || url.length > 600_000) {
        api.status('Use a PNG, JPEG, WebP, or GIF')
        return
      }
      api.transact(() => { widget.src = url })
    }
    reader.readAsDataURL(picked)
  }
  line.append(
    button(widget.src ? 'Replace image' : 'Upload image', 'Store an image on this widget', () => file.click()),
    button('Clear', 'Remove the image', () => api.transact(() => { delete widget.src })),
    file,
  )
  return line
}

export function mountEnemyPanel(parent: HTMLElement, scene: Scene, index: number, api: Pick<GameplayApi, 'transact' | 'icon'>) {
  const entry = scene.actors[index]
  if (!entry || entry.kind !== 'Enemy') return
  parent.append(heading(api, 'ghost', 'Enemy'))
  parent.append(note('Patrols waypoints in order, then chases the player inside the sight radius. Grid A* walks around solid obstacles. On Player Caught fires when the enemy reaches the player. Add Waypoint actors, then list them here.'))
  const stack = document.createElement('div')
  stack.className = 'stack'
  const slider = (label: string, value: number, min: number, max: number, step: number, assign: (value: number) => void) => {
    const wrap = document.createElement('label')
    wrap.className = 'slider'
    const caption = document.createElement('span')
    const output = document.createElement('output')
    output.textContent = value.toFixed(step < 1 ? 1 : 0)
    caption.append(label, output)
    const input = document.createElement('input')
    input.type = 'range'
    input.min = String(min)
    input.max = String(max)
    input.step = String(step)
    input.value = String(value)
    input.oninput = () => { output.textContent = Number(input.value).toFixed(step < 1 ? 1 : 0) }
    input.onchange = () => api.transact(() => assign(Number(input.value)))
    wrap.append(caption, input)
    return wrap
  }
  stack.append(slider('Sight (m)', entry.sight ?? 8, 0.5, 40, 0.5, value => { entry.sight = value }))
  stack.append(slider('Speed (m/s)', entry.speed ?? 2.4, 0, 12, 0.1, value => { entry.speed = value }))
  stack.append(slider('Catch (m)', entry.catchRadius ?? 1.2, 0.2, 8, 0.1, value => { entry.catchRadius = value }))
  const route = entry.patrol ?? []
  const points = scene.actors.filter(actor => actor.kind === 'Waypoint' && actor.id)
  const list = document.createElement('div')
  route.forEach((id, routeIndex) => {
    const point = points.find(actor => actor.id === id)
    const line = row()
    const label = document.createElement('span')
    label.textContent = point?.name ?? 'Missing waypoint'
    line.append(label)
    line.append(button('Up', 'Move earlier', () => api.transact(() => {
      if (routeIndex < 1) return
      const order = entry.patrol ? [...entry.patrol] : []
      const swap = order[routeIndex - 1]
      order[routeIndex - 1] = order[routeIndex]
      order[routeIndex] = swap
      entry.patrol = order
    })))
    line.append(button('Remove', 'Remove from patrol', () => api.transact(() => {
      entry.patrol = (entry.patrol ?? []).filter(item => item !== id)
      if (!entry.patrol.length) delete entry.patrol
    })))
    list.append(line)
  })
  const unused = points.filter(actor => actor.id && !route.includes(actor.id))
  if (unused.length) {
    const pick = document.createElement('select')
    pick.ariaLabel = 'Add waypoint'
    for (const actor of unused) pick.add(new Option(actor.name, actor.id))
    const add = row()
    add.append(pick, button('Add to patrol', 'Append this waypoint', () => api.transact(() => {
      entry.patrol = [...(entry.patrol ?? []), pick.value]
    })))
    list.append(add)
  } else if (!points.length) list.append(note('No waypoints in this level yet. The enemy waits, then chases when the player is in sight.'))
  stack.append(list)
  parent.append(stack)
}

export function usedLevelIds(scene: Scene) {
  return new Set([openLevelId(scene), ...(scene.levels ?? []).map(level => level.id)])
}
