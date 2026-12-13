import * as THREE from 'three'

export const kinds = ['Tower', 'Pine', 'Boulder', 'Crate', 'Platform', 'Sphere', 'Lamp', 'Spawn'] as const
export type Kind = typeof kinds[number]
export type Actor = {kind:Kind,name:string,color:string,position:number[],rotation:number[],scale:number[],visible:boolean}
const colors = ['#e9dfbe','#386b51','#85878a','#b47846','#acaaa2','#e89447','#ffb957','#53dcaf']
export function actor(kind:Kind, x=0,z=0):Actor {
  return {kind,name:kind,color:colors[kinds.indexOf(kind)],position:[x,0,z],rotation:[0,0,0],scale:[1,1,1],visible:true}
}
export function starter(){
  const actors=[actor('Tower'),actor('Spawn',0,8),actor('Crate',3,2),actor('Crate',4.2,2.3)]
  for(const [x,z,size] of [[-5,1,1.4],[-4,3,.8],[-6,-3,1.1],[4,-4,1.5],[5,-2,1],[6,1,.7],[-7,4,.6],[7,3,1],[2,-6,.9]]){
    actors.push({...actor('Pine',x,z),scale:[size,size,size]})
  }
  for(let index=0;index<13;index++){
    const angle=index*2.4, size=.45+index%4*.28
    actors.push({...actor('Boulder',Math.cos(angle)*8,Math.sin(angle)*7),scale:[size,size,size]})
  }
  actors.forEach((entry,index)=>entry.name+=` ${String(index+1).padStart(2,'0')}`)
  return actors
}
const box=new THREE.BoxGeometry(), rock=new THREE.DodecahedronGeometry(1), ball=new THREE.SphereGeometry(.5,32,16)
const cylinder=new THREE.CylinderGeometry(1,1,1,16),cone=new THREE.ConeGeometry(1,1,9)
const paints=new Map<string,THREE.MeshStandardMaterial>()
function paint(color:string,flat=true){
  const key=color+flat
  if(!paints.has(key)) paints.set(key,new THREE.MeshStandardMaterial({color,flatShading:flat}))
  return paints.get(key)!
}
function mesh(parent:THREE.Object3D,shape:THREE.BufferGeometry,color:string,x:number,y:number,z:number,width:number,height:number,depth:number){
  const object=new THREE.Mesh(shape,paint(color,shape!==ball))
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
        if(tier) mesh(root,box,dark,0,1.25+tier*1.7,radius,.38,.75,.1)
      }
      mesh(root,box,dark,0,1.35,1.64,.94,1.86,.18)
      mesh(root,box,red,0,2.35,1.8,1.22,.15,.65)
      mesh(root,cylinder,dark,0,7.25,0,1.86,.24,1.86)
      mesh(root,cylinder,'#ffcf69',0,8.12,0,1,1.55,1).material!.emissive.set('#ff9911')
      for(let index=0;index<12;index++){
        const angle=index*Math.PI/6
        for(const radius of [1,1.75]) mesh(root,box,dark,Math.cos(angle)*radius,radius===1?8.1:7.8,Math.sin(angle)*radius,.075,radius===1?1.6:.9,.075)
      }
      mesh(root,new THREE.TorusGeometry(1.75,.05,6,24),dark,0,8.25,0,1,1,1).rotation.x=Math.PI/2
      mesh(root,cone,red,0,9.55,0,1.6,1.45,1.6)
      mesh(root,cylinder,dark,0,10.48,0,.055,1.3,.055);break
    }
    case 'Pine':
      mesh(root,cylinder,'#684638',0,.8,0,.18,1.6,.18)
      for(let layer=0;layer<3;layer++) mesh(root,cone,color,0,1.9+layer*.88,0,1.22-layer*.22,2.6,1.22-layer*.22)
      break
    case 'Boulder': mesh(root,rock,color,0,.36,0,1,.79,.91).rotation.y=entry.position[0];break
    case 'Crate':
      mesh(root,box,color,0,.55,0,1.1,1.1,1.1)
      root.add(new THREE.LineSegments(new THREE.EdgesGeometry(box),new THREE.LineBasicMaterial({color:dark})).translateY(.55));root.children[1].scale.setScalar(1.11);break
    case 'Platform': mesh(root,box,color,0,.2,0,4,.4,4);break
    case 'Sphere': mesh(root,ball,color,0,.5,0,1,1,1);break
    case 'Lamp': {
      mesh(root,cylinder,dark,0,1,0,.07,2,.07);mesh(root,ball,color,0,2,0,.55,.55,.55)
      const light=new THREE.PointLight(color,18,8);light.position.y=2;root.add(light);break
    }
    case 'Spawn': mesh(root,cone,color,0,.65,0,.32,.9,.32).rotation.x=Math.PI;break
  }
  root.position.fromArray(entry.position);root.rotation.set(...entry.rotation as [number,number,number]);root.scale.fromArray(entry.scale);root.visible=entry.visible
  return root
}

