export type Box = { minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number }
export type Point = { x: number, y: number, z: number }

export type Grid = {
  minX: number
  minZ: number
  cell: number
  w: number
  h: number
  blocked: Uint8Array
}

type Brain = {
  patrol: number
  cooldown: number
  inside: boolean
  goal: string
  path: { x: number, z: number }[]
  cursor: number
  yaw: number
}

export type AiSession = {
  grid: Grid
  floors: Box[]
  brains: Map<string, Brain>
}

const maxCells = 64

export function isSlab(box: Box) {
  const height = box.maxY - box.minY
  return height >= 0.05 && height < 0.8
}

export function isWall(box: Box) {
  return box.maxY > box.minY && !isSlab(box) && box.maxY - box.minY >= 0.5
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

export function buildSession(walls: Box[], floors: Box[], seeds: { x: number, z: number }[]): AiSession {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
  const cover = (x: number, z: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return
    minX = Math.min(minX, x)
    maxX = Math.max(maxX, x)
    minZ = Math.min(minZ, z)
    maxZ = Math.max(maxZ, z)
  }
  for (const seed of seeds) cover(seed.x, seed.z)
  for (const box of [...walls, ...floors]) {
    cover(box.minX, box.minZ)
    cover(box.maxX, box.maxZ)
  }
  if (!Number.isFinite(minX)) {
    minX = -8
    maxX = 8
    minZ = -8
    maxZ = 8
  }
  minX -= 8
  maxX += 8
  minZ -= 8
  maxZ += 8
  const spanX = Math.max(4, maxX - minX)
  const spanZ = Math.max(4, maxZ - minZ)
  const cell = Math.max(0.8, Math.max(spanX, spanZ) / (maxCells - 1))
  const w = Math.min(maxCells, Math.max(2, Math.ceil(spanX / cell)))
  const h = Math.min(maxCells, Math.max(2, Math.ceil(spanZ / cell)))
  const blocked = new Uint8Array(w * h)
  const pad = 0.3
  for (const box of walls) {
    const x0 = clamp(Math.floor((box.minX - pad - minX) / cell), 0, w - 1)
    const x1 = clamp(Math.floor((box.maxX + pad - minX) / cell), 0, w - 1)
    const z0 = clamp(Math.floor((box.minZ - pad - minZ) / cell), 0, h - 1)
    const z1 = clamp(Math.floor((box.maxZ + pad - minZ) / cell), 0, h - 1)
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) blocked[z * w + x] = 1
  }
  return { grid: { minX, minZ, cell, w, h, blocked }, floors, brains: new Map() }
}

function cellAt(grid: Grid, x: number, z: number) {
  const cx = Math.floor((x - grid.minX) / grid.cell)
  const cz = Math.floor((z - grid.minZ) / grid.cell)
  return {
    x: clamp(cx, 0, grid.w - 1),
    z: clamp(cz, 0, grid.h - 1),
    inside: cx >= 0 && cz >= 0 && cx < grid.w && cz < grid.h,
  }
}

function blockedAt(grid: Grid, x: number, z: number) {
  const cell = cellAt(grid, x, z)
  if (!cell.inside) return false
  return grid.blocked[cell.z * grid.w + cell.x] === 1
}

function nearest(grid: Grid, x: number, z: number) {
  const start = cellAt(grid, x, z)
  const open = (cx: number, cz: number) => cx >= 0 && cz >= 0 && cx < grid.w && cz < grid.h && !grid.blocked[cz * grid.w + cx]
  if (open(start.x, start.z)) return start
  for (let radius = 1; radius <= 8; radius++) {
    for (let dz = -radius; dz <= radius; dz++) for (let dx = -radius; dx <= radius; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== radius) continue
      const cx = start.x + dx
      const cz = start.z + dz
      if (open(cx, cz)) return { x: cx, z: cz, inside: true }
    }
  }
  return start
}

