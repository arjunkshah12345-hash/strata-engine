import * as THREE from 'three'

export type Terrain = number[]

const sides = 16, radius = 11, rings = 40
const angle = 2 * Math.PI / sides
const corners = Array.from({length:sides}, (_,index) => new THREE.Vector2(
  radius * Math.sin(index * angle), radius * Math.cos(index * angle)
))
const ringStart = (ring:number) => 1 + sides * (ring - 1) * ring / 2
const count = ringStart(rings + 1), coast = ringStart(rings)
const coastCount = count - coast
const skirtRings = 6
const extra = coastCount * skirtRings
const minHeight = -6.4, maxHeight = 12
const waterY = -1.35
const {clamp, smoothstep} = THREE.MathUtils

export function validTerrain(value:unknown):boolean {
  if(!Array.isArray(value) || value.length !== count)return false
  for(let index=0;index<count;index++){
    const offset = value[index]
    if(!Number.isFinite(offset) || offset < minHeight || offset > maxHeight)return false
  }
  return true
}

function vertex(side:number, ring:number, step:number){
  return ring === 0 ? 0 : ringStart(ring) + (side * ring + step) % (sides * ring)
}

export class TerrainSurface {
  private offsets:Terrain = new Array(count).fill(0)
  private readonly positions = new THREE.BufferAttribute(new Float32Array((count + extra) * 3),3)
  private readonly colors = new THREE.BufferAttribute(new Float32Array(this.positions.array.length),3)
  private readonly grass = new Float32Array(count * 3)
  private readonly beach = new THREE.BufferAttribute(new Float32Array(count + extra), 1)
  private readonly falloff = new Float32Array(count)
  private readonly neighbors = Array.from({length:count},()=>new Set<number>())
  readonly mesh = new THREE.Mesh(new THREE.BufferGeometry(),new THREE.MeshStandardMaterial({vertexColors:true,roughness:1}))

  constructor(){
    const indices:number[] = []
    const triangle = (first:number,second:number,third:number) => {
      indices.push(first,second,third)
      if(first<count&&second<count&&third<count){
        this.neighbors[first].add(second).add(third)
        this.neighbors[second].add(first).add(third)
        this.neighbors[third].add(first).add(second)
      }
    }
    this.falloff[0] = 1
    for(let side=0;side<sides;side++){
      const start = corners[side], end = corners[(side+1)%sides]
      for(let ring=1;ring<=rings;ring++){
        for(let step=0;step<ring;step++){
          const outer = vertex(side,ring,step), inner = vertex(side,ring-1,step)
          const point = start.clone().lerp(end,step/ring).multiplyScalar(ring/rings)
          this.positions.setXYZ(outer,point.x,0,point.y)
          this.beach.setX(outer,0)
          this.falloff[outer] = smoothstep(rings-ring,0,5)
          const next = vertex(side,ring,step+1)
          triangle(inner,outer,next)
          if(step+1 < ring)triangle(inner,next,vertex(side,ring-1,step+1))
        }
      }
    }
    for(let ring=0;ring<skirtRings;ring++){
      const base = count + ring * coastCount
      for(let index=0;index<coastCount;index++){
        const coastIndex = coast + index
        const x = this.positions.getX(coastIndex), z = this.positions.getZ(coastIndex)
        const dist = Math.hypot(x,z) || 1
        const angle = Math.atan2(x,z)
        const wobble = 1 + .03*Math.sin(angle*2.6+ring*.4) + .018*Math.cos(angle*5.1-ring*.5)
        const grow = (1.02 + ring * 0.046) * wobble
        this.positions.setXYZ(base+index, x/dist*radius*grow, waterY-.55, z/dist*radius*grow)
        this.beach.setX(base+index,1)
        const next = (index+1)%coastCount
        const inner = ring===0 ? coastIndex : count+(ring-1)*coastCount+index
        const innerNext = ring===0 ? coast+next : count+(ring-1)*coastCount+next
        triangle(inner, base+index, base+next)
        triangle(inner, base+next, innerNext)
      }
    }

    const meadow = new THREE.Color('#799e50'), sunlit = new THREE.Color('#afbd60')
    const dry = new THREE.Color('#bdad69'), tint = new THREE.Color()
    for(let index=0;index<count;index++){
      const x = this.positions.getX(index), z = this.positions.getZ(index)
      const patch = Math.sin(x*.87+Math.sin(z*1.2))*Math.cos(z*.65-x*.32)
      const detail = Math.sin(x*3.7+z*2.3)*Math.sin(z*4.1-x*1.6)
      tint.copy(meadow).lerp(sunlit,.5+.32*patch+.14*detail)
        .lerp(dry,.55*(1-this.falloff[index])).toArray(this.grass,index*3)
    }
    const geometry = this.mesh.geometry
    geometry.setIndex(indices)
    geometry.setAttribute('position',this.positions.setUsage(THREE.DynamicDrawUsage))
    geometry.setAttribute('color',this.colors.setUsage(THREE.DynamicDrawUsage))
    geometry.setAttribute('coastMask',this.beach)
    this.mesh.castShadow = this.mesh.receiveShadow = true
    this.refresh()
  }

  set(data:Terrain|undefined):void {
    this.offsets = data && validTerrain(data) ? data.slice() : new Array(count).fill(0)
    this.refresh()
  }

