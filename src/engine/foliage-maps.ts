import * as THREE from 'three'

export const leafClusterCols = 4
export const leafClusterRows = 4

function canvasTexture(canvas: HTMLCanvasElement, color: boolean) {
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping
  texture.anisotropy = 8
  texture.generateMipmaps = true
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}

function hash(n: number) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

function leafFill(seed: number) {
  const hue = 68 + hash(seed) * 22
  const sat = 16 + hash(seed + 2.1) * 12
  const lit = 34 + hash(seed + 4.7) * 14
  return `hsl(${hue} ${sat}% ${lit}%)`
}

function drawLeaf(ctx: CanvasRenderingContext2D, x: number, y: number, length: number, width: number, rot: number, fill: string, vein: string) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(rot)
  ctx.beginPath()
  ctx.moveTo(0, -length * .5)
  ctx.bezierCurveTo(width, -length * .22, width * .92, length * .18, 0, length * .5)
  ctx.bezierCurveTo(-width * .92, length * .18, -width, -length * .22, 0, -length * .5)
  ctx.closePath()
  ctx.fillStyle = fill
  ctx.fill()
  ctx.strokeStyle = vein
  ctx.lineWidth = Math.max(1, width * .08)
  ctx.beginPath()
  ctx.moveTo(0, -length * .42)
  ctx.quadraticCurveTo(width * .04, 0, 0, length * .4)
  ctx.stroke()
  ctx.restore()
}

export function leafClusterRect(index: number): [number, number, number, number] {
  const count = leafClusterCols * leafClusterRows
  const slot = ((index % count) + count) % count
  const col = slot % leafClusterCols
  const row = Math.floor(slot / leafClusterCols)
  const padU = .012
  const padV = .01
  const u0 = col / leafClusterCols + padU
  const u1 = (col + 1) / leafClusterCols - padU
  const v1 = 1 - row / leafClusterRows - padV
  const v0 = 1 - (row + 1) / leafClusterRows + padV
  return [u0, v0, u1, v1]
}

export function leafClusterCount() {
  return leafClusterCols * leafClusterRows
}

let leafSpriteRects: [number, number, number, number][] = []
let leafAtlasWidth = 560
let leafAtlasHeight = 1024

export function leafSpriteRect(index: number): [number, number, number, number] {
  if (!leafSpriteRects.length) return leafClusterRect(index)
  const slot = ((index % leafSpriteRects.length) + leafSpriteRects.length) % leafSpriteRects.length
  return leafSpriteRects[slot]!
}

export function leafSpriteCount() {
  return leafSpriteRects.length || leafClusterCount()
}

export function leafAtlasAspect() {
  return leafAtlasWidth / Math.max(leafAtlasHeight, 1)
}

function extractLeafSprites(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const { width, height } = canvas
  leafAtlasWidth = width
  leafAtlasHeight = height
  const alpha = ctx.getImageData(0, 0, width, height).data
  const scale = 3
  const sw = Math.floor(width / scale)
  const sh = Math.floor(height / scale)
  const mask = new Uint8Array(sw * sh)
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      mask[y * sw + x] = alpha[((y * scale) * width + x * scale) * 4 + 3]! > 90 ? 1 : 0
    }
  }
  const eroded = new Uint8Array(sw * sh)
  for (let y = 1; y < sh - 1; y++) {
    for (let x = 1; x < sw - 1; x++) {
      const i = y * sw + x
      eroded[i] = mask[i] && mask[i - 1] && mask[i + 1] && mask[i - sw] && mask[i + sw] ? 1 : 0
    }
  }
  const seen = new Uint8Array(sw * sh)
  const rects: [number, number, number, number][] = []
  const stack: number[] = []
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const start = y * sw + x
      if (!eroded[start] || seen[start]) continue
      let minX = x, maxX = x, minY = y, maxY = y, count = 0
      stack.push(start)
      seen[start] = 1
      while (stack.length) {
        const i = stack.pop()!
        const cx = i % sw
        const cy = (i / sw) | 0
        count++
        if (cx < minX) minX = cx
        if (cx > maxX) maxX = cx
        if (cy < minY) minY = cy
        if (cy > maxY) maxY = cy
        const next = [i - 1, i + 1, i - sw, i + sw]
        for (const n of next) {
          if (n < 0 || n >= eroded.length || seen[n] || !eroded[n]) continue
          seen[n] = 1
          stack.push(n)
        }
      }
      if (count < 180) continue
      const pad = 4
      const x0 = Math.max(0, minX * scale - pad)
      const y0 = Math.max(0, minY * scale - pad)
      const x1 = Math.min(width, (maxX + 1) * scale + pad)
      const y1 = Math.min(height, (maxY + 1) * scale + pad)
      const rw = x1 - x0, rh = y1 - y0
      if (rw < 90 || rh < 70 || rw > 340 || rh > 340) continue
      const aspect = Math.max(rw, rh) / Math.max(1, Math.min(rw, rh))
      if (aspect < 1.05 || aspect > 1.85) continue
      rects.push([x0 / width, 1 - y1 / height, x1 / width, 1 - y0 / height])
    }
  }
  leafSpriteRects = rects
}