function push(heap: { i: number, f: number }[], item: { i: number, f: number }) {
  heap.push(item)
  let index = heap.length - 1
  while (index > 0) {
    const parent = (index - 1) >> 1
    if (heap[parent].f <= heap[index].f) break
    const swap = heap[parent]
    heap[parent] = heap[index]
    heap[index] = swap
    index = parent
  }
}

function pop(heap: { i: number, f: number }[]) {
  const top = heap[0]
  const last = heap.pop()
  if (!top || !last || !heap.length) return top
  heap[0] = last
  let index = 0
  while (true) {
    const left = index * 2 + 1
    const right = left + 1
    let best = index
    if (left < heap.length && heap[left].f < heap[best].f) best = left
    if (right < heap.length && heap[right].f < heap[best].f) best = right
    if (best === index) break
    const swap = heap[best]
    heap[best] = heap[index]
    heap[index] = swap
    index = best
  }
  return top
}

function segmentClear(grid: Grid, from: { x: number, z: number }, to: { x: number, z: number }) {
  const distance = Math.hypot(to.x - from.x, to.z - from.z)
  const steps = Math.max(1, Math.ceil(distance / (grid.cell * 0.45)))
  for (let step = 0; step <= steps; step++) {
    const t = step / steps
    if (blockedAt(grid, from.x + (to.x - from.x) * t, from.z + (to.z - from.z) * t)) return false
  }
  return true
}

export function findPath(grid: Grid, fromX: number, fromZ: number, toX: number, toZ: number) {
  const start = nearest(grid, fromX, fromZ)
  const goal = nearest(grid, toX, toZ)
  const w = grid.w
  const si = start.z * w + start.x
  const gi = goal.z * w + goal.x
  const center = (index: number) => ({
    x: grid.minX + (index % w) * grid.cell + grid.cell * 0.5,
    z: grid.minZ + Math.floor(index / w) * grid.cell + grid.cell * 0.5,
  })
  if (si === gi) return [{ x: toX, z: toZ }]
  const count = w * grid.h
  const gScore = new Float32Array(count)
  gScore.fill(1e9)
  const came = new Int32Array(count)
  came.fill(-1)
  const closed = new Uint8Array(count)
  gScore[si] = 0
  const heap: { i: number, f: number }[] = []
  const score = (index: number) => {
    const here = center(index)
    const there = center(gi)
    return Math.abs(here.x - there.x) + Math.abs(here.z - there.z)
  }
  push(heap, { i: si, f: score(si) })
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]]
  let guard = 0
  while (heap.length && guard++ < count * 8) {
    const current = pop(heap)
    if (!current || closed[current.i]) continue
    if (current.i === gi) break
    closed[current.i] = 1
    const cx = current.i % w
    const cz = (current.i / w) | 0
    for (const [dx, dz] of dirs) {
      const nx = cx + dx
      const nz = cz + dz
      if (nx < 0 || nz < 0 || nx >= w || nz >= grid.h) continue
      const next = nz * w + nx
      if (grid.blocked[next]) continue
      const step = gScore[current.i] + grid.cell
      if (step >= gScore[next]) continue
      gScore[next] = step
      came[next] = current.i
      push(heap, { i: next, f: step + score(next) })
    }
  }
  if (came[gi] < 0) return []
  const path: { x: number, z: number }[] = []
  const seen = new Set<number>()
  let cursor = gi
  while (cursor >= 0 && !seen.has(cursor)) {
    seen.add(cursor)
    path.push(center(cursor))
    if (cursor === si) break
    cursor = came[cursor]
  }
  path.reverse()
  if (!path.length) return []
  path[path.length - 1] = { x: toX, z: toZ }
  if (path.length < 3) return path
  const smooth = [path[0]]
  let anchor = 0
  for (let index = 2; index < path.length; index++) {
    if (!segmentClear(grid, path[anchor], path[index])) {
      smooth.push(path[index - 1])
      anchor = index - 1
    }
  }
  smooth.push(path[path.length - 1])
  return smooth
}

