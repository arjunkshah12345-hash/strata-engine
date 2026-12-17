import * as THREE from 'three'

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
  const image=texture.image as HTMLImageElement|undefined
  if(image?.complete&&image.naturalWidth)return Promise.resolve()
  if(!image)return Promise.resolve()
  return new Promise<void>((resolve,reject)=>{
    image.onload=()=>resolve()
    image.onerror=()=>reject(new Error('PBR texture failed'))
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
  const maps=[stone.map,stone.normalMap,stone.roughnessMap].filter((tex):tex is THREE.Texture=>!!tex)
  await Promise.all(maps.map(wait))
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
    envMapIntensity:1.1,
  })
  stoneMaterial.normalScale=new THREE.Vector2(1.15,1.15)
  return stoneMaterial
}

export function usesValleyStone(asset:string){
  return /\/ruins\/|\/cliffs\//.test(asset)
}

export function applyValleyStone(root:THREE.Object3D){
  const source=valleyStoneMaterial()
  root.traverse(object=>{
    if(!(object instanceof THREE.Mesh))return
    const material=source.clone()
    material.userData.owned=true
    object.material=material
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