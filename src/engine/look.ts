import * as THREE from 'three'
import { UniformsLib, UniformsUtils } from 'three'
import { foliageBacklightGlsl, foliageDesaturateGlsl, foliageKeepNormalsGlsl, paintGrassClump, paintGroundCover } from './foliage-maps'
import { loadPbrSet, pbrTerrainBase, prepareValleyPbr, valleyWaterNormalTexture } from './pbr'
import { strataSunColor, strataSunColorUniform, strataSunDirection, strataSunDirectionUniform } from './sun-sync'

export { prepareValleyPbr }

type Shader = {vertexShader:string,fragmentShader:string,uniforms:Record<string,{value:unknown}>}
type Surface = {height(x:number,z:number):number}

function attachFog(shader:Shader){
  if(!shader.fragmentShader.includes('fog_pars_fragment')&&!shader.fragmentShader.includes('strataSunDirection'))return
  shader.uniforms.strataSunDirection=strataSunDirectionUniform
  shader.uniforms.strataSunColor=strataSunColorUniform
}

function installLook(){
  const material = THREE.Material.prototype as THREE.Material&{strataLook?:boolean}
  if(!material.strataLook){
    const base = material.onBeforeCompile
    material.onBeforeCompile=function(shader,renderer){
      base.call(this,shader,renderer)
      attachFog(shader as Shader)
    }
    material.strataLook=true
  }
  const shadow = THREE.ShaderChunk.shadowmap_pars_fragment
  if(!shadow.includes('strataBlocker')){
    const start = shadow.indexOf('#elif defined( SHADOWMAP_TYPE_PCF_SOFT )')
    const end = shadow.indexOf('#elif defined( SHADOWMAP_TYPE_VSM )')
    if(start<0||end<0)throw Error('Contact-hardening shadow patch could not find the PCF soft block')
    THREE.ShaderChunk.shadowmap_pars_fragment=shadow.slice(0,start)+pcss+shadow.slice(end)
  }
  if(!THREE.ShaderChunk.fog_vertex.includes('vStrataWorld')){
    THREE.ShaderChunk.fog_pars_vertex=`#ifdef USE_FOG
	varying float vFogDepth;
	varying vec3 vStrataWorld;
#endif
`
    THREE.ShaderChunk.fog_vertex=`#ifdef USE_FOG
	vFogDepth = - mvPosition.z;
	vec4 strataWorldPos = vec4( position, 1.0 );
	#ifdef USE_BATCHING
		strataWorldPos = batchingMatrix * strataWorldPos;
	#endif
	#ifdef USE_INSTANCING
		strataWorldPos = instanceMatrix * strataWorldPos;
	#endif
	vStrataWorld = ( modelMatrix * strataWorldPos ).xyz;
#endif
`
    THREE.ShaderChunk.fog_pars_fragment=`#ifdef USE_FOG
	uniform vec3 fogColor;
	varying float vFogDepth;
	varying vec3 vStrataWorld;
	uniform vec3 strataSunDirection;
	uniform vec3 strataSunColor;
	#ifdef FOG_EXP2
		uniform float fogDensity;
	#else
		uniform float fogNear;
		uniform float fogFar;
	#endif
#endif
`
    THREE.ShaderChunk.fog_fragment=`#ifdef USE_FOG
	float strataCamDist = distance( cameraPosition, vStrataWorld );
	float strataFogRise = smoothstep( 56.0, 178.0, strataCamDist );
	float strataHeightFog = exp( - max( vStrataWorld.y + 1.1, 0.0 ) * 0.11 );
	float strataLowland = exp( - max( vStrataWorld.y - 3.2, 0.0 ) * 0.14 );
	float strataHorizon = exp( - max( vStrataWorld.y - 2.2, 0.0 ) * 0.085 );
	float strataFogDepth = mix( vFogDepth, strataCamDist * 0.88, 0.78 );
	#ifdef FOG_EXP2
		float fogFactor = 1.0 - exp( - fogDensity * fogDensity * strataFogDepth * strataFogDepth * mix( 0.32, 0.78, strataHeightFog ) );
	#else
		float fogFactor = smoothstep( fogNear, fogFar, strataFogDepth );
	#endif
	float strataPeakClear = smoothstep( 6.0, 22.0, vStrataWorld.y );
	float strataBackdrop = smoothstep( 42.0, 120.0, strataCamDist ) * smoothstep( -0.8, 24.0, vStrataWorld.y );
	fogFactor *= strataFogRise * mix( 0.62, 1.0, strataLowland ) * mix( 1.0, 0.32, strataPeakClear );
	fogFactor *= 1.0 - strataBackdrop * 0.82;
	fogFactor = min( fogFactor, 0.82 );
	float strataRange = clamp( strataCamDist / 260.0, 0.0, 1.0 );
	vec3 strataAir = mix( vec3( 0.38, 0.52, 0.66 ), fogColor, 0.12 + strataRange * 0.22 );
	vec3 strataView = normalize( cameraPosition - vStrataWorld );
	float strataScatter = pow( max( dot( strataView, normalize( strataSunDirection ) ), 0.0 ), 14.0 );
	vec3 strataFogColor = strataAir + strataSunColor * strataScatter * ( 0.05 + strataHorizon * 0.03 );
	gl_FragColor.rgb = mix( gl_FragColor.rgb, strataFogColor, clamp( fogFactor, 0.0, 1.0 ) );
#endif
`
  }
}

