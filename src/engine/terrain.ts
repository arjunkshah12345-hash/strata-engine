import * as THREE from 'three'

export type Terrain = number[]

const sides = 16, radius = 11, rings = 40
const angle = 2 * Math.PI / sides
const corners = Array.from({length:sides}, (_,index) => new THREE.Vector2(
  radius * Math.sin(index * angle), radius * Math.cos(index * angle)
))
const ringStart = (ring:number) => 1 + sides * (ring - 1) * ring / 2
const count = ringStart(rings + 1), coast = ringStart(rings)
const minHeight = -1, maxHeight = 12
const {clamp, smoothstep} = THREE.MathUtils

export function validTerrain(value:unknown):boolean {
  if(!Array.isArray(value) || value.length !== count)return false
  for(let index=0;index<count;index++){
    const offset = value[index]
    if(!Number.isFinite(offset) || offset < minHeight || offset > maxHeight || (index >= coast && offset !== 0))return false
  }
  return true
}

function vertex(side:number, ring:number, step:number){
  return ring === 0 ? 0 : ringStart(ring) + (side * ring + step) % (sides * ring)
}

export class TerrainSurface {
  private offsets:Terrain = new Array(count).fill(0)
  private readonly positions = new THREE.BufferAttribute(new Float32Array((count + sides * 4) * 3),3)
  private readonly colors = new THREE.BufferAttribute(new Float32Array(this.positions.array.length),3)
  private readonly grass = new Float32Array(count * 3)
  private readonly beach = new THREE.BufferAttribute(new Float32Array(count + sides * 4), 1)
  private readonly falloff = new Float32Array(count)
  private readonly neighbors = Array.from({length:count},()=>new Set<number>())
  readonly mesh = new THREE.Mesh(new THREE.BufferGeometry(),new THREE.MeshStandardMaterial({vertexColors:true,roughness:1}))

  constructor(){
    const indices:number[] = []
    const triangle = (first:number,second:number,third:number) => {
      indices.push(first,second,third)
      this.neighbors[first].add(second).add(third)
      this.neighbors[second].add(first).add(third)
      this.neighbors[third].add(first).add(second)
    }
    this.falloff[0] = 1
    for(let side=0;side<sides;side++){
      const start = corners[side], end = corners[(side+1)%sides]
      for(let ring=1;ring<=rings;ring++){
        for(let step=0;step<ring;step++){
          const outer = vertex(side,ring,step), inner = vertex(side,ring-1,step)
          const point = start.clone().lerp(end,step/ring).multiplyScalar(ring/rings)
          this.positions.setXYZ(outer,point.x,0,point.y)
          this.beach.setX(outer,smoothstep(Math.hypot(point.x,point.y),radius*.78,radius*.97))
          this.falloff[outer] = smoothstep(rings-ring,0,5)
          const next = vertex(side,ring,step+1)
          triangle(inner,outer,next)
          if(step+1 < ring)triangle(inner,next,vertex(side,ring-1,step+1))
        }
      }
      const base = count + side * 4
      for(const [index,point] of [start,end].entries()){
        this.positions.setXYZ(base+index,point.x,0,point.y)
        this.positions.setXYZ(base+index+2,point.x,-1.2,point.y)
        this.beach.setX(base+index,1)
        this.beach.setX(base+index+2,1)
        new THREE.Color('#83984a').toArray(this.colors.array,(base+index)*3)
        new THREE.Color('#72603e').toArray(this.colors.array,(base+index+2)*3)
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
      const distWorld=(distance/rings)*radius
      const seabed=-.76
      return seabed-smoothstep(radius*.96,radius*1.05,distWorld)*.14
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
    for(let index=0;index<coast;index++){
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
    const waterLine=-.38,sand=new THREE.Color('#c9b48a'),wetSand=new THREE.Color('#9f8a66'),deepSand=new THREE.Color('#6a7d84')
    const seabedAt=(dist:number)=>waterLine-.42-smoothstep(radius*.9,radius*1.08,dist)*.38
    for(let index=0;index<count;index++)this.positions.setY(index,this.offsets[index])
    for(let side=0;side<sides;side++){
      const base=count+side*4
      for(let corner=0;corner<2;corner++){
        const point=corner?corners[(side+1)%sides]:corners[side]
        const x=point.x,z=point.y
        const dist=Math.hypot(x,z)
        const insetX=x*(radius-.65)/radius,insetZ=z*(radius-.65)/radius
        const rimY=this.height(insetX,insetZ)
        const shoreT=smoothstep(radius*.84,radius*.99,dist)
        const topY=rimY*(1-shoreT*.35)+seabedAt(dist)*shoreT
        const push=1.08+shoreT*.12
        const bottomY=seabedAt(dist*push)
        this.positions.setXYZ(base+corner,x,topY,z)
        this.positions.setXYZ(base+corner+2,x*push,bottomY,z*push)
        this.beach.setX(base+corner,smoothstep(radius*.72,radius*.95,dist))
        this.beach.setX(base+corner+2,1)
        sand.toArray(this.colors.array,(base+corner)*3)
        wetSand.lerp(deepSand,shoreT*.55).toArray(this.colors.array,(base+corner+2)*3)
        wetSand.set('#9f8a66')
      }
    }
    this.positions.needsUpdate = true
    geometry.computeVertexNormals()
    geometry.computeBoundingBox()
    geometry.computeBoundingSphere()
    const normals = geometry.getAttribute('normal')
    const rock = new THREE.Color('#887d68'), soil = new THREE.Color('#746243'), tint = new THREE.Color()
    for(let index=0;index<count;index++){
      const elevation = this.offsets[index]
      const slope = 1-normals.getY(index)
      const dist=Math.hypot(this.positions.getX(index),this.positions.getZ(index))
      tint.fromArray(this.grass,index*3)
        .lerp(soil,smoothstep(-elevation,.15,.95))
        .lerp(rock,Math.max(smoothstep(slope,.09,.48),.65*smoothstep(elevation,3,9)))
        .lerp(sand,smoothstep(radius*.82,radius*.98,dist)*.85)
        .toArray(this.colors.array,index*3)
    }
    this.colors.needsUpdate = true
  }
}
