import * as THREE from 'three'
import { strataSunColorUniform, strataSunDirectionUniform, strataWindTime } from './sun-sync'

export type PbrMaps = {color:THREE.Texture,normal:THREE.Texture,roughness:THREE.Texture}

const loader=new THREE.TextureLoader()
const sets=new Map<string,PbrMaps>()
const inflight=new Map<string,Promise<PbrMaps>>()

function wireTexture(texture:THREE.Texture,color:boolean){
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping
  texture.anisotropy=8
  texture.colorSpace=color?THREE.SRGBColorSpace:THREE.NoColorSpace
  return texture
}

function wait(texture:THREE.Texture){
  return new Promise<void>((resolve,reject)=>{
    const check=()=>{
      const image=texture.image as HTMLImageElement|HTMLCanvasElement|undefined
      if(!image){setTimeout(check,16);return}
      if(typeof HTMLImageElement!=='undefined'&&image instanceof HTMLImageElement){
        if(image.complete&&image.naturalWidth){resolve();return}
        image.addEventListener('load',()=>resolve(),{once:true})
        image.addEventListener('error',()=>reject(new Error('PBR texture failed')),{once:true})
        return
      }
      resolve()
    }
    check()
  })
}

export function pbrTerrainBase(layer:'grass'|'dirt'|'rock'){return `/assets/pbr/terrain/${layer}`}

export async function loadPbrSet(base:string){
  const cached=sets.get(base)
  if(cached)return cached
  const pending=inflight.get(base)
  if(pending)return pending
  const job=(async()=>{
    const maps:PbrMaps={
      color:wireTexture(loader.load(`${base}/color.jpg`),true),
      normal:wireTexture(loader.load(`${base}/normal.jpg`),false),
      roughness:wireTexture(loader.load(`${base}/roughness.jpg`),false),
    }
    await Promise.all([wait(maps.color),wait(maps.normal),wait(maps.roughness)])
    sets.set(base,maps)
    return maps
  })().finally(()=>inflight.delete(base))
  inflight.set(base,job)
  return job
}

export async function prepareValleyPbr(){
  await Promise.all([
    loadPbrSet(pbrTerrainBase('grass')),
    loadPbrSet(pbrTerrainBase('dirt')),
    loadPbrSet(pbrTerrainBase('rock')),
    loadPbrSet('/assets/pbr/stone'),
  ])
  const stone=valleyStoneMaterial()
  const tri=valleyTriplanarStoneMaterial()
  const maps=[stone.map,stone.normalMap,stone.roughnessMap,tri.map,tri.normalMap,tri.roughnessMap,valleyBackdropMountainMaterial(0).map,valleyBackdropMountainMaterial(1).map,valleySculptedRockMaterial().map,kenneyColormapTexture(),foliageAlphaTexture()].filter((tex):tex is THREE.Texture=>!!tex)
  await Promise.all(maps.map(wait))
  const { prepareTreeAssets } = await import('./trees')
  await prepareTreeAssets()
}

let stoneMaterial:THREE.MeshStandardMaterial|undefined
export function valleyStoneMaterial(){
  if(stoneMaterial)return stoneMaterial
  const base='/assets/pbr/stone'
  stoneMaterial=new THREE.MeshStandardMaterial({
    color:'#ffffff',
    map:wireTexture(loader.load(`${base}/color.jpg`),true),
    normalMap:wireTexture(loader.load(`${base}/normal.jpg`),false),
    roughnessMap:wireTexture(loader.load(`${base}/roughness.jpg`),false),
    metalness:0,
    roughness:1,
    envMapIntensity:.95,
  })
  stoneMaterial.normalScale=new THREE.Vector2(1.15,1.15)
  return stoneMaterial
}

