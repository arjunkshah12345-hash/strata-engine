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

let waterNormalTexture:THREE.Texture|undefined
/** Tiling normal map for valley water (scrolling micro-detail in look.ts). */
export function valleyWaterNormalTexture(){
  if(waterNormalTexture)return waterNormalTexture
  waterNormalTexture=wireTexture(loader.load('/assets/pbr/water/normal.jpg'),false)
  return waterNormalTexture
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
  const maps=[stone.map,stone.normalMap,stone.roughnessMap,tri.map,tri.normalMap,tri.roughnessMap,valleyBackdropMountainMaterial(0).map,valleyBackdropMountainMaterial(1).map,valleySculptedRockMaterial().map,valleyLakeIslandMaterial().map,valleyLakeIslandMaterial().normalMap,kenneyColormapTexture(),foliageAlphaTexture(),valleyWaterNormalTexture()].filter((tex):tex is THREE.Texture=>!!tex)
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

const backdropTriplanarDiffuse=`vec3 strataTex = strataTriSample( map, vStrataTriWorld, vStrataTriNormal, strataTriScale );
float strataLuma = dot( strataTex, vec3( 0.299, 0.587, 0.114 ) );
float strataSlope = 1.0 - clamp( normalize( vStrataTriNormal ).y, 0.0, 1.0 );
float strataMacroN = sin( vStrataTriWorld.x * 0.043 + vStrataTriWorld.z * 0.037 ) * 0.5 + 0.5;
float strataElev = vStrataTriWorld.y + strataMacroN * 7.5;
vec3 strataRock = mix( vec3( 0.30, 0.31, 0.32 ), vec3( 0.44, 0.45, 0.46 ), clamp( strataLuma * 0.85 + strataSlope * 0.18, 0.0, 1.0 ) );
strataRock = mix( strataRock, vec3( 0.24, 0.25, 0.26 ), strataSlope * 0.42 );
strataRock *= 0.88 + 0.12 * strataLuma;
float strataGrassW = ( 1.0 - smoothstep( 0.22, 0.58, strataSlope ) ) * smoothstep( -2.2, 1.2, strataElev ) * ( 1.0 - smoothstep( 3.5, 8.5, strataElev ) );
strataGrassW *= ( 0.42 + 0.58 * strataMacroN ) * ( 1.0 - smoothstep( 0.32, 0.72, strataSlope ) );
float strataSnowW = smoothstep( 38.0, 48.0, strataElev ) * ( 1.0 - smoothstep( 0.38, 0.78, strataSlope ) );
strataSnowW = max( strataSnowW, smoothstep( 44.0, 58.0, strataElev ) * 0.62 );
strataSnowW *= ( 0.55 + 0.32 * strataLuma ) * ( 1.0 - strataSlope * 0.42 );
strataGrassW = clamp( strataGrassW * ( 1.0 - strataSnowW ), 0.0, 1.0 );
strataRock = mix( strataRock, vec3( 0.34, 0.35, 0.36 ), strataSlope * 0.35 );
vec3 strataGrass = vec3( 0.16, 0.32, 0.13 );
vec3 strataSnow = vec3( 0.9, 0.92, 0.95 );
diffuseColor.rgb = strataRock;
diffuseColor.rgb = mix( diffuseColor.rgb, strataGrass, clamp( strataGrassW, 0.0, 1.0 ) * 0.82 );
diffuseColor.rgb = mix( diffuseColor.rgb, strataSnow, clamp( strataSnowW, 0.0, 1.0 ) );
float strataWet = 1.0 - smoothstep( -2.2, -0.35, vStrataTriWorld.y );
diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.18, 0.24, 0.26 ), strataWet * 0.45 );`

function installBackdropAerial(material:THREE.MeshStandardMaterial,scale:number,highlight:string,shadow:string){
  material.color.set('#8a9094')
  material.metalness=0
  material.roughness=1
  material.envMapIntensity=.38
  material.side=THREE.FrontSide
  material.fog=true
  installTriplanar(material,scale)
  const tri=material.onBeforeCompile?.bind(material)
  material.onBeforeCompile=(shader,renderer)=>{
    tri?.(shader,renderer)
    shader.uniforms.strataSunDirection=strataSunDirectionUniform
    shader.uniforms.strataSunColor=strataSunColorUniform
  const triplanarBlock=`#ifdef USE_MAP
  diffuseColor.rgb *= strataTriSample( map, vStrataTriWorld, vStrataTriNormal, strataTriScale );
#endif`
  const triplanarReplace=`#ifdef USE_MAP
${backdropTriplanarDiffuse}
#endif`
    shader.fragmentShader=shader.fragmentShader.replace(triplanarBlock,triplanarReplace).replace(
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
float strataAerial = smoothstep( 380.0, 1320.0, strataAerialRange );
float strataNdL = max( dot( normalize( vStrataTriNormal ), normalize( -strataSunDirection ) ), 0.0 );
vec3 strataLit = outgoingLight * mix( vec3( 1.0 ), strataTint, 0.38 ) * ( 0.38 + 0.66 * strataNdL );
vec3 strataGray = vec3( dot( strataLit, vec3( 0.299, 0.587, 0.114 ) ) );
strataLit = mix( strataLit, strataGray, strataAerial * 0.14 );
vec3 strataSky = vec3( 0.44, 0.56, 0.68 );
#ifdef USE_FOG
strataLit = mix( strataLit, strataSky, strataAerial * 0.22 );
#else
strataLit = mix( strataLit, strataSky, strataAerial * 0.18 );
#endif
float strataRim = pow( strataNdL, 3.2 );
strataLit += strataSunColor * strataRim * ( 1.0 - strataAerial * 0.85 ) * 0.05;
#include <tonemapping_fragment>
#include <colorspace_fragment>
gl_FragColor = vec4( strataLit, diffuseColor.a );`,
    )
  }
  material.customProgramCacheKey=()=>`strata-backdrop-v52-${highlight}-${shadow}-${scale}`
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

/** Distant lit mountains: triplanar rock, forested foothills, snow line, aerial blue-grey. */
export function valleyBackdropMountainMaterial(variant:0|1=0){
  const cached=backdropMaterials[variant]
  if(cached&&cached.userData.strataBackdrop==='v52')return cached
  const base=valleyBackdropRockSource()
  const tints=variant===0
    ? ['vec3(0.64, 0.56, 0.48)', 'vec3(0.36, 0.36, 0.38)'] as const
    : ['vec3(0.58, 0.54, 0.52)', 'vec3(0.32, 0.34, 0.38)'] as const
  installBackdropAerial(base,.24,tints[0],tints[1])
  base.userData.strataBackdrop='v52'
  backdropMaterials[variant]=base
  return base
}

let woodMaterial:THREE.MeshStandardMaterial|undefined
export function valleyWoodMaterial(){
  if(woodMaterial)return woodMaterial
  const base='/assets/pbr/wood'
  woodMaterial=new THREE.MeshStandardMaterial({
    color:'#c9c2b8',
    map:wireTexture(loader.load(`${base}/color.jpg`),true),
    normalMap:wireTexture(loader.load(`${base}/normal.jpg`),false),
    roughnessMap:wireTexture(loader.load(`${base}/roughness.jpg`),false),
    metalness:0,
    roughness:1,
    envMapIntensity:.74,
  })
  woodMaterial.normalScale=new THREE.Vector2(.92,.92)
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

let lakeIslandMaterial:THREE.MeshStandardMaterial|undefined
/** Lake islet topsoil: grass, shore sand, rocky slopes (triplanar). */
export function valleyLakeIslandMaterial(){
  if(lakeIslandMaterial)return lakeIslandMaterial
  const grass= pbrTerrainBase('grass'), dirt= pbrTerrainBase('dirt'), rock= pbrTerrainBase('rock')
  const material=new THREE.MeshStandardMaterial({
    color:'#ffffff',
    map:wireTexture(loader.load(`${grass}/color.jpg`),true),
    normalMap:wireTexture(loader.load(`${grass}/normal.jpg`),false),
    roughnessMap:wireTexture(loader.load(`${grass}/roughness.jpg`),false),
    metalness:0,
    roughness:1,
    envMapIntensity:.88,
  })
  material.normalScale=new THREE.Vector2(1.35,1.35)
  installTriplanar(material,1.65)
  const dirtMaps={
    color:wireTexture(loader.load(`${dirt}/color.jpg`),true),
    normal:wireTexture(loader.load(`${dirt}/normal.jpg`),false),
    roughness:wireTexture(loader.load(`${dirt}/roughness.jpg`),false),
  }
  const rockMaps={
    color:wireTexture(loader.load(`${rock}/color.jpg`),true),
    normal:wireTexture(loader.load(`${rock}/normal.jpg`),false),
    roughness:wireTexture(loader.load(`${rock}/roughness.jpg`),false),
  }
  const tri=material.onBeforeCompile?.bind(material)
  material.onBeforeCompile=(shader,renderer)=>{
    tri?.(shader,renderer)
    shader.uniforms.strataDirtMap={value:dirtMaps.color}
    shader.uniforms.strataRockMap={value:rockMaps.color}
    shader.fragmentShader=`uniform sampler2D strataDirtMap;
uniform sampler2D strataRockMap;
`+shader.fragmentShader
    const triplanarBlock=`#ifdef USE_MAP
  diffuseColor.rgb *= strataTriSample( map, vStrataTriWorld, vStrataTriNormal, strataTriScale );
#endif`
    const islandDiffuse=`#ifdef USE_MAP
vec3 grassTex = strataTriSample( map, vStrataTriWorld, vStrataTriNormal, strataTriScale );
vec3 dirtTex = strataTriSample( strataDirtMap, vStrataTriWorld, vStrataTriNormal, strataTriScale * 1.2 );
vec3 rockTex = strataTriSample( strataRockMap, vStrataTriWorld, vStrataTriNormal, strataTriScale * 0.82 );
float slope = 1.0 - clamp( normalize( vStrataTriNormal ).y, 0.0, 1.0 );
float shore = ( 1.0 - smoothstep( -1.42, -0.95, vStrataTriWorld.y ) ) * smoothstep( -1.55, -1.28, vStrataTriWorld.y );
float rockW = smoothstep( 0.22, 0.58, slope );
rockW = max( rockW, smoothstep( 8.0, 18.0, vStrataTriWorld.y ) * 0.72 );
float dirtW = max( shore, ( 1.0 - rockW ) * smoothstep( -0.55, 0.35, vStrataTriWorld.y ) * 0.55 );
float grassW = clamp( 1.0 - rockW - dirtW, 0.0, 1.0 );
vec3 sum = grassTex * grassW + dirtTex * dirtW + rockTex * rockW;
float macro = 0.92 + 0.08 * sin( vStrataTriWorld.x * 0.82 + vStrataTriWorld.z * 0.71 );
diffuseColor.rgb = sum * macro;
#endif`
    shader.fragmentShader=shader.fragmentShader.replace(triplanarBlock,islandDiffuse)
  }
  material.customProgramCacheKey=()=>'strata-lake-island-v53'
  lakeIslandMaterial=material
  return lakeIslandMaterial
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

/** Third-person pawn: smooth shading, slot-aware PBR (CC0 Quaternius Adventurer or textured imports). */
export function applyPawnAsset(root:THREE.Object3D){
  root.traverse(object=>{
    if(!(object instanceof THREE.Mesh)&&!(object instanceof THREE.SkinnedMesh))return
    object.geometry.computeVertexNormals()
    const slot=Array.isArray(object.material)?object.material:[object.material]
    for(const entry of slot){
      if(!(entry instanceof THREE.MeshStandardMaterial))continue
      entry.flatShading=false
      if(entry.map)entry.map.colorSpace=THREE.SRGBColorSpace
      const label=entry.name.toLowerCase()
      const gold=/gold|metal|armor|steel/i.test(label)
      const skin=/skin|face|hair|eye|brow/i.test(label)
      const cloth=/shirt|pants|cloth|leather|boot|brown|green|strap/i.test(label)
      if(gold){
        entry.metalness=Math.min(Math.max(entry.metalness,.18),.32)
        entry.roughness=Math.max(entry.roughness,.48)
      }else if(skin){
        entry.metalness=Math.min(entry.metalness,.04)
        entry.roughness=Math.max(entry.roughness,.78)
      }else if(cloth){
        entry.metalness=Math.min(entry.metalness,.06)
        entry.roughness=Math.max(entry.roughness,.72)
      }else{
        entry.metalness=Math.min(entry.metalness,.12)
        entry.roughness=Math.max(entry.roughness,.62)
      }
      entry.envMapIntensity=Math.min(entry.envMapIntensity??1,.32)
      entry.needsUpdate=true
    }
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

export type HdriEnvironment={target:THREE.WebGLRenderTarget,texture:THREE.Texture,equirect:THREE.Texture}

export async function loadHdriEnvironment(url:string,pmrem:THREE.PMREMGenerator):Promise<HdriEnvironment>{
  let hdr=hdrCache.get(url)
  if(!hdr){
    const {RGBELoader}=await import('three/examples/jsm/loaders/RGBELoader.js')
    const raw=await new RGBELoader().loadAsync(url)
    raw.mapping=THREE.EquirectangularReflectionMapping
    hdrCache.set(url,raw)
    hdr=raw
  }
  const target=pmrem.fromEquirectangular(hdr)
  return {target,texture:target.texture,equirect:hdr}
}

export function cachedHdriTexture(url:string){
  return hdrCache.get(url)
}

/** HDR IBL exposure trim for valley skies (keeps reflections without orange wash). */
export function hdriExposureScale(url:string){
  if(url.includes('valley_sky'))return .82
  return 1
}