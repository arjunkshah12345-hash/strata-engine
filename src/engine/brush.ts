import * as THREE from 'three'
import type { World } from './runtime'
import type { Terrain } from './terrain'

export function terrainBrush(world:World,commit:(data:Terrain)=>void){
  const canvas=world.renderer.domElement
  const panel=document.createElement('div')
  panel.id='brush';panel.className='cluster';panel.hidden=true
  panel.innerHTML=`<select aria-label="Terrain brush"><option value="raise">Raise</option><option value="lower">Lower</option><option value="smooth">Smooth</option><option value="flatten">Flatten</option></select>
    <label>Radius <input type="range" min="0.5" max="5" step="0.1" value="2"><output>2 m</output></label>
    <label>Strength <input type="range" min="1" max="10" value="4"></label><button>Done</button>`
  world.host.parentElement!.append(panel)
  const [radius,strength]=panel.querySelectorAll('input')
  radius.oninput=()=>panel.querySelector('output')!.value=radius.value+' m'
  const mode=panel.querySelector('select')!
  const ray=new THREE.Raycaster(),pointer=new THREE.Vector2()
  const points=new THREE.BufferAttribute(new Float32Array(96*3),3)
  const ring=new THREE.LineLoop(new THREE.BufferGeometry().setAttribute('position',points),new THREE.LineBasicMaterial({color:0x76ffe5,depthTest:false,toneMapped:false}))
  ring.frustumCulled=false;ring.visible=false;ring.renderOrder=1000;world.scene.add(ring)
  let active=false,stroke:number|undefined,target=0,before:Terrain|undefined,center:THREE.Vector3|undefined
  function paint(seconds:number){
    if(!center||stroke===undefined)return
    const tool=mode.value as Parameters<typeof world.terrain.sculpt>[4]
    world.terrain.sculpt(center.x,center.z,+radius.value,+strength.value*seconds*(tool==='smooth'||tool==='flatten'?4:.6),tool,target)
    draw()
  }
  function draw(){
    if(!center)return
    for(let index=0;index<points.count;index++){
      const angle=index*Math.PI*2/points.count
      const x=center.x+Math.cos(angle)*+radius.value,z=center.z+Math.sin(angle)*+radius.value
      points.setXYZ(index,x,Math.max(-1,world.terrain.height(x,z))+.04,z)
    }
    points.needsUpdate=true
  }
  function locate(event:PointerEvent){
    const rect=canvas.getBoundingClientRect()
    pointer.set((event.clientX-rect.left)*2/rect.width-1,1-(event.clientY-rect.top)*2/rect.height)
    ray.setFromCamera(pointer,world.camera)
    center=ray.intersectObject(world.terrain.mesh)[0]?.point
    ring.visible=!!center;draw()
  }
  function finish(){
    if(stroke===undefined)return
    const id=stroke,prior=before
    stroke=undefined;before=undefined
    if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id)
    if(!prior)return
    const after=world.terrain.read()
    if(after.some((value,index)=>value!==prior[index]))commit(after)
  }
  canvas.addEventListener('pointerdown',event=>{
    if(!active||event.button!==0)return
    event.stopImmediatePropagation()
    if(stroke!==undefined)return
    locate(event)
    if(!center)return
    before=world.terrain.read()
    try{canvas.setPointerCapture(event.pointerId)}catch{/* the pointer can already be gone */}
    stroke=event.pointerId;target=center.y;paint(1/30)
  },true)
  canvas.addEventListener('pointermove',event=>{if(active&&(stroke===undefined||stroke===event.pointerId))locate(event)})
  canvas.addEventListener('pointerleave',()=>{ring.visible=false})
  for(const name of ['pointerup','pointercancel','lostpointercapture'] as const)canvas.addEventListener(name,event=>{
    if(stroke===event.pointerId){event.stopImmediatePropagation();finish()}
  },true)
  window.addEventListener('pointerup',event=>{if(stroke===event.pointerId)finish()})
  window.addEventListener('pointercancel',event=>{if(stroke===event.pointerId)finish()})
  window.addEventListener('blur',()=>finish())
  return {paint,get active(){return active},get drawing(){return stroke!==undefined},done:panel.querySelector('button')!,toggle(enabled:boolean){
    finish();active=enabled;panel.hidden=!enabled;ring.visible=false;canvas.style.cursor=enabled?'crosshair':''
  }}
}