let triplanarStone:THREE.MeshStandardMaterial|undefined
function installTriplanar(material:THREE.MeshStandardMaterial,scale=.34){
  material.onBeforeCompile=shader=>{
    shader.uniforms.strataTriScale={value:scale}
    shader.vertexShader=`varying vec3 vStrataTriWorld;
varying vec3 vStrataTriNormal;
`+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
vStrataTriWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
vStrataTriNormal = normalize( mat3( modelMatrix ) * objectNormal );`)
    shader.fragmentShader=`uniform float strataTriScale;
varying vec3 vStrataTriWorld;
varying vec3 vStrataTriNormal;
vec3 strataTriSample( sampler2D tex, vec3 world, vec3 normal, float texScale ) {
  vec3 blend = pow( abs( normalize( normal ) ), vec3( 4.0 ) );
  blend /= max( dot( blend, vec3( 1.0 ) ), 0.0001 );
  vec2 uvx = world.zy * texScale;
  vec2 uvy = world.xz * texScale;
  vec2 uvz = world.xy * texScale;
  return texture2D( tex, uvx ).rgb * blend.x + texture2D( tex, uvy ).rgb * blend.y + texture2D( tex, uvz ).rgb * blend.z;
}
`+shader.fragmentShader.replace('#include <map_fragment>',`#ifdef USE_MAP
  diffuseColor.rgb *= strataTriSample( map, vStrataTriWorld, vStrataTriNormal, strataTriScale );
#endif`)
      .replace('#include <normalmap_fragment>',`#include <normalmap_fragment>
#ifdef USE_NORMALMAP
  vec3 tx = texture2D( normalMap, vStrataTriWorld.zy * strataTriScale ).xyz * 2.0 - 1.0;
  vec3 ty = texture2D( normalMap, vStrataTriWorld.xz * strataTriScale ).xyz * 2.0 - 1.0;
  vec3 tz = texture2D( normalMap, vStrataTriWorld.xy * strataTriScale ).xyz * 2.0 - 1.0;
  vec3 tn = normalize( tx + ty + tz );
  normal = normalize( mat3( viewMatrix ) * ( normalize( vStrataTriNormal ) + tn * 0.35 ) );
#endif`)
      .replace('#include <roughnessmap_fragment>',`float roughnessFactor = roughness;
#ifdef USE_ROUGHNESSMAP
  float rx = texture2D( roughnessMap, vStrataTriWorld.zy * strataTriScale ).r;
  float ry = texture2D( roughnessMap, vStrataTriWorld.xz * strataTriScale ).r;
  float rz = texture2D( roughnessMap, vStrataTriWorld.xy * strataTriScale ).r;
  roughnessFactor = clamp( ( rx + ry + rz ) / 3.0, 0.55, 1.0 );
#endif`)
  }
}

export function valleyTriplanarStoneMaterial(){
  if(triplanarStone)return triplanarStone
  const base=valleyStoneMaterial().clone()
  base.envMapIntensity=.9
  installTriplanar(base,.36)
  triplanarStone=base
  return triplanarStone
}

const backdropMaterials:THREE.MeshStandardMaterial[]=[]

function installBackdropAerial(material:THREE.MeshStandardMaterial,scale:number,highlight:string,shadow:string){
  material.color.set('#b7bcc0')
  material.metalness=0
  material.roughness=1
  material.envMapIntensity=.42
  material.fog=true
  installTriplanar(material,scale)
  const tri=material.onBeforeCompile?.bind(material)
  material.onBeforeCompile=(shader,renderer)=>{
    tri?.(shader,renderer)
    shader.uniforms.strataSunDirection=strataSunDirectionUniform
    shader.uniforms.strataSunColor=strataSunColorUniform
    shader.fragmentShader=shader.fragmentShader.replace(
      'diffuseColor.rgb *= strataTriSample( map, vStrataTriWorld, vStrataTriNormal, strataTriScale );',
      `vec3 strataTex = strataTriSample( map, vStrataTriWorld, vStrataTriNormal, strataTriScale );
float strataLuma = dot( strataTex, vec3( 0.299, 0.587, 0.114 ) );
float strataSlope = 1.0 - clamp( normalize( vStrataTriNormal ).y, 0.0, 1.0 );
float strataElev = vStrataTriWorld.y;
vec3 strataRock = mix( vec3( 0.34, 0.35, 0.36 ), vec3( 0.48, 0.49, 0.50 ), clamp( strataLuma * 0.85 + strataSlope * 0.18, 0.0, 1.0 ) );
strataRock = mix( strataRock, vec3( 0.28, 0.29, 0.30 ), strataSlope * 0.38 );
float strataGrassW = ( 1.0 - smoothstep( 0.16, 0.50, strataSlope ) ) * smoothstep( -0.15, 0.7, strataElev ) * ( 1.0 - smoothstep( 6.4, 9.6, strataElev ) );
float strataSnowW = smoothstep( 13.2, 16.6, strataElev ) * ( 1.0 - smoothstep( 0.34, 0.74, strataSlope ) );
strataSnowW = max( strataSnowW, smoothstep( 16.4, 20.2, strataElev ) * 0.62 );
strataSnowW *= 0.7 + 0.3 * strataLuma;
strataGrassW = clamp( strataGrassW * ( 1.0 - strataSnowW ), 0.0, 1.0 );
vec3 strataGrass = vec3( 0.16, 0.32, 0.13 );
vec3 strataSnow = vec3( 0.88, 0.91, 0.95 );
diffuseColor.rgb = strataRock;
diffuseColor.rgb = mix( diffuseColor.rgb, strataGrass, clamp( strataGrassW, 0.0, 1.0 ) * 0.88 );
diffuseColor.rgb = mix( diffuseColor.rgb, strataSnow, clamp( strataSnowW, 0.0, 1.0 ) );
float strataWet = 1.0 - smoothstep( -1.55, -0.55, strataElev );
diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.18, 0.24, 0.26 ), strataWet * 0.55 );`,
    ).replace(
      '#include <opaque_fragment>',
      `#ifdef OPAQUE
diffuseColor.a = 1.0;
#endif
#ifdef USE_TRANSMISSION
diffuseColor.a *= material.transmissionAlpha;
#endif
vec3 strataHi = ${highlight};
vec3 strataLo = ${shadow};
float strataMacro = sin( vStrataTriWorld.x * 0.05 + vStrataTriWorld.z * 0.06 ) * 0.5 + 0.5;
vec3 strataTint = mix( strataLo, strataHi, strataMacro );
float strataAerialRange = length( vStrataTriWorld - cameraPosition );
float strataAerial = smoothstep( 110.0, 230.0, strataAerialRange );
vec3 strataLit = outgoingLight * mix( vec3( 1.0 ), strataTint, 0.18 ) * 0.98;
vec3 strataGray = vec3( dot( strataLit, vec3( 0.299, 0.587, 0.114 ) ) );
strataLit = mix( strataLit, strataGray, strataAerial * 0.12 );
vec3 strataSky = vec3( 0.50, 0.62, 0.74 );
#ifdef USE_FOG
strataLit = mix( strataLit, strataSky, strataAerial * 0.12 );
#endif
float strataRim = pow( max( dot( normalize( vStrataTriNormal ), normalize( -strataSunDirection ) ), 0.0 ), 3.6 );
strataLit += strataSunColor * strataRim * ( 1.0 - strataAerial * 0.92 ) * 0.07;
gl_FragColor = vec4( strataLit, diffuseColor.a );`,
    )
  }
  material.customProgramCacheKey=()=>`strata-backdrop-v38b-${highlight}-${shadow}-${scale}`
}

