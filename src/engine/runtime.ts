import * as THREE from 'three'
import { Sky } from 'three/examples/jsm/objects/Sky.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { OutlinePass } from 'three/examples/jsm/postprocessing/OutlinePass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'

export const kinds = ['Tower','Pine','Boulder','Crate','Platform','Sphere','Lamp','Spawn','Coin','Pad','Column'] as const
export type Kind = typeof kinds[number]
export const behaviors = ['Spin','Bob','Collectible','JumpPad','Hazard'] as const
export type Behavior = typeof behaviors[number]
export const behaviorHelp:Record<Behavior,string> = {
  Spin:'Turns around its up axis during play',
  Bob:'Floats up and down during play',
  Collectible:'Picked up on touch; collect all to finish',
  JumpPad:'Launches the player high into the air',
  Hazard:'Sends the player back to the spawn point',
}
export type Actor = {kind:Kind,name:string,color:string,position:number[],rotation:number[],scale:number[],visible:boolean,behaviors?:Behavior[]}
export type Settings = {time:number,cycle:boolean,fog:number,bloom:number,exposure:number}
export type Scene = {version:2,name:string,settings:Settings,actors:Actor[]}
export const defaultSettings = ():Settings => ({time:15.5,cycle:false,fog:.0085,bloom:.55,exposure:1})

const colors = ['#e9dfbe','#386b51','#85878a','#b47846','#acaaa2','#e89447','#ffb957','#53dcaf','#ffc83d','#38e2c4','#cfc6b4']
const defaults:Partial<Record<Kind,Behavior[]>> = {Coin:['Collectible','Spin'],Pad:['JumpPad']}
export function actor(kind:Kind, x=0, z=0, y=0):Actor {
  return {kind,name:kind,color:colors[kinds.indexOf(kind)],position:[x,y,z],rotation:[0,0,0],scale:[1,1,1],visible:true,behaviors:[...defaults[kind]??[]]}
}
const numbered = (actors:Actor[]) => {actors.forEach((entry,index)=>entry.name+=` ${String(index+1).padStart(2,'0')}`);return actors}

export function beacon():Scene {
  const actors=[actor('Tower'),actor('Spawn',0,8),actor('Crate',3,2),actor('Crate',4.2,2.3),actor('Lamp',-1.6,4.5),actor('Lamp',1.8,6.2)]
  for(const [x,z,size] of [[-5,1,1.4],[-4,3,.8],[-6,-3,1.1],[4,-4,1.5],[5,-2,1],[6,1,.7],[-7,4,.6],[7,3,1],[2,-6,.9]]) actors.push({...actor('Pine',x,z),scale:[size,size,size]})
  for(let index=0;index<13;index++){
    const angle=index*2.4, size=.45+index%4*.28
    actors.push({...actor('Boulder',Math.cos(angle)*8,Math.sin(angle)*7),scale:[size,size,size]})
  }
  return {version:2,name:'Beacon Island',settings:defaultSettings(),actors:numbered(actors)}
}

