import * as THREE from 'three'
import type Rapier from '@dimforge/rapier3d-compat'
import { defaultBody } from './body'
import type { Live } from './runtime'

let physics: typeof Rapier
let starting: Promise<void> | undefined
export function initializePhysics(){
  return starting ??= loadPhysics()
}
async function loadPhysics(){
  const {default:engine}=await import('@dimforge/rapier3d-compat')
  await engine.init()
  physics=engine
}

export async function createSimulation(actors:Live[],terrain:THREE.Mesh,withPlayer:boolean){
  await initializePhysics()
  if(!withPlayer&&typeof Worker!=='undefined'){
    try{return await WorkerSimulation.create(actors,terrain)}catch{/* fall back to main-thread Rapier */}
  }
  return new Simulation(actors,terrain,withPlayer)
}

function worldPose(object:THREE.Object3D){
  object.updateWorldMatrix(true,false)
  const position=new THREE.Vector3(),quaternion=new THREE.Quaternion()
  object.matrixWorld.decompose(position,quaternion,new THREE.Vector3())
  return {position,quaternion}
}
function writeWorldPose(object:THREE.Object3D,position:{x:number,y:number,z:number},quaternion:{x:number,y:number,z:number,w:number}){
  const parent=object.parent
  if(!parent){
    object.position.set(position.x,position.y,position.z)
    object.quaternion.set(quaternion.x,quaternion.y,quaternion.z,quaternion.w)
    return
  }
  parent.updateWorldMatrix(true,false)
  object.position.set(position.x,position.y,position.z).applyMatrix4(new THREE.Matrix4().copy(parent.matrixWorld).invert())
  const parentQuat=new THREE.Quaternion()
  parent.getWorldQuaternion(parentQuat).invert()
  object.quaternion.copy(parentQuat).multiply(new THREE.Quaternion(quaternion.x,quaternion.y,quaternion.z,quaternion.w))
}
function shapeFor({object,entry}:Live){
  const parent=object.parent
  const position=object.position.clone(),rotation=object.quaternion.clone(),scale=object.scale.clone()
  const fitted=object.getWorldScale(new THREE.Vector3())
  parent?.remove(object)
  object.position.setScalar(0);object.quaternion.identity();object.scale.copy(fitted)
  object.updateMatrixWorld(true)
  const bounds=new THREE.Box3().setFromObject(object)
  if(parent)parent.add(object)
  object.position.copy(position);object.quaternion.copy(rotation);object.scale.copy(scale);object.updateMatrixWorld(true)
  if(bounds.isEmpty())return
  const center=bounds.getCenter(new THREE.Vector3())
  const size=bounds.getSize(new THREE.Vector3()).multiplyScalar(.5).clampScalar(.01,10000)
  if(entry.kind==='Pad')return physics.ColliderDesc.cylinder(Math.max(.01,.095*Math.abs(fitted.y)),Math.max(size.x,size.z)).setTranslation(0,.095*fitted.y,0)
  if(entry.kind==='Sphere'&&Math.max(size.x,size.y,size.z)-Math.min(size.x,size.y,size.z)<.001)
    return physics.ColliderDesc.ball(size.x).setTranslation(center.x,center.y,center.z)
  if(entry.kind==='Tower'||entry.kind==='Pine'||entry.kind==='Column')
    return physics.ColliderDesc.cylinder(size.y,Math.max(size.x,size.z)*(entry.kind==='Pine'?.28:1)).setTranslation(center.x,center.y,center.z)
  return physics.ColliderDesc.cuboid(size.x,size.y,size.z).setTranslation(center.x,center.y,center.z)
}