function valleyBackdropRockSource(){
  const base=pbrTerrainBase('rock')
  const material=new THREE.MeshStandardMaterial({
    color:'#c4c8cb',
    map:wireTexture(loader.load(`${base}/color.jpg`),true),
    normalMap:wireTexture(loader.load(`${base}/normal.jpg`),false),
    roughnessMap:wireTexture(loader.load(`${base}/roughness.jpg`),false),
    metalness:0,
    roughness:1,
    envMapIntensity:.55,
  })
  material.normalScale=new THREE.Vector2(1.05,1.05)
  return material
}

/** Distant sky-ring mountains: triplanar rock read, desaturated aerial fade (not flat tint blobs). */
export function valleyBackdropMountainMaterial(variant:0|1=0){
  const cached=backdropMaterials[variant]
  if(cached&&cached.userData.strataBackdrop==='v38b')return cached
  const base=valleyBackdropRockSource()
  const tints=variant===0
    ? ['vec3(0.58, 0.60, 0.62)', 'vec3(0.34, 0.38, 0.40)'] as const
    : ['vec3(0.54, 0.57, 0.58)', 'vec3(0.32, 0.36, 0.38)'] as const
  installBackdropAerial(base,.28,tints[0],tints[1])
  base.userData.strataBackdrop='v38b'
  backdropMaterials[variant]=base
  return base
}

let woodMaterial:THREE.MeshStandardMaterial|undefined
export function valleyWoodMaterial(){
  if(woodMaterial)return woodMaterial
  const base='/assets/pbr/wood'
  woodMaterial=new THREE.MeshStandardMaterial({
    color:'#fff6ea',
    map:wireTexture(loader.load(`${base}/color.jpg`),true),
    normalMap:wireTexture(loader.load(`${base}/normal.jpg`),false),
    roughnessMap:wireTexture(loader.load(`${base}/roughness.jpg`),false),
    metalness:0,
    roughness:1,
    envMapIntensity:.82,
  })
  woodMaterial.normalScale=new THREE.Vector2(.65,.65)
  return woodMaterial
}

let pathStoneMaterial:THREE.MeshStandardMaterial|undefined
export function valleyPathStoneMaterial(){
  if(pathStoneMaterial)return pathStoneMaterial
  const base=pbrTerrainBase('rock')
  pathStoneMaterial=new THREE.MeshStandardMaterial({
    color:'#f2ece4',
    map:wireTexture(loader.load(`${base}/color.jpg`),true),
    normalMap:wireTexture(loader.load(`${base}/normal.jpg`),false),
    roughnessMap:wireTexture(loader.load(`${base}/roughness.jpg`),false),
    metalness:0,
    roughness:1,
    envMapIntensity:.88,
  })
  pathStoneMaterial.normalScale=new THREE.Vector2(.85,.85)
  return pathStoneMaterial
}