function propose(grid: Grid, x: number, z: number, nx: number, nz: number) {
  if (!blockedAt(grid, nx, nz)) return { x: nx, z: nz }
  if (!blockedAt(grid, nx, z)) return { x: nx, z }
  if (!blockedAt(grid, x, nz)) return { x, z: nz }
  return { x, z }
}

function stand(floors: Box[], x: number, z: number, terrainY: number, currentY: number) {
  let chosen = terrainY
  for (const box of floors) {
    if (x < box.minX || x > box.maxX || z < box.minZ || z > box.maxZ) continue
    const top = box.maxY
    if (top > currentY + 0.75 || top < currentY - 3) continue
    if (top >= chosen) chosen = top
  }
  return chosen
}

export function tickEnemy(session: AiSession, input: {
  id: string
  x: number
  y: number
  z: number
  yaw: number
  sight: number
  speed: number
  catchRadius: number
  route: Point[]
  player: Point | null
  dt: number
  ground: (x: number, z: number) => number
}) {
  let brain = session.brains.get(input.id)
  if (!brain) {
    brain = { patrol: 0, cooldown: 0, inside: false, goal: '', path: [], cursor: 0, yaw: input.yaw }
    session.brains.set(input.id, brain)
  }
  const sight = clamp(input.sight, 0.5, 80)
  const speed = clamp(input.speed, 0, 20)
  const reach = clamp(input.catchRadius, 0.2, 20)
  let caught = false
  const player = input.player
  if (player) {
    const distance = Math.hypot(player.x - input.x, player.y - (input.y + 0.8), player.z - input.z)
    const inside = distance <= reach
    caught = inside && !brain.inside
    brain.inside = inside
  } else brain.inside = false
  const horizontal = player ? Math.hypot(player.x - input.x, player.z - input.z) : Infinity
  const vertical = player ? Math.abs(player.y - (input.y + 0.8)) : Infinity
  const chase = !!player && horizontal <= sight && vertical <= sight
  let goalX = input.x
  let goalZ = input.z
  let goalKey = 'idle'
  if (chase && player) {
    goalX = player.x
    goalZ = player.z
    goalKey = 'chase'
  } else if (input.route.length) {
    if (brain.patrol >= input.route.length) brain.patrol = 0
    const point = input.route[brain.patrol]
    if (Math.hypot(point.x - input.x, point.z - input.z) < 0.75) brain.patrol = (brain.patrol + 1) % input.route.length
    const next = input.route[brain.patrol]
    goalX = next.x
    goalZ = next.z
    goalKey = `pat${brain.patrol}`
  }
  if (goalKey !== 'idle' && speed > 0) {
    const quant = `${goalKey}:${Math.round(goalX)}:${Math.round(goalZ)}`
    brain.cooldown -= input.dt
    if (quant !== brain.goal || brain.cooldown <= 0 || !brain.path.length) {
      brain.goal = quant
      brain.cooldown = chase ? 0.3 : 0.45
      brain.path = findPath(session.grid, input.x, input.z, goalX, goalZ)
      brain.cursor = 0
    }
    const path = brain.path
    if (path.length) {
      while (brain.cursor < path.length - 1 && Math.hypot(path[brain.cursor].x - input.x, path[brain.cursor].z - input.z) < session.grid.cell * 0.45) brain.cursor++
      const target = path[Math.min(brain.cursor, path.length - 1)]
      const dx = target.x - input.x
      const dz = target.z - input.z
      const len = Math.hypot(dx, dz)
      if (len > 1e-4) {
        const step = Math.min(len, speed * input.dt)
        const moved = propose(session.grid, input.x, input.z, input.x + (dx / len) * step, input.z + (dz / len) * step)
        if (moved.x !== input.x || moved.z !== input.z) brain.yaw = Math.atan2(-(moved.x - input.x), -(moved.z - input.z))
        input = { ...input, x: moved.x, z: moved.z }
      }
    }
  }
  return {
    x: input.x,
    y: stand(session.floors, input.x, input.z, input.ground(input.x, input.z), input.y),
    z: input.z,
    yaw: brain.yaw,
    caught,
  }
}