export function course():Scene {
  const actors=[actor('Tower'),actor('Spawn',0,8)]
  actors[1].rotation=[0,0,0]
  for(let step=0;step<11;step++){
    const angle=Math.PI/2+step*.52, radius=9.5, height=step*.85+.2
    const x=Math.cos(angle)*radius, z=Math.sin(angle)*radius
    actors.push({...actor('Platform',x,z,height),scale:[.85,1,.85],color:step%2?'#c9c2b2':'#acaaa2'})
    actors.push(actor('Coin',x,z,height+1.4))
    if(step%3===2)actors.push({...actor('Column',x+Math.cos(angle)*1.6,z+Math.sin(angle)*1.6,height+.4),scale:[.7,.8,.7]})
  }
  const top=Math.PI/2+11*.52
  actors.push({...actor('Pad',Math.cos(top)*9.5,Math.sin(top)*9.5,10*.85+.2+.4)})
  actors.push({...actor('Platform',0,0,14),scale:[1.6,1,1.6],color:'#e9dfbe'})
  for(let index=0;index<5;index++){
    const angle=index/5*Math.PI*2
    actors.push({...actor('Coin',Math.cos(angle)*2.2,Math.sin(angle)*2.2,15.6),behaviors:['Collectible','Spin','Bob']})
  }
  actors.push({...actor('Platform',Math.cos(top)*9.5*.5,Math.sin(top)*9.5*.5,11.8),scale:[.5,1,.5],color:'#ff6b57',behaviors:['Hazard','Bob']})
  for(const [x,z,size] of [[-5,1,1.4],[-6,-3,1.1],[4,-4,1.5],[6,1,.7],[2,-6,.9]]) actors.push({...actor('Pine',x,z),scale:[size,size,size]})
  actors.push(actor('Lamp',-1.6,4.5),actor('Lamp',1.8,6.2))
  return {version:2,name:'Sky Course',settings:{...defaultSettings(),time:17.4,bloom:.8},actors:numbered(actors)}
}

export function empty():Scene {
  return {version:2,name:'Untitled',settings:defaultSettings(),actors:numbered([actor('Spawn',0,6)])}
}

const box=new THREE.BoxGeometry(), rock=new THREE.DodecahedronGeometry(1), ball=new THREE.SphereGeometry(.5,32,16)
const cylinder=new THREE.CylinderGeometry(1,1,1,16), cone=new THREE.ConeGeometry(1,1,9), disc=new THREE.CylinderGeometry(1,1,1,28)
const paints=new Map<string,THREE.MeshStandardMaterial>()
export const glow=new THREE.MeshStandardMaterial({color:'#ffcf69',emissive:'#ff9911',emissiveIntensity:1.2,flatShading:true})
function paint(color:string,flat=true,emissive=0){
  const key=color+flat+emissive
  if(!paints.has(key))paints.set(key,new THREE.MeshStandardMaterial({color,flatShading:flat,emissive:emissive?color:'#000',emissiveIntensity:emissive,metalness:emissive?.3:0,roughness:emissive?.35:1}))
  return paints.get(key)!
}
function mesh(parent:THREE.Object3D,shape:THREE.BufferGeometry,color:string|THREE.Material,x:number,y:number,z:number,width:number,height:number,depth:number,emissive=0){
  const object=new THREE.Mesh(shape,typeof color==='string'?paint(color,shape!==ball&&shape!==disc,emissive):color)
  object.position.set(x,y,z);object.scale.set(width,height,depth);object.castShadow=object.receiveShadow=true
  parent.add(object);return object
}

