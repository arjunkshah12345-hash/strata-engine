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
  return new Simulation(actors,terrain,withPlayer)
}

function shapeFor({object,entry}:Live){
  const position=object.position.clone(), rotation=object.quaternion.clone()
  object.position.setScalar(0);object.quaternion.identity()
  const bounds=new THREE.Box3().setFromObject(object)
  object.position.copy(position);object.quaternion.copy(rotation);object.updateMatrixWorld(true)
  if(bounds.isEmpty())return
  const center=bounds.getCenter(new THREE.Vector3())
  const size=bounds.getSize(new THREE.Vector3()).multiplyScalar(.5).clampScalar(.01,10000)
  if(entry.kind==='Pad')return physics.ColliderDesc.cylinder(Math.max(.01,.095*Math.abs(object.scale.y)),Math.max(size.x,size.z)).setTranslation(0,.095*object.scale.y,0)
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
  advance(){
    for(const [{object},body] of this.bodies)if(body.isKinematic()){
      body.setNextKinematicTranslation(object.position);body.setNextKinematicRotation(object.quaternion)
    }
    this.world.step()
    for(const [{object,bounds},body] of this.bodies)if(body.isDynamic()){
      object.position.copy(body.translation());object.quaternion.copy(body.rotation());bounds.setFromObject(object)
    }
  }
  follow(actor:Live){
    const body=this.bodies.get(actor)
    if(!body)return false
    const {x,y,z}=actor.object.position, q=actor.object.quaternion, t=body.translation(), r=body.rotation()
    if(Math.abs(t.x-x)+Math.abs(t.y-y)+Math.abs(t.z-z)<1e-4&&Math.abs(r.x-q.x)+Math.abs(r.y-q.y)+Math.abs(r.z-q.z)+Math.abs(r.w-q.w)<1e-4)return false
    if(body.isDynamic()){body.setLinvel({x:0,y:0,z:0},false);body.setAngvel({x:0,y:0,z:0},false)}
    if(body.isKinematic()){body.setNextKinematicTranslation(actor.object.position);body.setNextKinematicRotation(q)}
    else{body.setTranslation(actor.object.position,true);body.setRotation(q,true)}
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
    const {x,y,z}=object.position
    const body=this.world.createRigidBody(descriptor.setTranslation(x,y,z).setRotation(object.quaternion))
    const collider=this.world.createCollider(shape.setMass(settings.mass).setFriction(settings.friction).setRestitution(settings.bounce),body)
    if(entry.behaviors?.includes('JumpPad'))this.pads.add(collider.handle)
    this.bodies.set(actor,body)
    this.world.updateSceneQueries()
  }
  remove(actor:Live){
    const body=this.bodies.get(actor)
    if(!body)return
    const handles:number[]=[]
    for(let index=0;index<body.numColliders();index++)handles.push(body.collider(index).handle)
    this.world.removeRigidBody(body)
    for(const handle of handles)this.pads.delete(handle)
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