let sculptedRockMaterial:THREE.MeshStandardMaterial|undefined
export function valleySculptedRockMaterial(){
  if(sculptedRockMaterial)return sculptedRockMaterial
  const base=valleyPathStoneMaterial().clone()
  base.color.set('#c5c2bb')
  base.envMapIntensity=.72
  base.normalScale=new THREE.Vector2(1.7,1.7)
  installTriplanar(base,.92)
  const tri=base.onBeforeCompile?.bind(base)
  base.onBeforeCompile=(shader,renderer)=>{
    tri?.(shader,renderer)
    shader.fragmentShader=shader.fragmentShader.replace(
      'diffuseColor.rgb *= strataTriSample( map, vStrataTriWorld, vStrataTriNormal, strataTriScale );',
      `vec3 strataTex = strataTriSample( map, vStrataTriWorld, vStrataTriNormal, strataTriScale );
float strataLuma = dot( strataTex, vec3( 0.299, 0.587, 0.114 ) );
vec3 strataGrey = vec3( strataLuma );
diffuseColor.rgb *= mix( strataGrey, strataTex, 0.34 ) * vec3( 0.94, 0.95, 0.96 );`,
    )
  }
  base.customProgramCacheKey=()=>'strata-sculpted-rock-v38'
  sculptedRockMaterial=base
  return sculptedRockMaterial
}

let kenneyColormap:THREE.Texture|undefined
function kenneyColormapTexture(){
  if(kenneyColormap)return kenneyColormap
  kenneyColormap=wireTexture(loader.load('/assets/nature_colormap.png'),true)
  kenneyColormap.magFilter=THREE.NearestFilter
  kenneyColormap.minFilter=THREE.LinearMipmapLinearFilter
  return kenneyColormap
}

let foliageAlpha:THREE.Texture|undefined
function foliageAlphaTexture(){
  if(foliageAlpha)return foliageAlpha
  const canvas=document.createElement('canvas')
  canvas.width=64;canvas.height=64
  const ctx=canvas.getContext('2d')!
  ctx.clearRect(0,0,64,64)
  ctx.fillStyle='#fff'
  for(let row=0;row<6;row++){
  for(let col=0;col<4;col++){
    const x=8+col*14+(row%2)*4, y=4+row*10
    ctx.beginPath()
    ctx.moveTo(x,y+9)
    ctx.quadraticCurveTo(x+5,y,x+3,y)
    ctx.quadraticCurveTo(x,y-7,x+5,y)
    ctx.fill()
  }}
  foliageAlpha=new THREE.CanvasTexture(canvas)
  foliageAlpha.wrapS=foliageAlpha.wrapT=THREE.RepeatWrapping
  foliageAlpha.colorSpace=THREE.NoColorSpace
  foliageAlpha.needsUpdate=true
  return foliageAlpha
}

const foliageNames=/grass|leaf|leaves|green|flower|plant|bush|fern/i
const barkNames=/wood|bark|dirt|stone|rock|white|black|brown|trunk|birch/i

function ensurePlanarUvs(geometry:THREE.BufferGeometry){
  if(geometry.getAttribute('uv'))return
  const position=geometry.getAttribute('position')
  const uvs=new Float32Array(position.count*2)
  for(let index=0;index<position.count;index++){
    uvs[index*2]=position.getX(index)*.32+position.getZ(index)*.14
    uvs[index*2+1]=position.getY(index)*.26
  }
  geometry.setAttribute('uv',new THREE.BufferAttribute(uvs,2))
}

function stripMaterialMaps(material:THREE.MeshStandardMaterial){
  material.map=null
  material.normalMap=null
  material.roughnessMap=null
  material.metalnessMap=null
  material.aoMap=null
  material.emissiveMap=null
  material.alphaMap=null
  material.transparent=false
  material.alphaTest=0
}

function knightMaterialSource(material:THREE.Material){
  if(material instanceof THREE.MeshStandardMaterial)return material
  if(material instanceof THREE.MeshPhysicalMaterial){
    const standard=new THREE.MeshStandardMaterial()
    standard.name=material.name
    standard.color.copy(material.color)
    standard.metalness=material.metalness
    standard.roughness=material.roughness
    standard.envMapIntensity=material.envMapIntensity
    return standard
  }
  return null
}

function knightCanvasTexture(paint:(ctx:CanvasRenderingContext2D,size:number)=>void,color:boolean){
  const size=256
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=size
  const ctx=canvas.getContext('2d')!
  paint(ctx,size)
  const texture=new THREE.CanvasTexture(canvas)
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping
  texture.anisotropy=8
  texture.colorSpace=color?THREE.SRGBColorSpace:THREE.NoColorSpace
  texture.needsUpdate=true
  return texture
}

let knightSteelMaps:{color:THREE.Texture,roughness:THREE.Texture}|undefined
let knightLeatherMaps:{color:THREE.Texture,roughness:THREE.Texture}|undefined
let knightClothMaps:{color:THREE.Texture,roughness:THREE.Texture}|undefined