  height(x:number,z:number):number {
    if(!Number.isFinite(x) || !Number.isFinite(z) || Math.hypot(x,z)>radius+1e-6)return -100
    const side = (Math.floor(Math.atan2(x,z)/angle)+sides)%sides
    const start = corners[side], end = corners[(side+1)%sides]
    const scale = rings / (radius * radius * Math.sin(angle))
    const along = Math.max(0,(end.x*z-end.y*x)*scale)
    const across = Math.max(0,(start.y*x-start.x*z)*scale)
    const distance = along + across
    if(distance > rings+1e-5)return -100
    if(distance >= rings-1e-5){
      const step = Math.min(rings-1e-6, across)
      const i0 = Math.floor(step), frac = step-i0
      const a = this.offsets[vertex(side,rings,i0)]
      const b = this.offsets[vertex(side,rings,i0+1)]
      return a*(1-frac)+b*frac
    }
    const ring = Math.floor(distance), step = Math.floor(across)
    const radial = distance-ring, lateral = across-step
    const inner = this.offsets[vertex(side,ring,step)]
    const next = this.offsets[vertex(side,ring+1,step+1)]
    if(lateral <= radial){
      const outer = this.offsets[vertex(side,ring+1,step)]
      return inner*(1-radial) + outer*(radial-lateral) + next*lateral
    }
    const adjacent = this.offsets[vertex(side,ring,step+1)]
    return inner*(1-lateral) + adjacent*(lateral-radial) + next*radial
  }

  sculpt(x:number,z:number,radius:number,strength:number,mode:'raise'|'lower'|'smooth'|'flatten',target:number):Terrain {
    if(![x,z,radius,strength].every(Number.isFinite) || radius<=0 || strength<=0 ||
      (mode==='flatten' && !Number.isFinite(target)))return this.offsets
    const previous = this.offsets, updated = previous.slice()
    let changed = false
    for(let index=0;index<coast;index++){
      const dx = this.positions.getX(index)-x, dz = this.positions.getZ(index)-z
      const squared = dx*dx + dz*dz
      if(squared >= radius*radius)continue
      const influence = (1-smoothstep(Math.sqrt(squared)/radius,0,1))*this.falloff[index]
      const current = previous[index]
      let value:number
      if(mode==='raise' || mode==='lower'){
        value = current + (mode==='raise' ? strength : -strength)*influence
      }else{
        let goal = clamp(target,minHeight,maxHeight)
        if(mode==='smooth'){
          let sum = 0
          for(const neighbor of this.neighbors[index])sum += previous[neighbor]
          goal = sum / this.neighbors[index].size
        }
        value = current + (goal-current)*Math.min(1,strength)*influence
      }
      updated[index] = clamp(value,minHeight,maxHeight)
      if(updated[index] !== current)changed = true
    }
    if(changed){
      this.offsets = updated
      this.refresh()
    }
    return this.offsets.slice()
  }

  read():Terrain {
    return this.offsets.slice()
  }

  fromHeightField(sample:(x:number,z:number)=>number):Terrain {
    for(let index=0;index<count;index++){
      const x=this.positions.getX(index), z=this.positions.getZ(index)
      this.offsets[index]=clamp(sample(x,z),minHeight,maxHeight)
    }
    this.refresh()
    return this.read()
  }

  sampleHeight(x:number,z:number):number {
    return this.height(x,z)
  }

  private refresh(){
    const geometry = this.mesh.geometry
    const sand=new THREE.Color('#b79a6c'),wetSand=new THREE.Color('#5c5346'),deep=new THREE.Color('#0a4554')
    for(let index=0;index<count;index++){
      this.positions.setY(index,this.offsets[index])
      const elevation=this.offsets[index]
      this.beach.setX(index,(1-smoothstep(elevation,waterY+.22,-.18))*smoothstep(elevation,waterY-.72,waterY+.18))
    }
    for(let ring=0;ring<skirtRings;ring++){
      const base=count+ring*coastCount
      for(let index=0;index<coastCount;index++){
        const coastIndex=coast+index
        const x=this.positions.getX(coastIndex), z=this.positions.getZ(coastIndex)
        const dist=Math.hypot(x,z)||1
        const angle=Math.atan2(x,z)
        const wobble=1+.03*Math.sin(angle*2.6+ring*.4)+.018*Math.cos(angle*5.1-ring*.5)
        const grow=(1.04+ring*0.072)*wobble
        const coastY=this.offsets[coastIndex]
        const t=(ring+1)/skirtRings
        const floor=Math.min(coastY, waterY-.35)-t*1.55
        const y=Math.min(coastY-.12-t*.85, floor)
        this.positions.setXYZ(base+index,x/dist*radius*grow,y,z/dist*radius*grow)
        this.beach.setX(base+index,1)
        deep.toArray(this.colors.array,(base+index)*3)
      }
    }
    this.positions.needsUpdate = true
    this.beach.needsUpdate = true
    geometry.computeVertexNormals()
    geometry.computeBoundingBox()
    geometry.computeBoundingSphere()
    const normals = geometry.getAttribute('normal')
    const rock = new THREE.Color('#887d68'), soil = new THREE.Color('#746243'), tint = new THREE.Color()
    for(let index=0;index<count;index++){
      const elevation = this.offsets[index]
      const slope = 1-normals.getY(index)
      tint.fromArray(this.grass,index*3)
        .lerp(soil,smoothstep(-elevation,.15,.95))
        .lerp(rock,Math.max(smoothstep(slope,.09,.48),.65*smoothstep(elevation,3,9)))
        .lerp(sand,(1-smoothstep(elevation,waterY+.28,-.08))*.92)
        .lerp(wetSand,1-smoothstep(elevation,waterY-.12,waterY+.16))
        .lerp(deep,1-smoothstep(elevation,waterY-1.05,waterY-.08))
        .toArray(this.colors.array,index*3)
    }
    this.colors.needsUpdate = true
  }
}