export function model(entry:Actor){
  const root=new THREE.Group(), color=entry.color, dark='#263842', red='#c84b32'
  switch(entry.kind){
    case 'Tower': {
      mesh(root,cylinder,dark,0,.22,0,2,.44,2)
      for(let tier=0;tier<4;tier++){
        const radius=1.65-tier*.16
        mesh(root,cylinder,tier===2?red:color,0,1.25+tier*1.7,0,radius,1.71,radius)
        if(tier)mesh(root,box,dark,0,1.25+tier*1.7,radius,.38,.75,.1)
      }
      mesh(root,box,dark,0,1.35,1.64,.94,1.86,.18)
      mesh(root,box,red,0,2.35,1.8,1.22,.15,.65)
      mesh(root,cylinder,dark,0,7.25,0,1.86,.24,1.86)
      mesh(root,cylinder,glow,0,8.12,0,1,1.55,1)
      for(let index=0;index<12;index++){
        const angle=index*Math.PI/6
        for(const radius of [1,1.75])mesh(root,box,dark,Math.cos(angle)*radius,radius===1?8.1:7.8,Math.sin(angle)*radius,.075,radius===1?1.6:.9,.075)
      }
      mesh(root,new THREE.TorusGeometry(1.75,.05,6,24),dark,0,8.25,0,1,1,1).rotation.x=Math.PI/2
      mesh(root,cone,red,0,9.55,0,1.6,1.45,1.6)
      mesh(root,cylinder,dark,0,10.48,0,.055,1.3,.055);break
    }
    case 'Pine':
      mesh(root,cylinder,'#684638',0,.8,0,.18,1.6,.18)
      for(let layer=0;layer<3;layer++)mesh(root,cone,color,0,1.9+layer*.88,0,1.22-layer*.22,2.6,1.22-layer*.22)
      break
    case 'Boulder': mesh(root,rock,color,0,.36,0,1,.79,.91).rotation.y=entry.position[0];break
    case 'Crate':
      mesh(root,box,color,0,.55,0,1.1,1.1,1.1)
      root.add(new THREE.LineSegments(new THREE.EdgesGeometry(box),new THREE.LineBasicMaterial({color:dark})).translateY(.55));root.children[1].scale.setScalar(1.11);break
    case 'Platform': mesh(root,box,color,0,.2,0,4,.4,4);mesh(root,box,dark,0,.02,0,4.08,.06,4.08);break
    case 'Sphere': mesh(root,ball,color,0,.5,0,1,1,1);break
    case 'Lamp': {
      mesh(root,cylinder,dark,0,1,0,.07,2,.07);mesh(root,cylinder,dark,0,.06,0,.25,.12,.25);mesh(root,ball,color,0,2,0,.55,.55,.55,3.4).castShadow=false
      const light=new THREE.PointLight(color,14,9,1.6);light.position.y=2;root.add(light);break
    }
    case 'Spawn': mesh(root,cone,color,0,.65,0,.32,.9,.32).rotation.x=Math.PI;break
    case 'Coin': {
      const coin=mesh(root,disc,color,0,0,0,.42,.09,.42,.55);coin.rotation.x=Math.PI/2
      mesh(root,disc,'#fff1b0',0,0,0,.26,.12,.26,2.3).rotation.x=Math.PI/2;break
    }
    case 'Pad':
      mesh(root,disc,dark,0,.08,0,1.1,.16,1.1)
      mesh(root,disc,color,0,.17,0,.8,.04,.8,5)
      for(let index=0;index<3;index++)mesh(root,cone,color,0,.4+index*.25,0,.22,.2,.22,1.2).castShadow=false
      break
    case 'Column':
      mesh(root,box,color,0,.15,0,1.1,.3,1.1)
      mesh(root,cylinder,color,0,1.75,0,.38,2.9,.38)
      mesh(root,box,color,0,3.3,0,1.05,.25,1.05);break
  }
  root.position.fromArray(entry.position);root.rotation.set(...entry.rotation as [number,number,number]);root.scale.fromArray(entry.scale);root.visible=entry.visible
  return root
}

const smooth=(low:number,high:number,value:number)=>THREE.MathUtils.smoothstep(value,low,high)
const mix=(a:string,b:string,amount:number)=>new THREE.Color(a).lerp(new THREE.Color(b),amount)
type Live = {entry:Actor,object:THREE.Object3D,base:THREE.Vector3,bounds:THREE.Box3,collected:boolean,moving:boolean,solid:boolean}
export type PlayEvent = 'collect'|'pad'|'respawn'|'finish'