function knightSteelTextures(){
  if(knightSteelMaps)return knightSteelMaps
  knightSteelMaps={
    color:knightCanvasTexture((ctx,size)=>{
      ctx.fillStyle='#2a3138'
      ctx.fillRect(0,0,size,size)
      for(let i=0;i<4200;i++){
        const x=Math.random()*size,y=Math.random()*size
        const shade=38+Math.random()*28
        ctx.fillStyle=`rgba(${shade+6},${shade+10},${shade+16},${.18+Math.random()*.22})`
        ctx.fillRect(x,y,1.2,1.2)
      }
      ctx.strokeStyle='rgba(18,22,28,.28)'
      ctx.lineWidth=1
      for(let i=0;i<18;i++){
        ctx.beginPath()
        ctx.moveTo(Math.random()*size,Math.random()*size)
        ctx.lineTo(Math.random()*size,Math.random()*size)
        ctx.stroke()
      }
    },true),
    roughness:knightCanvasTexture((ctx,size)=>{
      ctx.fillStyle='#6a6a6a'
      ctx.fillRect(0,0,size,size)
      for(let i=0;i<2800;i++){
        const v=90+Math.random()*70
        ctx.fillStyle=`rgb(${v},${v},${v})`
        ctx.fillRect(Math.random()*size,Math.random()*size,2,2)
      }
    },false),
  }
  return knightSteelMaps
}

function knightLeatherTextures(){
  if(knightLeatherMaps)return knightLeatherMaps
  knightLeatherMaps={
    color:knightCanvasTexture((ctx,size)=>{
      ctx.fillStyle='#3a2416'
      ctx.fillRect(0,0,size,size)
      for(let i=0;i<3600;i++){
        const x=Math.random()*size,y=Math.random()*size
        ctx.fillStyle=`rgba(${48+Math.random()*36},${28+Math.random()*18},${14+Math.random()*10},${.22+Math.random()*.3})`
        ctx.fillRect(x,y,1.6,1.1)
      }
    },true),
    roughness:knightCanvasTexture((ctx,size)=>{
      ctx.fillStyle='#c4b49a'
      ctx.fillRect(0,0,size,size)
    },false),
  }
  return knightLeatherMaps
}

function knightClothTextures(){
  if(knightClothMaps)return knightClothMaps
  knightClothMaps={
    color:knightCanvasTexture((ctx,size)=>{
      ctx.fillStyle='#243044'
      ctx.fillRect(0,0,size,size)
      ctx.strokeStyle='rgba(28,18,14,.35)'
      for(let y=0;y<size;y+=3){
        ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(size,y+1);ctx.stroke()
      }
      for(let x=0;x<size;x+=4){
        ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x+1,size);ctx.stroke()
      }
    },true),
    roughness:knightCanvasTexture((ctx,size)=>{
      ctx.fillStyle='#d8c8b0'
      ctx.fillRect(0,0,size,size)
    },false),
  }
  return knightClothMaps
}

function knightUvSpan(geometry:THREE.BufferGeometry){
  const uv=geometry.getAttribute('uv')
  if(!uv||uv.count<3)return 0
  let minU=Infinity,maxU=-Infinity,minV=Infinity,maxV=-Infinity
  for(let index=0;index<uv.count;index++){
    const u=uv.getX(index),v=uv.getY(index)
    minU=Math.min(minU,u);maxU=Math.max(maxU,u)
    minV=Math.min(minV,v);maxV=Math.max(maxV,v)
  }
  return Math.max(maxU-minU,maxV-minV)
}

function dressKnightUvs(geometry:THREE.BufferGeometry){
  if(knightUvSpan(geometry)>=.04)return
  const position=geometry.getAttribute('position')
  const uvs=new Float32Array(position.count*2)
  for(let index=0;index<position.count;index++){
    const x=position.getX(index),y=position.getY(index),z=position.getZ(index)
    uvs[index*2]=x*46+z*18
    uvs[index*2+1]=y*38+z*27
  }
  geometry.setAttribute('uv',new THREE.BufferAttribute(uvs,2))
}