function olivePixels(image: ImageData) {
  const data = image.data
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3]! < 10) continue
    const r = data[i]!, g = data[i + 1]!, b = data[i + 2]!, a = data[i + 3]!
    const luma = r * .3 + g * .59 + b * .11
    const max = Math.max(r, g, b), min = Math.min(r, g, b)
    const sat = max <= 1 ? 0 : (max - min) / max
    if (a > 10 && luma > 210 && sat < .18) {
      data[i + 3] = 0
      continue
    }
    data[i] = Math.max(0, Math.min(255, r * .4 + luma * .34 + 28))
    data[i + 1] = Math.max(0, Math.min(255, g * .52 + luma * .3 + 24))
    data[i + 2] = Math.max(0, Math.min(255, b * .5 + luma * .2 + 16))
  }
}

export function oliveLeafAtlas(image: HTMLImageElement) {
  const canvas = document.createElement('canvas')
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('Could not recolor leaf atlas')
  ctx.drawImage(image, 0, 0)
  extractLeafSprites(canvas)
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height)
  olivePixels(pixels)
  ctx.putImageData(pixels, 0, 0)
  if (leafSpriteRects.length >= 4) return canvasTexture(canvas, true)
  return paintLeafClusterAtlas()
}

function paintPhotoLeafClusters(source: HTMLCanvasElement) {
  const size = 1024
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('Could not paint photo leaf clusters')
  ctx.clearRect(0, 0, size, size)
  const grid = 4
  const cell = size / grid
  const rects = leafSpriteRects.slice()
  for (let row = 0; row < grid; row++) {
    for (let col = 0; col < grid; col++) {
      const originX = col * cell
      const originY = row * cell
      const seed = row * 19.7 + col * 7.3 + 3
      const leaves = 22 + Math.floor(hash(seed) * 8)
      for (let i = 0; i < leaves; i++) {
        const n = seed + i * 13.17
        const rect = rects[Math.floor(hash(n) * rects.length)] ?? rects[0]!
        const sx = rect[0] * source.width
        const sy = (1 - rect[3]) * source.height
        const sw = Math.max(8, (rect[2] - rect[0]) * source.width)
        const sh = Math.max(8, (rect[3] - rect[1]) * source.height)
        const dw = cell * (.11 + hash(n + 2.2) * .12)
        const dh = dw * (sh / sw)
        const x = originX + cell * (.22 + hash(n) * .56)
        const y = originY + cell * (.22 + hash(n + 1.4) * .56)
        ctx.save()
        ctx.translate(x, y)
        ctx.rotate(hash(n + 4.8) * Math.PI * 2)
        ctx.drawImage(source, sx, sy, sw, sh, -dw * .5, -dh * .5, dw, dh)
        ctx.restore()
      }
    }
  }
  leafAtlasWidth = size
  leafAtlasHeight = size
  leafSpriteRects = []
  for (let row = 0; row < grid; row++) {
    for (let col = 0; col < grid; col++) {
      const pad = .02
      leafSpriteRects.push([
        col / grid + pad,
        1 - (row + 1) / grid + pad,
        (col + 1) / grid - pad,
        1 - row / grid - pad,
      ])
    }
  }
  return canvasTexture(canvas, true)
}

