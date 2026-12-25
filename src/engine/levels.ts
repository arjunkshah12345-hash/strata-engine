import type { Level, Scene } from './runtime'
import { normalizeSettings } from './runtime'

export const maxLevels = 12

export function openLevelId(scene: Scene) {
  return scene.levelId && /^[\w-]{1,40}$/.test(scene.levelId) ? scene.levelId : 'main'
}

export function openLevelName(scene: Scene) {
  const name = scene.levelName?.trim()
  return (name || scene.name || 'Level').slice(0, 60)
}

export function cloneLevel(level: Level): Level {
  const copy = JSON.parse(JSON.stringify(level)) as Level
  copy.settings = normalizeSettings(copy.settings)
  return copy
}

export function levelCatalog(scene: Scene) {
  const id = openLevelId(scene)
  const current = { id, name: openLevelName(scene), current: true }
  const rest = (scene.levels ?? []).filter(level => level.id !== id).map(level => ({ id: level.id, name: level.name, current: false }))
  return [current, ...rest]
}

export function projectLevels(scene: Scene): Level[] {
  const open = cloneLevel({
    id: openLevelId(scene),
    name: openLevelName(scene),
    settings: scene.settings,
    actors: scene.actors,
    terrain: scene.terrain,
    variables: scene.variables,
    hud: scene.hud,
  })
  const rest = (scene.levels ?? []).filter(level => level.id !== open.id).map(level => cloneLevel(level))
  return [open, ...rest]
}