const pcss = `#elif defined( SHADOWMAP_TYPE_PCF_SOFT )

			vec2 strataTexel = vec2( 1.0 ) / shadowMapSize;
			vec2 strataPoisson[ 8 ];
			strataPoisson[ 0 ] = vec2( -0.94201624, -0.39906216 );
			strataPoisson[ 1 ] = vec2( 0.94558609, -0.76890725 );
			strataPoisson[ 2 ] = vec2( -0.09418410, -0.92938870 );
			strataPoisson[ 3 ] = vec2( 0.34495938, 0.29387760 );
			strataPoisson[ 4 ] = vec2( -0.91588581, 0.45771432 );
			strataPoisson[ 5 ] = vec2( -0.81544232, -0.87912464 );
			strataPoisson[ 6 ] = vec2( 0.97484398, 0.75648379 );
			strataPoisson[ 7 ] = vec2( 0.44323325, -0.97511554 );
			float strataBlocker = 0.0;
			float strataBlockers = 0.0;
			for ( int i = 0; i < 8; i ++ ) {
				float strataDepth = unpackRGBAToDepth( texture2D( shadowMap, shadowCoord.xy + strataPoisson[ i ] * strataTexel * 6.0 ) );
				if ( strataDepth < shadowCoord.z ) {
					strataBlocker += strataDepth;
					strataBlockers += 1.0;
				}
			}
			if ( strataBlockers < 0.5 ) {
				shadow = 1.0;
			} else {
				float strataAverage = strataBlocker / strataBlockers;
				float strataPenumbra = clamp( ( shadowCoord.z - strataAverage ) / max( strataAverage, 0.001 ), 0.0, 1.0 );
				float strataRadius = mix( 0.55, 6.0, strataPenumbra ) * max( shadowRadius, 0.75 );
				shadow = 0.0;
				for ( int i = 0; i < 8; i ++ ) {
					shadow += texture2DCompare( shadowMap, shadowCoord.xy + strataPoisson[ i ] * strataTexel * strataRadius, shadowCoord.z );
				}
				shadow *= 0.125;
			}

		`

function hash(x:number,y:number){
  const n = Math.sin(x*127.1+y*311.7)*43758.5453
  return n-Math.floor(n)
}
function valueNoise(x:number,y:number){
  const x0=Math.floor(x), y0=Math.floor(y)
  const fx=x-x0, fy=y-y0
  const sx=fx*fx*(3-2*fx), sy=fy*fy*(3-2*fy)
  const a=hash(x0,y0), b=hash(x0+1,y0), c=hash(x0,y0+1), d=hash(x0+1,y0+1)
  return a+(b-a)*sx+(c-a)*sy+(a-b-c+d)*sx*sy
}
function fbm(x:number,y:number){
  let sum=0, amp=.5, freq=1
  for(let octave=0;octave<5;octave++){
    sum+=amp*valueNoise(x*freq,y*freq)
    freq*=2
    amp*=.5
  }
  return sum
}
function channel(value:number){return Math.max(0,Math.min(255,Math.round(value)))}
function paintField(size:number,pixel:(x:number,y:number)=>[number,number,number,number]){
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=size
  const context=canvas.getContext('2d')
  if(!context)throw Error('Could not paint terrain textures')
  const image=context.createImageData(size,size)
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const [r,g,b,a]=pixel(x/size,y/size)
    const index=(y*size+x)*4
    image.data[index]=channel(r)
    image.data[index+1]=channel(g)
    image.data[index+2]=channel(b)
    image.data[index+3]=channel(a)
  }
  context.putImageData(image,0,0)
  const texture=new THREE.CanvasTexture(canvas)
  texture.colorSpace=THREE.SRGBColorSpace
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping
  texture.anisotropy=8
  texture.needsUpdate=true
  return texture
}

let terrainMaps:Promise<THREE.Texture[]>|undefined
function terrainTextures(){
  return terrainMaps??=Promise.all([
    loadPbrSet(pbrTerrainBase('grass')),
    loadPbrSet(pbrTerrainBase('dirt')),
    loadPbrSet(pbrTerrainBase('rock')),
  ]).then(([grass,dirt,rock])=>{
    void prepareValleyPbr()
    return [
      grass.color,grass.normal,grass.roughness,
      dirt.color,dirt.normal,dirt.roughness,
      rock.color,rock.normal,rock.roughness,
    ]
  })
}

function flatTex(rgb:number[],linear=false):THREE.Texture{
  const data=new Uint8Array([rgb[0],rgb[1],rgb[2],255])
  const texture=new THREE.DataTexture(data,1,1)
  texture.colorSpace=linear?THREE.NoColorSpace:THREE.SRGBColorSpace
  texture.needsUpdate=true
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping
  return texture
}