export function paintLeafClusterAtlas() {
  const size = 1024
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('Could not paint leaf clusters')
  ctx.clearRect(0, 0, size, size)
  const grid = 4
  const cell = size / grid
  for (let row = 0; row < grid; row++) {
    for (let col = 0; col < grid; col++) {
      const originX = col * cell
      const originY = row * cell
      const seed = row * 19.7 + col * 7.3 + 3
      const leaves = 11 + Math.floor(hash(seed) * 6)
      for (let i = 0; i < leaves; i++) {
        const n = seed + i * 13.17
        const x = originX + cell * (.22 + hash(n) * .56)
        const y = originY + cell * (.22 + hash(n + 1.4) * .56)
        const length = cell * (.22 + hash(n + 2.2) * .2)
        const width = length * (.34 + hash(n + 3.1) * .16)
        const rot = hash(n + 4.8) * Math.PI * 2
        drawLeaf(ctx, x, y, length, width, rot, leafFill(n), `hsla(${70 + hash(n) * 20} 18% 18% / 0.55)`)
      }
    }
  }
  leafAtlasWidth = size
  leafAtlasHeight = size
  leafSpriteRects = []
  for (let row = 0; row < grid; row++) {
    for (let col = 0; col < grid; col++) {
      const pad = .02
      leafSpriteRects.push([
        col / grid + pad,
        1 - (row + 1) / grid + pad,
        (col + 1) / grid - pad,
        1 - row / grid - pad,
      ])
    }
  }
  return canvasTexture(canvas, true)
}

export function paintGrassClump() {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('Could not paint grass clumps')
  ctx.clearRect(0, 0, 128, 256)
  const blades = 11
  for (let i = 0; i < blades; i++) {
    const n = i * 9.13 + 1.7
    const base = 18 + hash(n) * 92
    const tipX = base + (hash(n + 1) - .5) * 46
    const tipY = 8 + hash(n + 2) * 36
    const width = 3.2 + hash(n + 3) * 3.4
    const hue = 74 + hash(n + 4) * 16
    const sat = 20 + hash(n + 5) * 10
    const lit = 32 + hash(n + 6) * 12
    ctx.fillStyle = `hsl(${hue} ${sat}% ${lit}%)`
    ctx.beginPath()
    ctx.moveTo(base - width, 252)
    ctx.quadraticCurveTo(base - width * .4, 140, tipX, tipY)
    ctx.quadraticCurveTo(base + width * .55, 138, base + width, 252)
    ctx.closePath()
    ctx.fill()
  }
  return canvasTexture(canvas, true)
}

export function paintGroundCover() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('Could not paint ground cover')
  ctx.clearRect(0, 0, 256, 256)
  for (let i = 0; i < 18; i++) {
    const n = i * 11.3 + 5
    const x = 40 + hash(n) * 176
    const y = 48 + hash(n + 1) * 160
    const length = 28 + hash(n + 2) * 26
    const width = length * (.38 + hash(n + 3) * .14)
    drawLeaf(ctx, x, y, length, width, hash(n + 4) * Math.PI * 2, leafFill(n + 8), 'hsla(78 16% 16% / 0.5)')
  }
  return canvasTexture(canvas, true)
}

export const foliageKeepNormalsGlsl = `#include <normal_fragment_begin>
#ifdef DOUBLE_SIDED
	normal *= faceDirection;
#endif
`

export const foliageDesaturateGlsl = `#include <color_fragment>
float strataFoliageLuma = dot( diffuseColor.rgb, vec3( 0.299, 0.587, 0.114 ) );
diffuseColor.rgb = mix( vec3( strataFoliageLuma ), diffuseColor.rgb, 0.5 );
diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.34, 0.42, 0.24 ), 0.1 );
`

export function foliageBacklightGlsl(amount: number) {
  return `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
	vec3 strataFoliageL = directionalLights[ 0 ].direction;
	vec3 strataFoliageV = normalize( vViewPosition );
	float strataTrans = pow( clamp( dot( strataFoliageV, - strataFoliageL ), 0.0, 1.0 ), 1.45 );
	float strataWrap = clamp( dot( normal, strataFoliageL ) * 0.5 + 0.5, 0.0, 1.0 );
	reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[ 0 ].color * strataTrans * ${amount.toFixed(3)};
	reflectedLight.indirectDiffuse += diffuseColor.rgb * strataWrap * 0.07;
#endif
`
}