export class World {
  scene=new THREE.Scene()
  camera=new THREE.PerspectiveCamera(48,1,.05,2400)
  renderer=new THREE.WebGLRenderer({antialias:false,powerPreference:'high-performance'})
  objects=new THREE.Group()
  composer:EffectComposer
  outline:OutlinePass
  bloom:UnrealBloomPass
  sky=new Sky()
  sun=new THREE.DirectionalLight(0xffe4ba,2.35)
  hemi=new THREE.HemisphereLight(0xfffaff,0xa8b1b7,1.65)
  stars:THREE.Points
  clock={value:0}
  settings=defaultSettings()
  live:Live[]=[]
  velocity=0
  collected=0
  total=0
  spawn=new THREE.Vector3(0,1.7,8)
  onEvent:(event:PlayEvent)=>void=()=>{}
  constructor(host:HTMLElement){
    const {scene,renderer,camera}=this
    this.host=host
    renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap
    renderer.toneMapping=THREE.ACESFilmicToneMapping
    host.append(renderer.domElement)
    const target=new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,samples:4})
    this.composer=new EffectComposer(renderer,target)
    this.outline=new OutlinePass(new THREE.Vector2(1,1),scene,camera)
    Object.assign(this.outline,{edgeStrength:4,edgeThickness:1.2,edgeGlow:0,pulsePeriod:0})
    this.outline.visibleEdgeColor.set('#ffb03a');this.outline.hiddenEdgeColor.set('#7a5418')
    this.bloom=new UnrealBloomPass(new THREE.Vector2(1,1),.55,.45,2.2)
    for(const pass of [new RenderPass(scene,camera),this.outline,this.bloom,new OutputPass()])this.composer.addPass(pass)
    new ResizeObserver(()=>{
      const width=host.clientWidth,height=host.clientHeight
      if(!width||!height)return
      camera.aspect=width/height;camera.updateProjectionMatrix();renderer.setSize(width,height);this.composer.setPixelRatio(renderer.getPixelRatio());this.composer.setSize(width,height)
    }).observe(host)
    this.sky.scale.setScalar(1800);scene.add(this.sky)
    this.sky.material.uniforms.turbidity.value=3.2;this.sky.material.uniforms.rayleigh.value=2.4
    this.sky.material.uniforms.mieCoefficient.value=.006;this.sky.material.uniforms.mieDirectionalG.value=.82
    const points=new Float32Array(2400*3)
    for(let index=0;index<2400;index++){const point=new THREE.Vector3().randomDirection();point.y=Math.abs(point.y);point.multiplyScalar(1000).toArray(points,index*3)}
    this.stars=new THREE.Points(new THREE.BufferGeometry().setAttribute('position',new THREE.BufferAttribute(points,3)),new THREE.PointsMaterial({color:'#dfe9ff',size:1.6,sizeAttenuation:false,transparent:true,fog:false,depthWrite:false}))
    scene.add(this.stars)
    scene.fog=new THREE.FogExp2('#b7daec',.014)
    scene.add(this.objects,this.hemi,this.sun,this.sun.target)
    this.sun.castShadow=true
    Object.assign(this.sun.shadow.camera,{left:-24,right:24,top:24,bottom:-24,near:1,far:120});this.sun.shadow.mapSize.set(2048,2048);this.sun.shadow.normalBias=.03
    mesh(scene,cylinder,'#93ad56',0,-.6,0,11,1.2,11)
    mesh(scene,cylinder,'#7d6a4f',0,-1.7,0,10.4,1.2,10.4)
    const water=new THREE.MeshStandardMaterial({color:'#2a8aa3',roughness:.12,metalness:.15,flatShading:true})
    water.onBeforeCompile=shader=>{
      shader.uniforms.time=this.clock
      shader.vertexShader='uniform float time;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
        vec2 p=position.xy;
        transformed.z+=sin(p.x*.32+time*1.2)*.16+sin(p.y*.27-time*.9)*.13+sin((p.x+p.y)*.71+time*2.1)*.05;`)
    }
    const sea=new THREE.Mesh(new THREE.PlaneGeometry(420,420,140,140),water)
    sea.rotation.x=-Math.PI/2;sea.position.y=-1.35;sea.receiveShadow=true;scene.add(sea)
    let seed=81
    const random=()=>(seed=seed*16807%2147483647)/2147483647
    const batches=new Map<string,{shape:THREE.BufferGeometry,color:string,shadow:boolean,matrices:THREE.Matrix4[]}>()
    const place=(shape:THREE.BufferGeometry,color:string,x:number,y:number,z:number,width:number,height:number,depth:number,turn=0,shadow=true)=>{
      const key=shape.uuid+color+shadow
      if(!batches.has(key))batches.set(key,{shape,color,shadow,matrices:[]})
      batches.get(key)!.matrices.push(new THREE.Matrix4().compose(new THREE.Vector3(x,y,z),new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),turn),new THREE.Vector3(width,height,depth)))
    }
    for(let index=0;index<70;index++){
      const angle=index*2.4, distance=85+random()*90, height=8+random()*26
      place(rock,index%3?'#50728a':'#5d7f93',Math.cos(angle)*distance,-6,Math.sin(angle)*distance,18,height,16,angle,false)
      place(rock,index%2?'#656972':'#898783',Math.cos(angle)*10,-1.5,Math.sin(angle)*10,1+random(),1.65+random()*.6,1.45,angle)
    }
    for(let index=0;index<23;index++)place(rock,'#d3b679',Math.sin(index*.25),.008,2+index*.37,1,.025,.69,0,false)
    for(let index=0;index<700;index++){
      const x=random()*20-10,z=random()*20-10
      if(Math.hypot(x,z)<9.9&&(z<1||Math.abs(x-Math.sin((z-2)*.67))>1))place(cone,index%5?'#698d37':'#ffe087',x,.1,z,.11,.2+random()*.3,.11,0,false)
    }
    for(const {shape,color,shadow,matrices} of batches.values()){
      const instanced=new THREE.InstancedMesh(shape,paint(color),matrices.length)
      matrices.forEach((matrix,index)=>instanced.setMatrixAt(index,matrix))
      instanced.castShadow=shadow;instanced.receiveShadow=true;scene.add(instanced)
    }
    this.apply(this.settings)
  }
  apply(settings:Settings){
    this.settings=settings
    const hours=settings.time, phase=(hours-6)/12*Math.PI, elevation=Math.sin(phase)
    const altitude=elevation*THREE.MathUtils.degToRad(64), direction=new THREE.Vector3().setFromSphericalCoords(1,Math.PI/2-altitude,.9-phase*.55)
    this.sky.material.uniforms.sunPosition.value.copy(direction)
    this.sun.position.copy(direction).multiplyScalar(60)
    const day=smooth(-.12,.28,elevation), sunset=day*(1-smooth(.06,.5,elevation)), lit=smooth(-.03,.12,elevation)
    this.sun.intensity=2.7*lit;this.sun.color.copy(mix('#ffe7c4','#ff8f4f',sunset))
    this.hemi.intensity=.34+1.2*day;this.hemi.color.copy(mix('#5b6fa6','#fffaff',day));this.hemi.groundColor.copy(mix('#1b2133','#a8b1b7',day))
    const fog=this.scene.fog as THREE.FogExp2
    fog.color.copy(mix('#101b30','#8fbfe2',day).lerp(new THREE.Color('#f0a982'),sunset*.7));fog.density=settings.fog
    ;(this.stars.material as THREE.PointsMaterial).opacity=1-smooth(-.05,.12,elevation)
    this.renderer.toneMappingExposure=settings.exposure*(.62+.28*day)
    glow.emissiveIntensity=1.6+6*(1-day)
    this.bloom.strength=settings.bloom
  }
  load(entries:Actor[],playing=false){
    this.objects.clear();this.live=[];this.collected=0;this.total=0
    for(const entry of entries){
      const object=model(entry);this.objects.add(object)
      const tags=entry.behaviors??[]
      if(entry.kind==='Spawn'&&playing)object.visible=false
      const solid=entry.kind!=='Spawn'&&!tags.includes('Collectible')&&entry.kind!=='Coin'&&!tags.includes('Hazard')
      if(playing&&entry.visible&&tags.includes('Collectible'))this.total++
      this.live.push({entry,object,base:object.position.clone(),bounds:new THREE.Box3().setFromObject(object),collected:false,moving:tags.includes('Spin')||tags.includes('Bob'),solid})
    }
  }
  animate(time:number,seconds:number){
    for(const actor of this.live){
      if(!actor.moving||!actor.entry.visible)continue
      const tags=actor.entry.behaviors!
      if(tags.includes('Spin'))actor.object.rotation.y+=seconds*2
      if(tags.includes('Bob'))actor.object.position.y=actor.base.y+Math.sin(time*2+actor.base.x)*.35
      actor.bounds.setFromObject(actor.object)
    }
  }
  respawn(){this.camera.position.copy(this.spawn);this.velocity=0}
  step(delta:THREE.Vector3,seconds:number,jump:boolean){
    this.move(delta)
    const point=this.camera.position, feet=point.y-1.7
    let ground=Math.hypot(point.x,point.z)<10.8?0:-Infinity, floor:Live|undefined
    for(const actor of this.live){
      const bounds=actor.bounds
      if(!actor.solid||!actor.entry.visible)continue
      if(point.x>bounds.min.x-.2&&point.x<bounds.max.x+.2&&point.z>bounds.min.z-.2&&point.z<bounds.max.z+.2&&bounds.max.y<=feet+.35&&bounds.max.y>ground){ground=bounds.max.y;floor=actor}
    }
    const grounded=feet<=ground+.02
    if(grounded&&floor?.entry.behaviors?.includes('JumpPad')){this.velocity=14.5;this.onEvent('pad')}
    else if(jump&&grounded)this.velocity=6
    this.velocity=Math.max(-40,this.velocity-16*seconds)
    let next=feet+this.velocity*seconds
    if(next<=ground){next=ground;this.velocity=Math.max(0,this.velocity)}
    point.y=next+1.7
    if(floor&&floor.moving&&grounded)point.y=floor.bounds.max.y+1.7
    if(next<-1.1){this.respawn();this.onEvent('respawn');return}
    const body=new THREE.Vector3(point.x,point.y-.9,point.z)
    for(const actor of this.live){
      if(!actor.entry.visible||actor.collected)continue
      const tags=actor.entry.behaviors??[]
      if(tags.includes('Collectible')&&actor.bounds.distanceToPoint(body)<.75){
        actor.collected=true;actor.object.visible=false;this.collected++
        this.onEvent(this.collected===this.total?'finish':'collect')
      }else if(tags.includes('Hazard')&&actor.bounds.distanceToPoint(body)<.6){this.respawn();this.onEvent('respawn');return}
    }
  }
  move(delta:THREE.Vector3){
    const point=this.camera.position
    for(const axis of ['x','z'] as const){
      const next=point.clone();next[axis]+=delta[axis]
      const blocked=this.live.some(({bounds,solid,entry})=>solid&&entry.visible&&bounds.max.y>point.y-1.35&&bounds.min.y<point.y+.15&&bounds.distanceToPoint(new THREE.Vector3(next.x,THREE.MathUtils.clamp(next.y,bounds.min.y,bounds.max.y),next.z))<.28)
      if(!blocked)point.copy(next)
    }
  }
  quality=2
  host!:HTMLElement
  setQuality(level:number){
    this.quality=THREE.MathUtils.clamp(level,0,2)
    const ratio=[.55,1,Math.min(devicePixelRatio,2)][this.quality]
    this.renderer.setPixelRatio(ratio);this.composer.setPixelRatio(ratio)
    this.renderer.setSize(this.host.clientWidth||1,this.host.clientHeight||1);this.composer.setSize(this.host.clientWidth||1,this.host.clientHeight||1)
    this.bloom.enabled=this.quality>0
    this.sun.shadow.mapSize.setScalar(this.quality>1?2048:1024);this.sun.shadow.map?.dispose();this.sun.shadow.map=null
  }
  get software(){
    const gl=this.renderer.getContext(), info=gl.getExtension('WEBGL_debug_renderer_info')
    return /swiftshader|llvmpipe|software/i.test(String(info?gl.getParameter(info.UNMASKED_RENDERER_WEBGL):''))
  }
  render(time:number){
    this.clock.value=time
    this.renderer.info.reset()
    this.composer.render()
  }
}