function terrainMaterial(){
  const grassMap={value:flatTex([92,118,64])}, grassNormal={value:flatTex([128,128,255],true)}, grassRough={value:flatTex([210,210,210],true)}
  const dirtMap={value:flatTex([118,98,72])}, dirtNormal={value:flatTex([128,128,255],true)}, dirtRough={value:flatTex([200,200,200],true)}
  const rockMap={value:flatTex([96,88,78])}, rockNormal={value:flatTex([128,128,255],true)}, rockRough={value:flatTex([220,220,220],true)}
  terrainTextures().then(([gC,gN,gR,dC,dN,dR,rC,rN,rR])=>{
    grassMap.value=gC; grassNormal.value=gN; grassRough.value=gR
    dirtMap.value=dC; dirtNormal.value=dN; dirtRough.value=dR
    rockMap.value=rC; rockNormal.value=rN; rockRough.value=rR
    const view=document.querySelector('#view') as HTMLElement|null
    if(view)view.dataset.terrainPbr=`${(gC.image as HTMLImageElement)?.naturalWidth||0}x${(dC.image as HTMLImageElement)?.naturalWidth||0}x${(rC.image as HTMLImageElement)?.naturalWidth||0}`
  }).catch(error=>{
    const view=document.querySelector('#view') as HTMLElement|null
    if(view)view.dataset.terrainPbr=`fail:${error instanceof Error?error.message:String(error)}`
  })
  const material=new THREE.MeshStandardMaterial({color:'#ffffff',roughness:1,metalness:0})
  material.envMapIntensity=1.05
  material.shadowSide=THREE.BackSide
  material.onBeforeCompile=shader=>{
    attachFog(shader as Shader)
    shader.uniforms.strataGrass=grassMap
    shader.uniforms.strataGrassN=grassNormal
    shader.uniforms.strataGrassR=grassRough
    shader.uniforms.strataDirt=dirtMap
    shader.uniforms.strataDirtN=dirtNormal
    shader.uniforms.strataDirtR=dirtRough
    shader.uniforms.strataRock=rockMap
    shader.uniforms.strataRockN=rockNormal
    shader.uniforms.strataRockR=rockRough
    shader.vertexShader=`attribute float coastMask;
varying float vCoast;
varying vec3 vTerrainWorld;
varying vec3 vTerrainNormal;
`+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
vCoast = coastMask;
vTerrainWorld = ( modelMatrix * vec4( position, 1.0 ) ).xyz;
vTerrainNormal = normalize( mat3( modelMatrix ) * normal );`)
    shader.fragmentShader=`uniform sampler2D strataGrass;
uniform sampler2D strataGrassN;
uniform sampler2D strataGrassR;
uniform sampler2D strataDirt;
uniform sampler2D strataDirtN;
uniform sampler2D strataDirtR;
uniform sampler2D strataRock;
uniform sampler2D strataRockN;
uniform sampler2D strataRockR;
varying float vCoast;
varying vec3 vTerrainWorld;
varying vec3 vTerrainNormal;
`+shader.fragmentShader
      .replace('#include <color_fragment>',`#include <color_fragment>
vec3 strataN = normalize( vTerrainNormal );
vec3 strataBlendW = pow( abs( strataN ), vec3( 3.2 ) );
strataBlendW /= max( strataBlendW.x + strataBlendW.y + strataBlendW.z, 0.0001 );
vec2 strataUv = vTerrainWorld.xz * 1.55;
vec2 strataUvX = vTerrainWorld.zy * 1.05;
vec2 strataUvZ = vTerrainWorld.xy * 1.05;
vec3 strataGrassTex = texture2D( strataGrass, strataUv ).rgb;
vec3 strataDirtTex = texture2D( strataDirt, strataUv * 1.35 ).rgb * strataBlendW.y
  + texture2D( strataDirt, strataUvX * 1.35 ).rgb * strataBlendW.x
  + texture2D( strataDirt, strataUvZ * 1.35 ).rgb * strataBlendW.z;
vec3 strataRockTex = texture2D( strataRock, strataUv * 0.72 ).rgb * strataBlendW.y
  + texture2D( strataRock, strataUvX * 0.72 ).rgb * strataBlendW.x
  + texture2D( strataRock, strataUvZ * 0.72 ).rgb * strataBlendW.z;
float strataSlope = 1.0 - clamp( strataN.y, 0.0, 1.0 );
float strataRockW = smoothstep( 0.18, 0.52, strataSlope );
float strataShore = ( 1.0 - smoothstep( -1.28, -0.72, vTerrainWorld.y ) ) * smoothstep( -1.95, -1.38, vTerrainWorld.y );
float strataLow = 1.0 - smoothstep( -0.85, -0.12, vTerrainWorld.y );
float strataDirtW = ( 1.0 - strataRockW ) * max( max( smoothstep( 0.18, 0.72, vCoast ), strataShore ), strataLow * 0.72 );
float strataGrassW = clamp( 1.0 - strataRockW - strataDirtW, 0.0, 1.0 );
float strataSum = max( strataGrassW + strataRockW + strataDirtW, 0.0001 );
strataGrassW /= strataSum; strataRockW /= strataSum; strataDirtW /= strataSum;
vec3 strataAlbedo = strataGrassTex * strataGrassW + strataDirtTex * strataDirtW + strataRockTex * strataRockW;
float strataMacro = 0.94 + 0.06 * sin( vTerrainWorld.x * 0.17 + vTerrainWorld.z * 0.13 );
float strataCavity = 1.0 - smoothstep( 0.08, 0.82, dot( normalize( vTerrainNormal ), normalize( vec3( 0.35, 1.0, 0.25 ) ) ) );
float strataDeep = 1.0 - smoothstep( -2.05, -1.36, vTerrainWorld.y );
strataAlbedo = mix( strataAlbedo, vec3( 0.024, 0.118, 0.155 ), strataDeep );
diffuseColor.rgb = strataAlbedo * strataMacro * mix( 1.0, 0.78, strataCavity * 0.42 );
float strataRough = texture2D( strataGrassR, strataUv ).r * strataGrassW
  + ( texture2D( strataDirtR, strataUv * 1.35 ).r * strataBlendW.y + texture2D( strataDirtR, strataUvX * 1.35 ).r * strataBlendW.x + texture2D( strataDirtR, strataUvZ * 1.35 ).r * strataBlendW.z ) * strataDirtW
  + ( texture2D( strataRockR, strataUv * 0.72 ).r * strataBlendW.y + texture2D( strataRockR, strataUvX * 0.72 ).r * strataBlendW.x + texture2D( strataRockR, strataUvZ * 0.72 ).r * strataBlendW.z ) * strataRockW;`)
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
roughnessFactor = clamp( strataRough, 0.55, 1.0 );`)
      .replace('#include <normal_fragment_begin>',`#include <normal_fragment_begin>
vec3 gMapN = texture2D( strataGrassN, strataUv ).xyz * 2.0 - 1.0;
vec3 dMapN = ( texture2D( strataDirtN, strataUv * 1.35 ).xyz * strataBlendW.y + texture2D( strataDirtN, strataUvX * 1.35 ).xyz * strataBlendW.x + texture2D( strataDirtN, strataUvZ * 1.35 ).xyz * strataBlendW.z ) * 2.0 - 1.0;
vec3 rMapN = ( texture2D( strataRockN, strataUv * 0.72 ).xyz * strataBlendW.y + texture2D( strataRockN, strataUvX * 0.72 ).xyz * strataBlendW.x + texture2D( strataRockN, strataUvZ * 0.72 ).xyz * strataBlendW.z ) * 2.0 - 1.0;
vec3 strataMapN = normalize( gMapN * strataGrassW + dMapN * strataDirtW + rMapN * strataRockW );
vec3 strataGeom = normalize( vTerrainNormal );
vec3 strataBlend = normalize( vec3(
  strataGeom.x + strataMapN.x * 0.42,
  strataGeom.y * ( 0.82 + strataMapN.y * 0.28 ),
  strataGeom.z + strataMapN.z * 0.42
) );
normal = normalize( mat3( viewMatrix ) * strataBlend );`)
  }
  return material
}