function applyKnightMaterial(material:THREE.MeshStandardMaterial){
  stripMaterialMaps(material)
  const name=(material.name||'').toLowerCase()
  material.customProgramCacheKey=()=>`strata-knight-v7-${name}`
  material.flatShading=false
  material.vertexColors=false
  if(/armor|plate|mail|steel|helmet|sword|shield/i.test(name)){
    const maps=knightSteelTextures()
    material.color.setRGB(.78,.80,.84)
    material.map=maps.color
    material.roughnessMap=maps.roughness
    material.metalness=.14
    material.roughness=.72
    material.envMapIntensity=.18
  }else if(/boot|leather|glove/i.test(name)){
    const maps=knightLeatherTextures()
    material.color.setRGB(.86,.78,.70)
    material.map=maps.color
    material.roughnessMap=maps.roughness
    material.metalness=0
    material.roughness=.84
    material.envMapIntensity=.16
  }else if(/cloth|fabric|cape|tunic/i.test(name)){
    const maps=knightClothTextures()
    material.color.setRGB(.72,.70,.68)
    material.map=maps.color
    material.roughnessMap=maps.roughness
    material.metalness=0
    material.roughness=.9
    material.envMapIntensity=.12
  }else if(/skin|face|hand/i.test(name)){
    const maps=knightLeatherTextures()
    material.color.setRGB(.62,.46,.36)
    material.map=maps.color
    material.roughnessMap=maps.roughness
    material.metalness=0
    material.roughness=.8
    material.envMapIntensity=.08
  }else{
    const lum=material.color.r*.2126+material.color.g*.7152+material.color.b*.0722
    if(lum<.24){
      const maps=knightSteelTextures()
      material.color.setRGB(.76,.78,.82)
      material.map=maps.color
      material.roughnessMap=maps.roughness
      material.metalness=.16
      material.roughness=.7
    }else{
      const maps=knightLeatherTextures()
      material.color.setRGB(.84,.76,.68)
      material.map=maps.color
      material.roughnessMap=maps.roughness
      material.metalness=0
      material.roughness=.82
    }
    material.envMapIntensity=.16
  }
  material.needsUpdate=true
}

function knightOwnedMaterial(entry:THREE.Material,name:string){
  const source=knightMaterialSource(entry)
  if(!source)return null
  const material=source.userData.owned?source:source.clone()
  material.userData.owned=true
  material.name=name
  applyKnightMaterial(material)
  return material
}

function splitKnightArmor(mesh:THREE.Mesh,armor:THREE.Material){
  const geometry=mesh.geometry
  const position=geometry.getAttribute('position')
  const index=geometry.index
  if(!position||!index)return false
  const steel:number[]=[]
  const cloth:number[]=[]
  for(let offset=0;offset<index.count;offset+=3){
    const a=index.getX(offset),b=index.getX(offset+1),c=index.getX(offset+2)
    const z=(position.getZ(a)+position.getZ(b)+position.getZ(c))/3
    const bucket=z>=.0354?steel:cloth
    bucket.push(a,b,c)
  }
  if(steel.length<24||cloth.length<24)return false
  geometry.setIndex(steel.concat(cloth))
  geometry.clearGroups()
  geometry.addGroup(0,steel.length,0)
  geometry.addGroup(steel.length,cloth.length,1)
  const steelMat=knightOwnedMaterial(armor,'Armor')
  const clothMat=knightOwnedMaterial(armor,'Cloth')
  if(!steelMat||!clothMat)return false
  mesh.material=[steelMat,clothMat]
  return true
}

function splitKnightSkin(mesh:THREE.Mesh,skin:THREE.Material){
  const geometry=mesh.geometry
  const position=geometry.getAttribute('position')
  const index=geometry.index
  if(!position||!index)return false
  const helmet:number[]=[]
  const gloves:number[]=[]
  for(let offset=0;offset<index.count;offset+=3){
    const a=index.getX(offset),b=index.getX(offset+1),c=index.getX(offset+2)
    const x=(Math.abs(position.getX(a))+Math.abs(position.getX(b))+Math.abs(position.getX(c)))/3
    const bucket=x<.012?helmet:gloves
    bucket.push(a,b,c)
  }
  if(helmet.length<24||gloves.length<24)return false
  geometry.setIndex(helmet.concat(gloves))
  geometry.clearGroups()
  geometry.addGroup(0,helmet.length,0)
  geometry.addGroup(helmet.length,gloves.length,1)
  const helmetMat=knightOwnedMaterial(skin,'Armor')
  const gloveMat=knightOwnedMaterial(skin,'Boots')
  if(!helmetMat||!gloveMat)return false
  mesh.material=[helmetMat,gloveMat]
  return true
}

export function applyKnightAsset(root:THREE.Object3D){
  root.traverse(object=>{
    if(!(object instanceof THREE.Mesh))return
    object.geometry.computeVertexNormals()
    dressKnightUvs(object.geometry)
    const slot=Array.isArray(object.material)?object.material:[object.material]
    const armor=slot.find(entry=>/armor|plate|mail|steel|helmet/i.test(entry.name||''))
    if(armor&&slot.length===1&&splitKnightArmor(object,armor)){
      object.castShadow=true
      object.receiveShadow=true
      return
    }
    const skin=slot.find(entry=>/skin|face|hand/i.test(entry.name||''))
    if(skin&&slot.length===1&&splitKnightSkin(object,skin)){
      object.castShadow=true
      object.receiveShadow=true
      return
    }
    const next=slot.map(entry=>{
      const material=knightOwnedMaterial(entry,entry.name||'Armor')
      return material??entry
    })
    object.material=Array.isArray(object.material)?next:next[0]!
    object.castShadow=true
    object.receiveShadow=true
  })
}