export class Simulation {
  world=new physics.World({x:0,y:-16,z:0})
  controller=this.world.createCharacterController(.012)
  player?:Rapier.Collider
  bodies=new Map<Live,Rapier.RigidBody>()
  pads=new Set<number>()
  colliderNames=new Map<number,string>()
  grounded=false
  pad=false
  velocity=0
  constructor(actors:Live[],terrain:THREE.Mesh,withPlayer:boolean){
    this.world.timestep=1/60
    const geometry=terrain.geometry
    terrain.updateMatrixWorld()
    const vertices=geometry.getAttribute('position').clone().applyMatrix4(terrain.matrixWorld)
    const indices=geometry.index?.array??Array.from({length:vertices.count},(_,index)=>index)
    this.world.createCollider(physics.ColliderDesc.trimesh(new Float32Array(vertices.array),new Uint32Array(indices)))
    for(const actor of actors)this.include(actor)
    if(withPlayer){
      const body=this.world.createRigidBody(physics.RigidBodyDesc.kinematicPositionBased())
      this.player=this.world.createCollider(physics.ColliderDesc.capsule(.61,.29).setFriction(0),body)
      this.controller.enableAutostep(.32,.2,false)
      this.controller.enableSnapToGround(.15)
      this.controller.setApplyImpulsesToDynamicBodies(true)
      this.controller.setCharacterMass(65)
    }
    this.world.updateSceneQueries()
  }
  reset(eye:THREE.Vector3){
    this.velocity=0;this.grounded=false;this.pad=false
    this.player?.parent()?.setTranslation({x:eye.x,y:eye.y-.8,z:eye.z},true)
    this.world.propagateModifiedBodyPositionsToColliders();this.world.updateSceneQueries()
  }
  move(eye:THREE.Vector3,delta:THREE.Vector3,jump:boolean){
    if(!this.player)return false
    const launch=this.grounded&&this.pad
    if(launch)this.velocity=14.5
    else if(jump&&this.grounded)this.velocity=6
    this.velocity=Math.max(-40,this.velocity-16/60)
    const controller=this.controller
    controller.computeColliderMovement(this.player,{x:delta.x,y:this.velocity/60,z:delta.z})
    const motion=controller.computedMovement()
    this.grounded=controller.computedGrounded()&&this.velocity<=0
    this.pad=false
    for(let index=0;index<controller.numComputedCollisions();index++){
      const hit=controller.computedCollision(index)
      if(hit?.collider&&hit.normal1.y>.5&&this.pads.has(hit.collider.handle))this.pad=true
      if(hit&&hit.normal1.y<-.5)this.velocity=Math.min(0,this.velocity)
    }
    if(this.grounded)this.velocity=0
    eye.add(motion)
    this.player.parent()!.setNextKinematicTranslation({x:eye.x,y:eye.y-.8,z:eye.z})
    return launch
  }
  contactReport(){
    const hits:{name:string,nx:number,ny:number,nz:number}[]=[]
    const controller=this.controller
    for(let index=0;index<controller.numComputedCollisions();index++){
      const hit=controller.computedCollision(index)
      if(!hit)continue
      const handle=hit.collider?.handle
      hits.push({
        name:handle===undefined?'unknown':(this.colliderNames.get(handle)??'terrain'),
        nx:+hit.normal1.x.toFixed(3),ny:+hit.normal1.y.toFixed(3),nz:+hit.normal1.z.toFixed(3),
      })
    }
    return {grounded:this.grounded,hits}
  }
  advance(){
    for(const [{object},body] of this.bodies)if(body.isKinematic()){
      const pose=worldPose(object)
      body.setNextKinematicTranslation(pose.position);body.setNextKinematicRotation(pose.quaternion)
    }
    this.world.step()
    for(const [{object,bounds},body] of this.bodies)if(body.isDynamic()){
      writeWorldPose(object,body.translation(),body.rotation());bounds.setFromObject(object)
    }
  }
  follow(actor:Live){
    const body=this.bodies.get(actor)
    if(!body)return false
    const pose=worldPose(actor.object), t=body.translation(), r=body.rotation(), q=pose.quaternion
    if(Math.abs(t.x-pose.position.x)+Math.abs(t.y-pose.position.y)+Math.abs(t.z-pose.position.z)<1e-4&&Math.abs(r.x-q.x)+Math.abs(r.y-q.y)+Math.abs(r.z-q.z)+Math.abs(r.w-q.w)<1e-4)return false
    if(body.isDynamic()){body.setLinvel({x:0,y:0,z:0},false);body.setAngvel({x:0,y:0,z:0},false)}
    if(body.isKinematic()){body.setNextKinematicTranslation(pose.position);body.setNextKinematicRotation(q)}
    else{body.setTranslation(pose.position,true);body.setRotation(q,true)}
    return true
  }
  flush(){this.world.propagateModifiedBodyPositionsToColliders();this.world.updateSceneQueries()}
  include(actor:Live){
    const {entry,object,solid,moving}=actor
    const settings=entry.body??defaultBody
    if(!solid||!entry.visible||settings.mode==='none'||this.bodies.has(actor))return
    const shape=shapeFor(actor)
    if(!shape)return
    const descriptor=settings.mode==='dynamic'?physics.RigidBodyDesc.dynamic().setCcdEnabled(true):
      moving?physics.RigidBodyDesc.kinematicPositionBased():physics.RigidBodyDesc.fixed()
    const pose=worldPose(object)
    const body=this.world.createRigidBody(descriptor.setTranslation(pose.position.x,pose.position.y,pose.position.z).setRotation(pose.quaternion))
    const collider=this.world.createCollider(shape.setMass(settings.mass).setFriction(settings.friction).setRestitution(settings.bounce),body)
    if(entry.behaviors?.includes('JumpPad'))this.pads.add(collider.handle)
    this.colliderNames.set(collider.handle,entry.name||entry.kind)
    this.bodies.set(actor,body)
    this.world.updateSceneQueries()
  }
  remove(actor:Live){
    const body=this.bodies.get(actor)
    if(!body)return
    const handles:number[]=[]
    for(let index=0;index<body.numColliders();index++)handles.push(body.collider(index).handle)
    this.world.removeRigidBody(body)
    for(const handle of handles){this.pads.delete(handle);this.colliderNames.delete(handle)}
    this.bodies.delete(actor)
    this.world.updateSceneQueries()
  }
  impulse(actor:Live,x:number,y:number,z:number){
    const body=this.bodies.get(actor)
    if(!body?.isDynamic())return false
    body.applyImpulse({x,y,z},true)
    return true
  }
  dispose(){this.world.free()}
}