export class World {
  scene=new THREE.Scene()
  camera=new THREE.PerspectiveCamera(48,1,.05,350)
  renderer=new THREE.WebGLRenderer({antialias:true})
  objects=new THREE.Group()
  obstacles:THREE.Box3[]=[]
  constructor(host:HTMLElement){
    const {scene,renderer,camera}=this
    renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap
    host.append(renderer.domElement)
    new ResizeObserver(()=>{camera.aspect=host.clientWidth/host.clientHeight;camera.updateProjectionMatrix();renderer.setSize(host.clientWidth,host.clientHeight)}).observe(host)
    scene.background=new THREE.Color('#9ac9ec');scene.fog=new THREE.FogExp2('#b7daec',.019)
    scene.add(this.objects,new THREE.HemisphereLight(0xfffaff,0xa8b1b7,1.65))
    const sun=new THREE.DirectionalLight(0xffe4ba,2.35);sun.position.set(-12,18,9);sun.castShadow=true
    Object.assign(sun.shadow.camera,{left:-17,right:17,top:17,bottom:-17});sun.shadow.mapSize.set(2048,2048);sun.shadow.normalBias=.025;scene.add(sun)
    mesh(scene,cylinder,'#93ad56',0,-.6,0,11,1.2,11)
    mesh(scene,box,'#348fa3',0,-1.55,0,300,.1,300).castShadow=false
    let seed=81
    const random=()=> (seed=seed*16807%2147483647)/2147483647
    const batches=new Map<string,{shape:THREE.BufferGeometry,color:string,shadow:boolean,matrices:THREE.Matrix4[]}>()
    const place=(shape:THREE.BufferGeometry,color:string,x:number,y:number,z:number,width:number,height:number,depth:number,turn=0,shadow=true)=>{
      const key=shape.uuid+color+shadow
      if(!batches.has(key))batches.set(key,{shape,color,shadow,matrices:[]})
      batches.get(key)!.matrices.push(new THREE.Matrix4().compose(new THREE.Vector3(x,y,z),new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),turn),new THREE.Vector3(width,height,depth)))
    }
    for(let index=0;index<65;index++){
      const angle=index*2.4, distance=36+random()*50, height=6+random()*27
      place(rock,'#50728a',Math.cos(angle)*distance,-5,Math.sin(angle)*distance,14,height,13,angle,false)
      place(rock,index%2?'#656972':'#898783',Math.cos(angle)*10,-1.55,Math.sin(angle)*10,1+random(),1.65+random()*.6,1.45)
    }
    for(let index=0;index<180;index++)place(box,'#8dd2cb',random()*70-35,-1.49,random()*70-35,random()*3,.01,.1,0,false)
    for(let index=0;index<23;index++)place(rock,'#d3b679',Math.sin(index*.25),.008,2+index*.37,1,.025,.69,0,false)
    for(let index=0;index<450;index++){
      const x=random()*20-10,z=random()*20-10
      if(Math.hypot(x,z)<9.9 && (z<1||Math.abs(x-Math.sin((z-2)*.67))>1))place(cone,index%5?'#698d37':'#ffe087',x,.1,z,.11,.2+random()*.3,.11,0,false)
    }
    for(const {shape,color,shadow,matrices} of batches.values()){
      const instanced=new THREE.InstancedMesh(shape,paint(color),matrices.length)
      matrices.forEach((matrix,index)=>instanced.setMatrixAt(index,matrix))
      instanced.castShadow=shadow;instanced.receiveShadow=true;scene.add(instanced)
    }
  }
  load(entries:Actor[],playing=false){
    this.objects.clear();this.obstacles=[]
    for(const entry of entries){
      const object=model(entry);this.objects.add(object)
      if(entry.kind==='Spawn'){if(playing)object.visible=false;continue}
      if(playing&&entry.visible)this.obstacles.push(new THREE.Box3().setFromObject(object))
    }
  }
  velocity=0
  step(delta:THREE.Vector3,seconds:number,jump:boolean){
    this.move(delta)
    const point=this.camera.position, feet=point.y-1.7
    let ground=0
    for(const bounds of this.obstacles)if(point.x>bounds.min.x-.2&&point.x<bounds.max.x+.2&&point.z>bounds.min.z-.2&&point.z<bounds.max.z+.2&&bounds.max.y<=feet+.35)ground=Math.max(ground,bounds.max.y)
    if(jump&&feet<=ground+.01)this.velocity=5.6
    this.velocity-=15*seconds
    let next=feet+this.velocity*seconds
    if(next<=ground){next=ground;this.velocity=0}
    point.y=next+1.7
  }
  move(delta:THREE.Vector3){
    const point=this.camera.position
    for(const axis of ['x','z'] as const){
      const next=point.clone();next[axis]+=delta[axis]
      if(Math.hypot(next.x,next.z)<10.4&&!this.obstacles.some(bounds=>bounds.max.y>point.y-1.35&&bounds.min.y<point.y+.15&&bounds.distanceToPoint(new THREE.Vector3(next.x,THREE.MathUtils.clamp(next.y,bounds.min.y,bounds.max.y),next.z))<.24))point.copy(next)
    }
  }
}