function materialName(material:THREE.Material){
  const name=(material.name||'').toLowerCase()
  if(name)return name
  const factor=(material as THREE.MeshStandardMaterial).color
  if(factor&&factor.g>.55&&factor.b<.55)return 'grass'
  return 'wood'
}

function attachTreeWind(material:THREE.MeshStandardMaterial,tag:string){
  const base=material.onBeforeCompile?.bind(material)
  material.onBeforeCompile=(shader,renderer)=>{
    base?.(shader,renderer)
    if(shader.vertexShader.includes('strataTreeWind'))return
    shader.uniforms.strataWindTime=strataWindTime
    shader.vertexShader=`uniform float strataWindTime;
`+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
float strataTreeWind = 1.0;
float strataCanopy = smoothstep( 0.25, 3.6, transformed.y );
float strataSway = sin( strataWindTime * 1.05 + transformed.x * 0.55 + transformed.z * 0.42 );
transformed.x += strataSway * 0.1 * strataCanopy;
transformed.z += cos( strataWindTime * 0.82 + transformed.z * 0.65 + transformed.x * 0.18 ) * 0.075 * strataCanopy;`)
  }
  material.customProgramCacheKey=()=>`strata-tree-wind-${tag}-${material.name}`
}

function attachFoliageTint(material:THREE.MeshStandardMaterial){
  const base=material.onBeforeCompile?.bind(material)
  material.onBeforeCompile=(shader,renderer)=>{
    base?.(shader,renderer)
    if(shader.fragmentShader.includes('strataLeafHash'))return
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
float strataLeafHash = fract( sin( dot( vec3( vMapUv, 1.0 ), vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 );
diffuseColor.rgb *= mix( 0.78, 1.16, strataLeafHash );
diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 0.72, 0.9, 0.55 ), smoothstep( 0.55, 0.95, strataLeafHash ) * 0.35 );`)
  }
}

function makeSolidCanopyMaterial(source:THREE.MeshStandardMaterial){
  const leaf=makeArtMaterial('foliage',source)
  leaf.alphaMap=null
  leaf.alphaTest=0
  leaf.transparent=false
  leaf.side=THREE.DoubleSide
  leaf.color.copy(source.color).lerp(new THREE.Color('#2f6a2c'),.46)
  leaf.normalScale=new THREE.Vector2(1.05,1.05)
  if(leaf.map){leaf.map=leaf.map.clone();leaf.map.repeat.set(2.6,2.6);leaf.map.needsUpdate=true}
  if(leaf.normalMap){leaf.normalMap=leaf.normalMap.clone();leaf.normalMap.repeat.set(2.6,2.6);leaf.normalMap.needsUpdate=true}
  leaf.emissive.set('#000000')
  leaf.emissiveIntensity=0
  leaf.userData.strataSolidCanopy=true
  attachTreeWind(leaf,'solid')
  attachFoliageTint(leaf)
  leaf.customProgramCacheKey=()=>`strata-solid-canopy-${leaf.name}`
  leaf.needsUpdate=true
  return leaf
}

function makeArtMaterial(kind:'foliage'|'bark'|'kenney',source?:THREE.Material){
  const name=source?materialName(source):''
  if(kind==='kenney'){
    const material=new THREE.MeshStandardMaterial({
      color:'#ffffff',
      map:kenneyColormapTexture(),
      metalness:0,
      roughness:.92,
      envMapIntensity:.92,
    })
    material.name=source?.name??'kenney'
    material.userData.owned=true
    return material
  }
  const base=kind==='foliage'?pbrTerrainBase('grass'):pbrTerrainBase('dirt')
  const material=new THREE.MeshStandardMaterial({
    color:kind==='foliage'?'#e8f2d8':'#ffffff',
    map:wireTexture(loader.load(`${base}/color.jpg`),true),
    normalMap:wireTexture(loader.load(`${base}/normal.jpg`),false),
    roughnessMap:wireTexture(loader.load(`${base}/roughness.jpg`),false),
    alphaMap:kind==='foliage'?foliageAlphaTexture():undefined,
    alphaTest:kind==='foliage'?.38:0,
    side:kind==='foliage'?THREE.DoubleSide:THREE.FrontSide,
    metalness:0,
    roughness:1,
    envMapIntensity:.8,
  })
  material.name=source?.name??kind
  material.userData.owned=true
  if(kind==='foliage'&&!foliageNames.test(name))material.color.set('#7aa84f')
  if(kind==='foliage'){
    attachTreeWind(material,'card')
    attachFoliageTint(material)
    material.customProgramCacheKey=()=>`strata-foliage-card-${material.name}`
  }
  return material
}