class ProxyBody{constructor(readonly dynamic:boolean,readonly kinematic:boolean){}isDynamic(){return this.dynamic}isKinematic(){return this.kinematic}}

export class WorkerSimulation{
  controller={enableAutostep:()=>{},enableSnapToGround:()=>{},setApplyImpulsesToDynamicBodies:()=>{},setCharacterMass:()=>{},computeColliderMovement:()=>{},computedMovement:()=>({x:0,y:0,z:0}),computedGrounded:()=>false,numComputedCollisions:()=>0,computedCollision:()=>null}
  player?:undefined
  bodies=new Map<Live,ProxyBody>()
  pads=new Set<number>()
  grounded=false
  pad=false
  velocity=0
  private worker!:Worker
  private slot=new Map<Live,number>()
  private dynamicOrder:Live[]=[]
  private pendingPoses?:Float32Array
  private ready=false

  private constructor(){}

  static async create(actors:Live[],terrain:THREE.Mesh){
    const sim=new WorkerSimulation()
    const geometry=terrain.geometry
    terrain.updateMatrixWorld()
    const vertices=new Float32Array(geometry.getAttribute('position').clone().applyMatrix4(terrain.matrixWorld).array)
    const indexArray=geometry.index?.array??Array.from({length:vertices.length/3},(_,index)=>index)
    const indices=new Uint32Array(indexArray)
    const payload:Record<string,unknown>[]=[]
    for(const actor of actors){
      const {entry,object,solid,moving}=actor
      const settings=entry.body??defaultBody
      if(!solid||!entry.visible||settings.mode==='none')continue
      const pose=worldPose(object)
      const scale=object.getWorldScale(new THREE.Vector3())
      const mode=settings.mode==='dynamic'?'dynamic':moving?'kinematic':'static'
      const slot=payload.length
      sim.slot.set(actor,slot)
      sim.bodies.set(actor,new ProxyBody(mode==='dynamic',mode==='kinematic'))
      if(mode==='dynamic')sim.dynamicOrder.push(actor)
      payload.push({
        kind:entry.kind,
        scale:[scale.x,scale.y,scale.z],
        position:[pose.position.x,pose.position.y,pose.position.z],
        rotation:[pose.quaternion.x,pose.quaternion.y,pose.quaternion.z,pose.quaternion.w],
        mode,mass:settings.mass,friction:settings.friction,bounce:settings.bounce,
        pad:!!entry.behaviors?.includes('JumpPad'),
      })
    }
    const worker=new Worker(new URL('./physics-step.worker.ts',import.meta.url),{type:'module'})
    await new Promise<void>((resolve,reject)=>{
      const timer=setTimeout(()=>reject(new Error('physics worker timeout')),12000)
      worker.onmessage=event=>{
        if(event.data?.type==='ready'){clearTimeout(timer);sim.ready=true;resolve()}
        if(event.data?.type==='poses')sim.pendingPoses=event.data.buffer as Float32Array
      }
      worker.onerror=error=>{clearTimeout(timer);reject(error)}
      worker.postMessage({type:'init',terrain:{vertices,indices},bodies:payload},[vertices.buffer,indices.buffer])
    })
    sim.worker=worker
    return sim
  }

  reset(){this.velocity=0;this.grounded=false;this.pad=false}
  move(){return false}
  advance(){
    if(!this.ready)return
    this.applyPendingPoses()
    const kinematic:Record<string,unknown>[]=[]
    for(const [actor,slot] of this.slot){
      const proxy=this.bodies.get(actor)
      if(!proxy?.isKinematic())continue
      const pose=worldPose(actor.object)
      kinematic.push({
        index:slot,
        position:[pose.position.x,pose.position.y,pose.position.z],
        rotation:[pose.quaternion.x,pose.quaternion.y,pose.quaternion.z,pose.quaternion.w],
      })
    }
    this.worker.postMessage({type:'step',kinematic})
  }
  private applyPendingPoses(){
    const buffer=this.pendingPoses
    if(!buffer)return
    this.dynamicOrder.forEach((actor,index)=>{
      const base=index*7
      writeWorldPose(actor.object,{x:buffer[base],y:buffer[base+1],z:buffer[base+2]},{x:buffer[base+3],y:buffer[base+4],z:buffer[base+5],w:buffer[base+6]})
      actor.bounds.setFromObject(actor.object)
    })
    this.pendingPoses=undefined
  }
  follow(actor:Live){
    if(!this.bodies.get(actor)?.isDynamic())return false
    const pose=worldPose(actor.object)
    actor.object.position.copy(pose.position)
    actor.object.quaternion.copy(pose.quaternion)
    return true
  }
  flush(){}
  include(){}
  remove(actor:Live){this.bodies.delete(actor);this.slot.delete(actor)}
  impulse(){return false}
  dispose(){this.worker?.terminate()}
}