const grassCounts = [1200,3600,5600]
const coverCounts = [700,1600,2400]
function grassGeometry(){
  const positions:number[]=[], normals:number[]=[], uvs:number[]=[]
  const card=(yaw:number,tilt=0,width=.2,height=.34)=>{
    const c=Math.cos(yaw), s=Math.sin(yaw)
    const ct=Math.cos(tilt), st=Math.sin(tilt)
    const rot=(x:number,y:number,z:number):[number,number,number]=>{
      const y2=y*ct-z*st, z2=y*st+z*ct
      return [x*c-z2*s,y2,x*s+z2*c]
    }
    const corners=[rot(-width,0,0),rot(width,0,0),rot(-width*.72,height,0),rot(width*.72,height,0)]
    const face=new THREE.Vector3(...rot(0,st,ct)).normalize()
    const uv:[[number,number],[number,number],[number,number],[number,number]]=[[0,0],[1,0],[.08,1],[.92,1]]
    for(const index of [0,1,3,0,3,2]){
      const corner=corners[index]
      positions.push(...corner)
      const outward=new THREE.Vector3(corner[0],Math.max(corner[1],.04)*.35,corner[2])
      if(outward.lengthSq()<1e-6)outward.copy(face)
      else outward.normalize().lerp(face,.28).normalize()
      normals.push(outward.x,outward.y,outward.z)
      uvs.push(...uv[index])
    }
  }
  card(0,0,.22,.42);card(Math.PI/2,0,.22,.42);card(Math.PI/4,.18,.2,.38);card(Math.PI/6,.62,.16,.32);card(Math.PI/2+.4,.5,.15,.3)
  const geometry=new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3))
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2))
  return geometry
}
function coverGeometry(){
  const positions:number[]=[], normals:number[]=[], uvs:number[]=[]
  const card=(yaw:number,tilt:number)=>{
    const c=Math.cos(yaw), s=Math.sin(yaw)
    const ct=Math.cos(tilt), st=Math.sin(tilt)
    const rot=(x:number,y:number,z:number):[number,number,number]=>{
      const y2=y*ct-z*st, z2=y*st+z*ct
      return [x*c-z2*s,y2,x*s+z2*c]
    }
    const corners=[rot(-.16,.02,0),rot(.16,.02,0),rot(-.16,.02,.22),rot(.16,.02,.22)]
    const uv:[[number,number],[number,number],[number,number],[number,number]]=[[0,0],[1,0],[0,1],[1,1]]
    for(const index of [0,1,3,0,3,2]){
      const corner=corners[index]
      positions.push(...corner)
      const outward=new THREE.Vector3(corner[0],.55,corner[2]).normalize()
      normals.push(outward.x,outward.y,outward.z)
      uvs.push(...uv[index])
    }
  }
  card(0,.18);card(Math.PI/2,.12);card(Math.PI/4,.42)
  const geometry=new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3))
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2))
  return geometry
}

function foliageMaterial(map:THREE.Texture,clock:{value:number},fadeNear:number,fadeFar:number,tag:string){
  const material=new THREE.MeshStandardMaterial({
    color:'#ffffff',map,roughness:.9,metalness:0,side:THREE.DoubleSide,alphaTest:.38,alphaToCoverage:true,
  })
  material.onBeforeCompile=shader=>{
    attachFog(shader as Shader)
    shader.uniforms.time=clock
    shader.vertexShader=`uniform float time;
varying vec3 vGrassWorld;
`+shader.vertexShader
      .replace('#include <begin_vertex>',`vec3 transformed = vec3( position );
#ifdef USE_ALPHAHASH
	vPosition = vec3( position );
#endif
#ifdef USE_INSTANCING
	vec3 strataPivot = instanceMatrix[ 3 ].xyz;
#else
	vec3 strataPivot = vec3( 0.0 );
#endif
float strataTip = smoothstep( 0.03, 0.22, position.y );
float strataBend = sin( time * 1.65 + strataPivot.x * 0.42 + strataPivot.z * 0.28 );
float strataBend2 = sin( time * 0.72 + strataPivot.z * 0.21 + strataPivot.x * 0.09 );
transformed.x += ( strataBend * 0.12 + strataBend2 * 0.05 ) * strataTip;
transformed.z += ( strataBend2 * 0.1 + strataBend * 0.03 ) * strataTip;`)
      .replace('#include <project_vertex>',`vec4 strataGrassWorld = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
	strataGrassWorld = instanceMatrix * strataGrassWorld;
#endif
vGrassWorld = ( modelMatrix * strataGrassWorld ).xyz;
#include <project_vertex>`)
    shader.fragmentShader=`varying vec3 vGrassWorld;
`+shader.fragmentShader
      .replace('#include <color_fragment>',foliageDesaturateGlsl+`
float strataHash = fract( sin( dot( vGrassWorld.xz, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
diffuseColor.rgb *= mix( vec3( 0.78, 0.9, 0.66 ), vec3( 0.88, 0.94, 0.72 ), strataHash );`)
      .replace('#include <normal_fragment_begin>',foliageKeepNormalsGlsl)
      .replace('#include <lights_fragment_end>',foliageBacklightGlsl(.36))
      .replace('#include <clipping_planes_fragment>',`#include <clipping_planes_fragment>
float strataGrassAway = distance( cameraPosition, vGrassWorld );
float strataGrassFade = 1.0 - smoothstep( ${fadeNear.toFixed(1)}, ${fadeFar.toFixed(1)}, strataGrassAway );
if ( strataGrassFade < 0.04 ) discard;
if ( strataGrassFade < 0.995 && fract( sin( dot( gl_FragCoord.xy, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) > strataGrassFade ) discard;`)
  }
  material.customProgramCacheKey=()=>`strata-ground-foliage-${tag}`
  return material
}

function buildGrass(surface:Surface,clock:{value:number},level:number,blockers:THREE.Box3[]){
  const max=grassCounts[2]
  const geometry=grassGeometry()
  const material=foliageMaterial(paintGrassClump(),clock,26,48,'grass')
  const mesh=new THREE.InstancedMesh(geometry,material,max)
  mesh.userData.foliage='grass'
  mesh.userData.capacity=max
  mesh.castShadow=false
  mesh.receiveShadow=false
  mesh.layers.set(2)
  mesh.count=grassCounts[level]??max
  plantGrass(mesh,surface,blockers)
  mesh.count=Math.min(grassCounts[level]??mesh.userData.placed, mesh.userData.placed)
  return mesh
}