export function usesValleyCliff(asset:string){return /\/cliffs\//.test(asset)}
export function usesValleyRuin(asset:string){return /\/ruins\//.test(asset)}
export function usesValleyStone(asset:string){return usesValleyCliff(asset)||usesValleyRuin(asset)}

export function usesKenneyNature(asset:string){
  return (/\/(foliage|rocks)\/|rock_large\.glb|\/trees\/oak\.glb/.test(asset)) && !/quaternius_rock\.glb/.test(asset) && !/\/foliage\/(bush_detailed|flowers)\.glb$/.test(asset)
}

export function usesQuaterniusRock(asset:string){
  return /quaternius_rock\.glb/.test(asset)
}

export function usesQuaterniusTree(asset:string){
  return /\/trees\/birch\.glb/.test(asset)
}

export function applyValleyStone(root:THREE.Object3D,asset:string){
  const source=usesValleyCliff(asset)?valleyTriplanarStoneMaterial():valleyStoneMaterial()
  root.traverse(object=>{
    if(!(object instanceof THREE.Mesh))return
    const material=source.clone()
    material.userData.owned=true
    object.material=material
  })
}

export function applyKenneyNature(root:THREE.Object3D,asset=''){
  const rock=/\/rocks\/|rock_large\.glb/.test(asset)
  root.traverse(object=>{
    if(!(object instanceof THREE.Mesh))return
    ensurePlanarUvs(object.geometry)
    const source=object.material
    const materials=Array.isArray(source)?source:[source]
    const next=materials.map(entry=>{
      if(!(entry instanceof THREE.MeshStandardMaterial))return entry
      const name=materialName(entry)
      if(rock){
        const stone=valleyPathStoneMaterial().clone()
        stone.userData.owned=true
        stone.color.set(name==='grass'?'#8d9078':'#c8c0b4')
        stone.flatShading=false
        return stone
      }
      if(foliageNames.test(name)){
        const leaf=makeSolidCanopyMaterial(entry)
        leaf.color.copy(entry.color).lerp(new THREE.Color('#3f7a34'),.28)
        return leaf
      }
      if(barkNames.test(name))return makeArtMaterial('bark',entry)
      return makeArtMaterial('kenney',entry)
    })
    object.material=Array.isArray(source)?next:next[0]!
  })
}

export function applyQuaterniusRock(root:THREE.Object3D){
  const stone=valleyPathStoneMaterial()
  root.traverse(object=>{
    if(!(object instanceof THREE.Mesh))return
    if(!object.geometry.getAttribute('uv'))ensurePlanarUvs(object.geometry)
    const material=stone.clone()
    material.userData.owned=true
    material.color.set('#c4bdb2')
    object.material=material
    object.castShadow=true
    object.receiveShadow=true
  })
}

export function applyQuaterniusTree(root:THREE.Object3D){
  root.traverse(object=>{
    if(!(object instanceof THREE.Mesh))return
    if(!object.geometry.getAttribute('uv'))ensurePlanarUvs(object.geometry)
    const source=object.material
    const materials=Array.isArray(source)?source:[source]
    const next=materials.map(entry=>{
      if(!(entry instanceof THREE.MeshStandardMaterial))return entry
      const name=materialName(entry)
      if(foliageNames.test(name)){
        object.geometry.computeVertexNormals()
        const leaf=makeSolidCanopyMaterial(entry)
        leaf.color.copy(entry.color).lerp(new THREE.Color('#3d7a32'),.22)
        leaf.flatShading=false
        return leaf
      }
      const bark=makeArtMaterial('bark',entry)
      bark.flatShading=false
      bark.metalness=0
      bark.roughness=.92
      bark.color.copy(entry.color).lerp(new THREE.Color('#8a6848'),.18)
      bark.userData.owned=true
      return bark
    })
    object.material=Array.isArray(source)?next:next[0]!
  })
}

const hdrCache=new Map<string,THREE.Texture>()

export async function loadHdriEnvironment(url:string,pmrem:THREE.PMREMGenerator){
  let hdr=hdrCache.get(url)
  if(!hdr){
    const {RGBELoader}=await import('three/examples/jsm/loaders/RGBELoader.js')
    const raw=await new RGBELoader().loadAsync(url)
    raw.mapping=THREE.EquirectangularReflectionMapping
    hdrCache.set(url,raw)
    hdr=raw
  }
  const env=pmrem.fromEquirectangular(hdr)
  return env
}

export function cachedHdriTexture(url:string){
  return hdrCache.get(url)
}

/** HDR IBL exposure trim for valley skies (keeps reflections without orange wash). */
export function hdriExposureScale(url:string){
  if(url.includes('valley_sky'))return .82
  return 1
}