function buildCover(surface:Surface,clock:{value:number},level:number,blockers:THREE.Box3[]){
  const max=coverCounts[2]
  const mesh=new THREE.InstancedMesh(coverGeometry(),foliageMaterial(paintGroundCover(),clock,22,42,'cover'),max)
  mesh.userData.foliage='cover'
  mesh.userData.capacity=max
  mesh.castShadow=false
  mesh.receiveShadow=false
  mesh.layers.set(2)
  plantCover(mesh,surface,blockers)
  mesh.count=Math.min(coverCounts[level]??mesh.userData.placed, mesh.userData.placed)
  return mesh
}

function grassBlocked(x:number,z:number,boxes:THREE.Box3[]){
  for(const box of boxes){
    if(x>=box.min.x&&x<=box.max.x&&z>=box.min.z&&z<=box.max.z)return true
  }
  return false
}

function plantGrass(mesh:THREE.InstancedMesh,surface:Surface,blockers:THREE.Box3[]){
  const max=typeof mesh.userData.capacity==='number'?mesh.userData.capacity:mesh.count
  const matrix=new THREE.Matrix4()
  const position=new THREE.Vector3(), quaternion=new THREE.Quaternion(), scale=new THREE.Vector3()
  const up=new THREE.Vector3(0,1,0)
  const tint=new THREE.Color()
  let seed=12011, placed=0
  const random=()=>(seed=seed*16807%2147483647)/2147483647
  const step=.15
  for(let gx=-9.7;gx<=9.7&&placed<max;gx+=step){
    for(let gz=-9.7;gz<=9.7&&placed<max;gz+=step){
      const x=gx+(random()-.5)*step*.92, z=gz+(random()-.5)*step*.92
      if(Math.hypot(x,z)>9.62)continue
      const height=surface.height(x,z)
      if(height===-100||height<.08)continue
      if(grassBlocked(x,z,blockers))continue
      position.set(x,height-.01,z)
      quaternion.setFromAxisAngle(up,random()*Math.PI)
      const width=1.05+random()*.55
      const tall=.9+random()*.38
      scale.set(width,tall,width)
      mesh.setMatrixAt(placed,matrix.compose(position,quaternion,scale))
      tint.setRGB(.84+random()*.16,.86+random()*.12,.72+random()*.14)
      tint.offsetHSL((random()-.5)*.05,(random()-.5)*.08,(random()-.5)*.1)
      mesh.setColorAt(placed,tint)
      placed++
    }
  }
  mesh.userData.placed=placed
  mesh.instanceMatrix.needsUpdate=true
  if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true
  mesh.computeBoundingSphere()
}

function plantCover(mesh:THREE.InstancedMesh,surface:Surface,blockers:THREE.Box3[]){
  const max=typeof mesh.userData.capacity==='number'?mesh.userData.capacity:mesh.count
  const matrix=new THREE.Matrix4()
  const position=new THREE.Vector3(), quaternion=new THREE.Quaternion(), scale=new THREE.Vector3()
  const up=new THREE.Vector3(0,1,0)
  const tint=new THREE.Color()
  let seed=90421, placed=0
  const random=()=>(seed=seed*16807%2147483647)/2147483647
  const step=.22
  for(let gx=-9.5;gx<=9.5&&placed<max;gx+=step){
    for(let gz=-9.5;gz<=9.5&&placed<max;gz+=step){
      const x=gx+(random()-.5)*step*.9, z=gz+(random()-.5)*step*.9
      if(Math.hypot(x,z)>9.5)continue
      const height=surface.height(x,z)
      if(height===-100||height<.1)continue
      if(grassBlocked(x,z,blockers))continue
      if(random()<.28)continue
      position.set(x,height-.005,z)
      quaternion.setFromAxisAngle(up,random()*Math.PI*2)
      const width=.85+random()*.55
      scale.set(width,.7+random()*.35,width)
      mesh.setMatrixAt(placed,matrix.compose(position,quaternion,scale))
      tint.setRGB(.8+random()*.18,.84+random()*.14,.7+random()*.16)
      tint.offsetHSL((random()-.5)*.07,(random()-.5)*.1,(random()-.5)*.12)
      mesh.setColorAt(placed,tint)
      placed++
    }
  }
  mesh.userData.placed=placed
  mesh.instanceMatrix.needsUpdate=true
  if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true
  mesh.computeBoundingSphere()
}

const waterVertex=`uniform mat4 textureMatrix;
uniform float time;
varying vec3 vWorld;
varying vec4 vMirror;
#include <common>
#include <fog_pars_vertex>
void main() {
  vec4 world = modelMatrix * vec4( position, 1.0 );
  world.y += sin( world.x * 0.18 + time * 0.85 ) * 0.018 + sin( world.z * 0.14 - time * 0.62 ) * 0.015;
  vWorld = world.xyz;
  vMirror = textureMatrix * world;
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`

const waterFragment=`uniform sampler2D reflectionMap;
uniform sampler2D refractionMap;
uniform sampler2D refractionDepth;
uniform sampler2D waterNormalMap;
uniform float time;
uniform float strataPlanes;
uniform vec2 resolution;
uniform vec2 reflectionResolution;
uniform vec3 waterColor;
uniform vec3 waterSkyTint;
uniform vec3 sunDirection;
uniform vec3 sunColor;
uniform float sunGlint;
uniform float cameraNear;
uniform float cameraFar;
varying vec3 vWorld;
varying vec4 vMirror;
#include <common>
#include <packing>
#include <fog_pars_fragment>
float strataWaterHash( vec2 p ) {
  return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
}
vec2 strataWaterRot( vec2 v, float a ) {
  float s = sin( a ), c = cos( a );
  return vec2( c * v.x - s * v.y, s * v.x + c * v.y );
}
vec3 strataWaterProc( vec2 xz, float t ) {
  float wx = xz.x * 0.19 + t * 0.31, wz = xz.y * 0.23 - t * 0.27;
  float hx = sin( wx ) * 0.22 + cos( wz * 1.18 + t * 0.4 ) * 0.16 + sin( ( wx + wz ) * 0.71 ) * 0.11;
  float hz = cos( wz ) * 0.2 + sin( wx * 1.07 - t * 0.36 ) * 0.15 + cos( ( wx - wz ) * 0.64 ) * 0.1;
  return normalize( vec3( -hx, 1.0, -hz ) );
}
vec3 strataWaterNormal( vec2 worldXZ ) {
  vec2 jitter = vec2( strataWaterHash( worldXZ * 0.17 ), strataWaterHash( worldXZ * 0.23 + 19.2 ) ) * 0.004;
  vec2 uvA = worldXZ * 0.0095 + vec2( time * 0.022, time * 0.017 ) + jitter;
  vec2 uvB = strataWaterRot( worldXZ, 1.05 ) * 0.024 + vec2( -time * 0.011, time * 0.019 ) - jitter;
  vec2 uvC = strataWaterRot( worldXZ, -0.62 ) * 0.041 + vec2( time * 0.007, -time * 0.009 );
  vec3 nA = texture2D( waterNormalMap, uvA ).xyz * 2.0 - 1.0;
  vec3 nB = texture2D( waterNormalMap, uvB ).xyz * 2.0 - 1.0;
  vec3 nC = texture2D( waterNormalMap, uvC ).xyz * 2.0 - 1.0;
  vec3 texBlend = normalize( nA * 0.42 + nB * 0.36 + nC * 0.3 );
  vec3 proc = strataWaterProc( worldXZ, time );
  return normalize( mix( proc, texBlend, 0.48 ) );
}
vec3 strataBlurReflection( sampler2D tex, vec2 uv, vec2 texel ) {
  vec3 acc = vec3( 0.0 );
  acc += texture2D( tex, uv ).rgb;
  acc += texture2D( tex, uv + vec2( texel.x, 0.0 ) ).rgb;
  acc += texture2D( tex, uv - vec2( texel.x, 0.0 ) ).rgb;
  acc += texture2D( tex, uv + vec2( 0.0, texel.y ) ).rgb;
  acc += texture2D( tex, uv - vec2( 0.0, texel.y ) ).rgb;
  acc += texture2D( tex, uv + texel ).rgb;
  acc += texture2D( tex, uv - texel ).rgb;
  acc += texture2D( tex, uv + vec2( texel.x * 2.0, 0.0 ) ).rgb;
  acc += texture2D( tex, uv - vec2( texel.x * 2.0, 0.0 ) ).rgb;
  return acc / 9.0;
}
void main() {
  vec3 normal = strataWaterNormal( vWorld.xz );
  vec3 viewDir = normalize( cameraPosition - vWorld );
  float ndotv = max( dot( normal, viewDir ), 0.0 );
  float fresnel = 0.028 + 0.97 * pow( 1.0 - ndotv, 4.2 );
  float sunShade = clamp( dot( normal, normalize( sunDirection ) ) * 0.5 + 0.55, 0.35, 1.0 );
  vec3 deep = waterColor * sunShade;
  vec3 reflected = deep;
  vec3 refracted = deep;
  vec3 foamColor = vec3( 0.84, 0.92, 0.9 );
  if ( strataPlanes > 0.5 ) {
    vec2 distort = normal.xz * ( 0.034 + ( 1.0 - ndotv ) * 0.022 );
    distort += vec2( sin( vWorld.x * 0.53 + time * 1.05 ), cos( vWorld.z * 0.47 - time * 0.92 ) ) * 0.0045;
    vec2 reflectUv = clamp( vMirror.xy / vMirror.w + distort, 0.004, 0.996 );
    vec2 screenUv = gl_FragCoord.xy / resolution;
    vec2 refractUv = clamp( screenUv + normal.xz * 0.012, 0.004, 0.996 );
    vec2 reflectTexel = vec2( 1.0 ) / max( reflectionResolution, vec2( 1.0 ) );
    vec3 mirror = strataBlurReflection( reflectionMap, reflectUv, reflectTexel * 0.85 );
    vec3 through = texture2D( refractionMap, refractUv ).rgb;
    float sceneDepth = texture2D( refractionDepth, screenUv ).x;
    float sceneView = perspectiveDepthToViewZ( sceneDepth, cameraNear, cameraFar );
    float waterView = perspectiveDepthToViewZ( gl_FragCoord.z, cameraNear, cameraFar );
    float separation = max( waterView - sceneView, 0.0 );
    float optical = 1.0 - exp( - separation * 3.15 );
    float shore = 1.0 - smoothstep( 0.0, 0.035, separation );
    float throughLuma = dot( through, vec3( 0.299, 0.587, 0.114 ) );
    shore *= 1.0 - smoothstep( 0.7, 0.95, throughLuma );
    vec3 skyReflect = waterSkyTint;
    reflected = mix( mirror, skyReflect, 0.018 + ( 1.0 - fresnel ) * 0.012 );
    vec3 shallowTint = mix( vec3( 0.07, 0.28, 0.34 ), vec3( 0.03, 0.16, 0.24 ), optical * 0.72 );
    vec3 shallow = mix( through * shallowTint + deep * 0.12, deep, optical * 0.42 );
    refracted = mix( shallow, deep, optical );
    refracted = mix( refracted, deep, smoothstep( 0.04, 0.32, separation ) );
    float foam = clamp( shore * 0.05, 0.0, 1.0 );
    refracted = mix( refracted, foamColor, foam * 0.03 );
    reflected = mix( reflected, foamColor, foam * 0.01 );
  }
  vec3 color = mix( refracted, reflected, clamp( fresnel * 1.08, 0.0, 1.0 ) );
  vec3 halfDir = normalize( viewDir + normalize( sunDirection ) );
  color += sunColor * pow( max( dot( normal, halfDir ), 0.0 ), 64.0 ) * sunGlint;
  float strataHaze = smoothstep( 32.0, 150.0, distance( cameraPosition, vWorld ) );
  color = mix( color, waterSkyTint, strataHaze * 0.14 );
  gl_FragColor = vec4( color, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

export type Look = {
  terrain:THREE.MeshStandardMaterial
  grass:THREE.InstancedMesh
  cover:THREE.InstancedMesh
  water:THREE.Mesh
  sync(direction:THREE.Vector3,color:THREE.Color,goldenHour?:number):void
  setQuality(level:number):void
  setPlayLean(lean:boolean):void
  setBenchMode(bench:boolean):void
  resize(width:number,height:number):void
  replantGrass():void
}

export function createLook(options:{
  scene:THREE.Scene
  renderer:THREE.WebGLRenderer
  camera:THREE.PerspectiveCamera
  clock:{value:number}
  surface:Surface
  foliage:()=>THREE.Object3D[]
  grassBlockers?:()=>THREE.Box3[]
}):Look {
  installLook()
  const {scene,renderer,camera,clock,surface,foliage,grassBlockers}=options
  const blockerList=()=>grassBlockers?.()??[]
  const terrain=terrainMaterial()
  const grass=buildGrass(surface,clock,2,blockerList())
  const cover=buildCover(surface,clock,2,blockerList())
  const planesUniform={value:1}
  const resolutionUniform={value:new THREE.Vector2(1,1)}
  const reflectionResolutionUniform={value:new THREE.Vector2(512,512)}
  const nearUniform={value:camera.near}
  const farUniform={value:camera.far}
  const textureMatrix=new THREE.Matrix4()
  const textureMatrixUniform={value:textureMatrix}
  const waterColorUniform={value:new THREE.Color('#0a4554')}
  const waterSkyTintUniform={value:new THREE.Color('#7ab0d0')}
  const sunGlintUniform={value:.22}
  const waterClearRefract=new THREE.Color('#0a4554')
  const waterClearReflect=new THREE.Color('#8eb6d4')
  const waterNormalUniform={value:valleyWaterNormalTexture()}
  const depth=new THREE.DepthTexture(4,4)
  const refraction=new THREE.WebGLRenderTarget(4,4,{type:THREE.HalfFloatType,samples:0,depthBuffer:true,depthTexture:depth})
  const reflection=new THREE.WebGLRenderTarget(4,4,{type:THREE.HalfFloatType,samples:0,depthBuffer:true})
  for(const target of [refraction,reflection]){
    target.texture.generateMipmaps=false
    target.texture.minFilter=THREE.LinearFilter
    target.texture.magFilter=THREE.LinearFilter
  }
  const reflectionUniform={value:reflection.texture}
  const refractionUniform={value:refraction.texture}
  const depthUniform={value:depth}
  const material=new THREE.ShaderMaterial({
    uniforms:UniformsUtils.merge([UniformsLib.fog,{
      textureMatrix:textureMatrixUniform,
      time:clock,
      reflectionMap:reflectionUniform,
      refractionMap:refractionUniform,
      refractionDepth:depthUniform,
      strataPlanes:planesUniform,
      resolution:resolutionUniform,
      reflectionResolution:reflectionResolutionUniform,
      waterColor:waterColorUniform,
      waterSkyTint:waterSkyTintUniform,
      waterNormalMap:waterNormalUniform,
      sunDirection:strataSunDirectionUniform,
      sunColor:strataSunColorUniform,
      sunGlint:sunGlintUniform,
      cameraNear:nearUniform,
      cameraFar:farUniform,
    }]),
    vertexShader:waterVertex,
    fragmentShader:waterFragment,
    fog:false,
  })
  material.onBeforeCompile=shader=>{
    attachFog(shader as Shader)
    shader.uniforms.time=clock
    shader.uniforms.sunDirection=strataSunDirectionUniform
    shader.uniforms.sunColor=strataSunColorUniform
    shader.uniforms.strataPlanes=planesUniform
    shader.uniforms.textureMatrix=textureMatrixUniform
    shader.uniforms.reflectionMap=reflectionUniform
    shader.uniforms.refractionMap=refractionUniform
    shader.uniforms.refractionDepth=depthUniform
    shader.uniforms.resolution=resolutionUniform
    shader.uniforms.reflectionResolution=reflectionResolutionUniform
    shader.uniforms.waterColor=waterColorUniform
    shader.uniforms.waterSkyTint=waterSkyTintUniform
    shader.uniforms.sunGlint=sunGlintUniform
    shader.uniforms.waterNormalMap=waterNormalUniform
    shader.uniforms.cameraNear=nearUniform
    shader.uniforms.cameraFar=farUniform
  }
  const waterSegments=[32,56,80]
  let waterSegmentsLevel=2
  const waterGeom=new THREE.PlaneGeometry(420,420,waterSegments[2],waterSegments[2])
  const water=new THREE.Mesh(waterGeom,material)
  water.rotation.x=-Math.PI/2
  water.position.y=-1.35
  water.layers.set(2)
  water.frustumCulled=false
  scene.add(grass,cover,water)

  const mirrorCamera=new THREE.PerspectiveCamera()
  const mirrorPlane=new THREE.Plane()
  const normal=new THREE.Vector3()
  const mirrorWorld=new THREE.Vector3()
  const cameraWorld=new THREE.Vector3()
  const rotationMatrix=new THREE.Matrix4()
  const lookAt=new THREE.Vector3()
  const view=new THREE.Vector3()
  const target=new THREE.Vector3()
  const q=new THREE.Vector4()
  const clipPlane=new THREE.Vector4()
  const clear=new THREE.Color()
  let level=2
  let playLean=false
  let benchMode=false
  let width=4
  let height=4
  let busy=false
  let renderedAt=-1

  const grassForLevel=()=>{
    const tier=level
    const placed=typeof grass.userData.placed==='number'?grass.userData.placed:grassCounts[2]
    return Math.min(grassCounts[tier]??grassCounts[2], placed)
  }
  const coverForLevel=()=>{
    const placed=typeof cover.userData.placed==='number'?cover.userData.placed:coverCounts[2]
    return Math.min(coverCounts[level]??coverCounts[2], placed)
  }

  let waterFrame=0
  const sampleWater=()=>{
    if(water.userData.strataCapture||busy||level===0||scene.overrideMaterial)return
    if(playLean&&((waterFrame++)&1))return
    if(renderedAt===clock.value)return
    const reflectPass=level>1&&!playLean
    busy=true
    const hidden:THREE.Object3D[]=[]
    const previousTarget=renderer.getRenderTarget()
    const previousAlpha=renderer.getClearAlpha()
    renderer.getClearColor(clear)
    const previousXr=renderer.xr.enabled
    const previousShadows=renderer.shadowMap.autoUpdate
    const previousAutoClear=renderer.autoClear
    try{
      renderedAt=clock.value
      nearUniform.value=(camera as THREE.PerspectiveCamera).near
      farUniform.value=(camera as THREE.PerspectiveCamera).far
      const destW=previousTarget?previousTarget.width:renderer.domElement.width
      const destH=previousTarget?previousTarget.height:renderer.domElement.height
      resolutionUniform.value.set(Math.max(1,destW),Math.max(1,destH))
      for(const object of foliage())if(object.visible){object.visible=false;hidden.push(object)}
      water.visible=false
      renderer.xr.enabled=false
      renderer.shadowMap.autoUpdate=false
      renderer.autoClear=true
      renderer.setClearColor(waterClearRefract,1)
      renderer.setRenderTarget(refraction)
      renderer.clear(true,true,true)
      renderer.render(scene,camera)

      if(reflectPass){
      mirrorWorld.setFromMatrixPosition(water.matrixWorld)
      cameraWorld.setFromMatrixPosition(camera.matrixWorld)
      rotationMatrix.extractRotation(water.matrixWorld)
      normal.set(0,0,1).applyMatrix4(rotationMatrix)
      view.subVectors(mirrorWorld,cameraWorld)
      if(view.dot(normal)<=0){
        view.reflect(normal).negate().add(mirrorWorld)
        rotationMatrix.extractRotation(camera.matrixWorld)
        lookAt.set(0,0,-1).applyMatrix4(rotationMatrix).add(cameraWorld)
        target.subVectors(mirrorWorld,lookAt).reflect(normal).negate().add(mirrorWorld)
        mirrorCamera.position.copy(view)
        mirrorCamera.up.set(0,1,0).applyMatrix4(rotationMatrix).reflect(normal)
        mirrorCamera.lookAt(target)
        mirrorCamera.far=camera.far
        mirrorCamera.layers.enable(1)
        mirrorCamera.layers.enable(2)
        mirrorCamera.updateMatrixWorld()
        mirrorCamera.projectionMatrix.copy(camera.projectionMatrix)
        textureMatrix.set(0.5,0,0,0.5, 0,0.5,0,0.5, 0,0,0.5,0.5, 0,0,0,1)
        textureMatrix.multiply(mirrorCamera.projectionMatrix)
        textureMatrix.multiply(mirrorCamera.matrixWorldInverse)
        mirrorPlane.setFromNormalAndCoplanarPoint(normal,mirrorWorld)
        mirrorPlane.applyMatrix4(mirrorCamera.matrixWorldInverse)
        clipPlane.set(mirrorPlane.normal.x,mirrorPlane.normal.y,mirrorPlane.normal.z,mirrorPlane.constant)
        const projection=mirrorCamera.projectionMatrix
        q.x=(Math.sign(clipPlane.x)+projection.elements[8])/projection.elements[0]
        q.y=(Math.sign(clipPlane.y)+projection.elements[9])/projection.elements[5]
        q.z=-1
        q.w=(1+projection.elements[10])/projection.elements[14]
        clipPlane.multiplyScalar(2/clipPlane.dot(q))
        projection.elements[2]=clipPlane.x
        projection.elements[6]=clipPlane.y
        projection.elements[10]=clipPlane.z+1-0.003
        projection.elements[14]=clipPlane.w
        renderer.setClearColor(waterClearReflect,1)
        renderer.setRenderTarget(reflection)
        renderer.clear(true,true,true)
        renderer.render(scene,mirrorCamera)
      }
      }
    }finally{
      water.visible=true
      for(const object of hidden)object.visible=true
      renderer.xr.enabled=previousXr
      renderer.shadowMap.autoUpdate=previousShadows
      renderer.autoClear=previousAutoClear
      renderer.setClearColor(clear,previousAlpha)
      renderer.setRenderTarget(previousTarget)
      busy=false
    }
  }
  water.onBeforeRender=(_renderer,_scene,renderCamera)=>{
    if(renderCamera!==camera)return
    sampleWater()
  }

  const resize=(nextWidth:number,nextHeight:number)=>{
    width=Math.max(2,Math.floor(nextWidth))
    height=Math.max(2,Math.floor(nextHeight))
    if(level===0)return
    const reflect=level>1&&!playLean?(level>=2?896:640):0
    const scale=level>1&&!playLean?.48:.32
    const refractW=Math.max(2,Math.floor(width*scale))
    const refractH=Math.max(2,Math.floor(height*scale))
    if(reflect>0&&reflection.width!==reflect){
      reflection.setSize(reflect,reflect)
      reflectionResolutionUniform.value.set(reflect,reflect)
    }
    if(refraction.width!==refractW||refraction.height!==refractH)refraction.setSize(refractW,refractH)
  }

  return {
    terrain,grass,cover,water,
    sync(direction,color,goldenHour=0){
      strataSunDirection.copy(direction)
      strataSunColor.copy(color)
      const g=THREE.MathUtils.clamp(goldenHour,0,1)
      waterColorUniform.value.setRGB(.045+g*.07,.09+g*.1,.3-g*.04)
      waterSkyTintUniform.value.setRGB(.38+g*.22,.44+g*.12,.54-g*.08)
      waterClearRefract.setRGB(.04+g*.06,.1+g*.08,.28-g*.05)
      waterClearReflect.copy(waterSkyTintUniform.value).lerp(new THREE.Color('#ffc898'),g*.48)
      sunGlintUniform.value=.22+g*.38
    },
    setPlayLean(lean){playLean=lean;grass.count=grassForLevel();cover.count=coverForLevel();grass.computeBoundingSphere();cover.computeBoundingSphere();resize(width,height)},
    setBenchMode(bench){benchMode=bench;if(bench){water.visible=false;grass.visible=false;cover.visible=false}},
    replantGrass(){const blockers=blockerList();plantGrass(grass,surface,blockers);plantCover(cover,surface,blockers);grass.count=grassForLevel();cover.count=coverForLevel();grass.computeBoundingSphere();cover.computeBoundingSphere()},
    setQuality(next){
      level=THREE.MathUtils.clamp(Math.round(next),0,2)
      planesUniform.value=level>0&&!benchMode?1:0
      water.visible=level>0&&!benchMode
      grass.visible=level>0&&!benchMode
      cover.visible=level>0&&!benchMode
      grass.count=grassForLevel()
      cover.count=coverForLevel()
      grass.computeBoundingSphere()
      cover.computeBoundingSphere()
      const segments=waterSegments[level]??waterSegments[2]
      if(segments!==waterSegmentsLevel){
        waterSegmentsLevel=segments
        water.geometry.dispose()
        water.geometry=new THREE.PlaneGeometry(420,420,segments,segments)
      }
      resize(width,height)
    },
    resize,
  }
}
