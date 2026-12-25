import * as THREE from 'three'
import { Sky } from 'three/examples/jsm/objects/Sky.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { OutlinePass } from 'three/examples/jsm/postprocessing/OutlinePass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { SSAOPass } from 'three/examples/jsm/postprocessing/SSAOPass.js'
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js'

import { TerrainSurface, type Terrain } from './terrain'
import { createLook, type Look } from './look'
import { buildValleyBackdropMountains } from './backdrop-mountains'
import { buildValleyWorldComposition, tickValleyBirds } from './valley-world'
import { cachedHdriTexture, hdriExposureScale, loadHdriEnvironment, valleyBackdropMountainMaterial } from './pbr'
import { defaultBody, type BodySettings } from './body'
import type { Simulation, WorkerSimulation } from './physics'
import { instantiateModel, tickModel } from './models'
import { beginActorAudio, bindListener, playActorSound, retainAudio, stopActorAudio } from './audio'
import { actorUsesArt } from './builtin-assets'
import { applyPawnSecondary, disposeCharacter, makeCharacter, pawnLocomotionState, posePawnIdle, tickPawn } from './pawn'
import { createEmitter, tickEmitters } from './particles'
import { bindScripts, type ScriptSession } from './scripting'
import { strataWindTime } from './sun-sync'
import { hasBlueprint, type Blueprint } from './blueprint/graph'
import { bindBlueprints, type BlueprintSession, type SpawnResult } from './blueprint/interpret'
import { ensureActors, linkObjects, writeWorldPosition } from './hierarchy'
import { buildSession, isSlab, isWall, tickEnemy, type AiSession, type Box, type Point } from './ai'
import { StaticBatcher, applyShadowCasters, installActorLod, updateScenePerf, type PerfStats } from './perf'
import type { GameVar } from './variables'
import { VarStore } from './variables'
import type { HudWidget } from './hud'
import { buildValleyScene } from './valley-scene'

export const kinds = ['Tower','Pine','Boulder','Crate','Platform','Sphere','Lamp','Spawn','Coin','Pad','Column','Directional','Point','Spot','Model','PlayerStart','Emitter','Enemy','Waypoint'] as const
export type Kind = typeof kinds[number]
export type PawnMode = 'first' | 'third'
export const behaviors = ['Spin','Bob','Collectible','JumpPad','Hazard','Target'] as const
export type Behavior = typeof behaviors[number]
export const behaviorHelp:Record<Behavior,string> = {
  Spin:'Turns around its up axis during play',
  Bob:'Floats up and down during play',
  Collectible:'Picked up on touch; collect all to finish',
  JumpPad:'Launches the player high into the air',
  Hazard:'Sends the player back to the spawn point',
  Target:'Cleared by a click in first person. Counts toward the finish with collectibles',
}
export type Actor = {kind:Kind,name:string,color:string,position:number[],rotation:number[],scale:number[],visible:boolean,behaviors?:Behavior[],asset?:string,animation?:string,loop?:boolean,body?:BodySettings,script?:string,blueprint?:Blueprint,intensity?:number,shadows?:boolean,angle?:number,metalness?:number,roughness?:number,emissive?:string,emissiveIntensity?:number,map?:string,pawn?:PawnMode,emitRate?:number,emitLife?:number,emitVelocity?:number[],emitSize?:number,audio?:string,audioPlayOnStart?:boolean,audioLoop?:boolean,id?:string,parent?:string,sight?:number,speed?:number,catchRadius?:number,patrol?:string[]}
export type Settings = {time:number,cycle:boolean,fog:number,bloom:number,exposure:number,ssao:boolean,dof:boolean,dofFocus:number,dofAperture:number,vignette:boolean,vignetteStrength:number,grade:boolean,contrast:number,saturation:number,temperature:number,shadows:number,ibl?:string,envIntensity?:number}
export type Prefab = {id:string,name:string,actors:Actor[]}
export type CameraBookmark = {position:number[],target:number[]}
export type Level = {id:string,name:string,settings:Settings,actors:Actor[],terrain?:Terrain,variables?:GameVar[],hud?:HudWidget[]}
export type Scene = {version:2,name:string,settings:Settings,actors:Actor[],terrain?:Terrain,prefabs?:Prefab[],bookmarks?:(CameraBookmark|null)[],variables?:GameVar[],hud?:HudWidget[],levelId?:string,levelName?:string,levels?:Level[]}
export const defaultSettings = ():Settings => ({time:15.5,cycle:false,fog:.0085,bloom:.55,exposure:1,ssao:true,dof:false,dofFocus:28,dofAperture:.005,vignette:false,vignetteStrength:.45,grade:false,contrast:1,saturation:1,temperature:0,shadows:3})
const settingFlags = ['cycle','ssao','dof','vignette','grade'] as const
export function normalizeSettings(input?:Partial<Settings>):Settings {
  const base=defaultSettings(), source=input??{}
  const flag=(key:typeof settingFlags[number])=>typeof source[key]==='boolean'?source[key]:base[key]
  const num=(value:unknown,min:number,max:number,fallback:number)=>typeof value==='number'&&Number.isFinite(value)?THREE.MathUtils.clamp(value,min,max):fallback
  return {
    time:num(source.time,0,24,base.time), cycle:flag('cycle'), fog:num(source.fog,0,.06,base.fog), bloom:num(source.bloom,0,3,base.bloom), exposure:num(source.exposure,.2,3,base.exposure),
    ssao:flag('ssao'), dof:flag('dof'), dofFocus:num(source.dofFocus,.4,80,base.dofFocus), dofAperture:num(source.dofAperture,0,.04,base.dofAperture),
    vignette:flag('vignette'), vignetteStrength:num(source.vignetteStrength,0,1,base.vignetteStrength), grade:flag('grade'),
    contrast:num(source.contrast,.4,2,base.contrast), saturation:num(source.saturation,0,2,base.saturation), temperature:num(source.temperature,-1,1,base.temperature),
    shadows:Math.round(num(source.shadows,0,3,base.shadows)),
    ibl:typeof source.ibl==='string'&&source.ibl?source.ibl:base.ibl,
    envIntensity:num(source.envIntensity,0,2.5,base.envIntensity??.72),
  }
}
const gradeShader={
  name:'StrataGrade',
  uniforms:{tDiffuse:{value:null},contrast:{value:1},saturation:{value:1},temperature:{value:0},vignette:{value:0},gradeOn:{value:0},vignetteOn:{value:0},aoOn:{value:0}},
  vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
  fragmentShader:`varying vec2 vUv;uniform sampler2D tDiffuse;uniform float contrast;uniform float saturation;uniform float temperature;uniform float vignette;uniform float gradeOn;uniform float vignetteOn;uniform float aoOn;
    vec3 strataAcesApprox( vec3 x ) {
      x = max( x, vec3( 0.0 ) );
      vec3 a = x * ( 2.51 * x + 0.03 );
      vec3 b = x * ( 2.43 * x + 0.59 ) + 0.14;
      return clamp( a / b, 0.0, 1.0 );
    }
    void main(){
      vec3 color=texture2D(tDiffuse,vUv).rgb;
      if(aoOn>.5){
        float strataAo = smoothstep( 0.12, 0.78, vUv.y );
        color *= mix( 0.84, 1.0, strataAo );
        float strataContact = 1.0 - smoothstep( 0.0, 0.22, length( ( vUv - vec2( 0.5, 0.38 ) ) * vec2( 1.4, 1.0 ) ) );
        color *= mix( 1.0, 0.72, strataContact * 0.35 );
      }
      if(gradeOn>.5){
        float luma=dot(color,vec3(.2126,.7152,.0722));
        color = mix( color, color * vec3( 0.94, 1.05, 0.98 ), smoothstep( 0.08, 0.42, luma ) * 0.35 );
        color = mix( color, color * vec3( 0.98, 1.04, 1.06 ), ( 1.0 - smoothstep( 0.02, 0.55, luma ) ) * 0.42 );
        color*=vec3(1.0+temperature*.11,1.0+ temperature * 0.02,1.0-temperature*.14);
        float maxC = max( max( color.r, color.g ), color.b );
        color = mix( color, color * vec3( 0.94, 1.08, 0.9 ), smoothstep( 0.22, 0.72, color.g - color.r * 0.45 ) * 0.28 );
        color = mix( color, color * vec3( 0.92, 0.98, 1.08 ), smoothstep( 0.28, 0.85, color.b - color.r ) * 0.22 );
        luma=dot(color,vec3(.2126,.7152,.0722));
        color=mix(vec3(luma),color,saturation);
        color = strataAcesApprox( color * 1.04 );
        color=mix(color,pow(max(color,0.0)/.18,vec3(contrast))*.18,.65);
      }
      if(vignetteOn>.5){
        vec2 p=vUv*2.0-1.0;
        float edge=smoothstep(.35,1.35,dot(p*vec2(1.0,.82),p*vec2(1.0,.82)));
        color*=mix(1.0,1.0-edge,vignette);
      }
      gl_FragColor=vec4(max(color,0.0),1.0);
    }`,
}

const hdrClampShader={
  name:'StrataHdrClamp',
  uniforms:{tDiffuse:{value:null},maxValue:{value:12}},
  vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
  fragmentShader:`varying vec2 vUv;uniform sampler2D tDiffuse;uniform float maxValue;
    void main(){
      vec4 texel=texture2D(tDiffuse,vUv);
      vec3 color=texel.rgb;
      if(!(color.r>=0.0)||!(color.g>=0.0)||!(color.b>=0.0))color=vec3(0.0);
      gl_FragColor=vec4(min(color,vec3(maxValue)),texel.a);
    }`,
}

const godRayShader={
  name:'StrataGodRays',
  uniforms:{tDiffuse:{value:null},sunUv:{value:new THREE.Vector2(0.62,0.28)},sunStrength:{value:0},sunVisible:{value:0}},
  vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
  fragmentShader:`varying vec2 vUv;uniform sampler2D tDiffuse;uniform vec2 sunUv;uniform float sunStrength;uniform float sunVisible;
    void main(){
      vec3 color = texture2D( tDiffuse, vUv ).rgb;
      if ( sunVisible > 0.5 && sunStrength > 0.001 ) {
        vec2 dir = sunUv - vUv;
        float dist = length( dir );
        vec3 accum = vec3( 0.0 );
        float weight = 0.0;
        for ( int i = 0; i < 7; i++ ) {
          float t = float( i + 1 ) / 7.0;
          vec2 sampleUv = vUv + dir * t * 0.55;
          float lum = dot( texture2D( tDiffuse, sampleUv ).rgb, vec3( 0.33, 0.55, 0.22 ) );
          float w = 1.0 - t * 0.82;
          accum += vec3( lum ) * w;
          weight += w;
        }
        float rays = accum.r / max( weight, 0.001 );
        float shaft = pow( max( dot( normalize( dir ), vec2( 0.0, 1.0 ) ), 0.0 ), 5.5 );
        shaft *= 1.0 - smoothstep( 0.02, 0.55, dist );
        shaft *= smoothstep( -0.15, 0.35, sunUv.y );
        color += vec3( 1.0, 0.94, 0.82 ) * rays * shaft * sunStrength * 0.52;
      }
      gl_FragColor = vec4( color, 1.0 );
    }`,
}

const colors = ['#e9dfbe','#386b51','#85878a','#b47846','#acaaa2','#e89447','#ffb957','#53dcaf','#ffc83d','#38e2c4','#cfc6b4','#ffd27a','#fff1c9','#ffb25a','#ffffff','#6ee7b7','#ffd166','#e23b4a','#7eb6ff']
const defaults:Partial<Record<Kind,Behavior[]>> = {Coin:['Collectible','Spin'],Pad:['JumpPad']}
export function actor(kind:Kind, x=0, z=0, y=0):Actor {
  const entry:Actor = {kind,name:kind,color:colors[kinds.indexOf(kind)],position:[x,y,z],rotation:[0,0,0],scale:[1,1,1],visible:true,behaviors:[...defaults[kind]??[]]}
  if(kind==='PlayerStart'){entry.name='Player Start';entry.pawn='first'}
  if(kind==='Emitter'){entry.emitRate=24;entry.emitLife=1.6;entry.emitVelocity=[0,3,0];entry.emitSize=.16}
  if(kind==='Enemy'){entry.name='Enemy';entry.sight=8;entry.speed=2.4;entry.catchRadius=1.2;entry.body={...defaultBody,mode:'none'}}
  if(kind==='Waypoint'){entry.name='Waypoint';entry.body={...defaultBody,mode:'none'}}
  return entry
}
export function playerAnchor(entries:Actor[]){
  const start=entries.find(entry=>entry.visible&&entry.kind==='PlayerStart')??entries.find(entry=>entry.visible&&entry.kind==='Spawn')
  const pawn:PawnMode=start?.kind==='PlayerStart'&&start.pawn==='third'?'third':'first'
  return {position:start?.position??[0,0,8],yaw:start?.rotation[1]??0,pawn,color:start?.color??'#6ee7b7'}
}
const numbered = (actors:Actor[]) => {actors.forEach((entry,index)=>entry.name+=` ${String(index+1).padStart(2,'0')}`);return actors}

function spinGraph():Blueprint {
  return {
    nodes:[
      {id:'tick',type:'OnTick',x:80,y:80},
      {id:'mul',type:'Multiply',x:340,y:80,values:{a:0,b:140}},
      {id:'rot',type:'Rotate',x:600,y:60,values:{x:0,y:0,z:0}},
    ],
    wires:[
      {id:'w1',from:'tick',fromPin:'then',to:'rot',toPin:'exec'},
      {id:'w2',from:'tick',fromPin:'dt',to:'mul',toPin:'a'},
      {id:'w3',from:'mul',fromPin:'result',to:'rot',toPin:'y'},
    ],
  }
}
function popGraph():Blueprint {
  return {
    nodes:[
      {id:'start',type:'OnStart',x:80,y:80},
      {id:'push',type:'ApplyImpulse',x:360,y:70,values:{x:1,y:18,z:-3}},
    ],
    wires:[{id:'w1',from:'start',fromPin:'then',to:'push',toPin:'exec'}],
  }
}
function caughtGraph():Blueprint {
  return {
    nodes:[
      {id:'caught',type:'OnCaught',x:60,y:80},
      {id:'hurt',type:'SetNumber',x:320,y:70,values:{name:'Energy',value:28}},
      {id:'say',type:'Print',x:580,y:70,values:{text:'Outpost guard!',value:0}},
    ],
    wires:[
      {id:'w1',from:'caught',fromPin:'then',to:'hurt',toPin:'exec'},
      {id:'w2',from:'hurt',fromPin:'then',to:'say',toPin:'exec'},
    ],
  }
}
function shrineGraph():Blueprint {
  return {
    nodes:[
      {id:'start',type:'OnStart',x:60,y:80},
      {id:'msg',type:'SetString',x:300,y:70,values:{name:'Motto',value:'Cross the bridge - mind the guard'}},
    ],
    wires:[{id:'w1',from:'start',fromPin:'then',to:'msg',toPin:'exec'}],
  }
}

export function beacon():Scene {
  const actors=[actor('Tower'),actor('Spawn',0,8),actor('Crate',3,2),actor('Crate',4.2,2.3),{...actor('Lamp',-1.6,4.5),intensity:7},{...actor('Lamp',1.8,6.2),intensity:7}]
  for(const [x,z,size] of [[-5,1,1.4],[-4,3,.8],[-6,-3,1.1],[4,-4,1.5],[5,-2,1],[6,1,.7],[-7,4,.6],[7,3,1],[2,-6,.9]]) actors.push({...actor('Pine',x,z),asset:'/assets/trees/oak.glb',scale:[size,size,size]})
  for(let index=0;index<13;index++){
    const angle=index*2.4, size=.45+index%4*.28
    const useCliff=index%5===0
    actors.push({...actor('Boulder',Math.cos(angle)*8,Math.sin(angle)*7),asset:useCliff?'/assets/cliffs/cliff_large.glb':'/assets/rocks/rock_large.glb',scale:[size,size,size]})
  }
  return {version:2,name:'Beacon Island',settings:{...defaultSettings(),time:16.6,bloom:.48,exposure:.94,fog:.0095},actors:numbered(actors)}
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
  for(const [x,z,size] of [[-5,1,1.4],[-6,-3,1.1],[4,-4,1.5],[6,1,.7],[2,-6,.9]]) actors.push({...actor('Pine',x,z),asset:'/assets/trees/oak.glb',scale:[size,size,size]})
  actors.push(actor('Lamp',-1.6,4.5),actor('Lamp',1.8,6.2))
  return {version:2,name:'Sky Course',settings:{...defaultSettings(),time:17.4,bloom:.8},actors:numbered(actors)}
}

/** Flagship sample: third-person pawn, HUD, enemy, particles, and blueprints. */
export function valley():Scene {
  return buildValleyScene()
}

export function laboratory():Scene {
  const actors=[actor('Spawn',0,8),actor('Lamp',-4,3),actor('Lamp',4,3)]
  const body:BodySettings={...defaultBody,mode:'dynamic'}
  for(let row=0;row<5;row++)for(let column=0;column<5-row;column++){
    actors.push({...actor('Crate',(column-2+row*.5)*1.13,1,row*1.13+.02),body:{...body},color:row%2?'#e8934d':'#f4c77c'})
  }
  actors.push({...actor('Platform',0,-4,1.5),scale:[1.1,1,1.5],rotation:[.46,0,0],color:'#597b90'})
  for(const offset of [-1.35,0,1.35])actors.push({...actor('Sphere',offset,-6,4.5),color:'#37dbc4',body:{...body,mass:15,bounce:.42}})
  return {version:2,name:'Physics Lab',settings:{...defaultSettings(),time:16.5},actors:numbered(actors)}
}

export function empty():Scene {
  const start=actor('PlayerStart',0,4,1)
  start.pawn='first'
  start.name='Player Start'
  return {version:2,name:'Empty',settings:defaultSettings(),actors:[start]}
}

export function arena():Scene {
  const start=actor('PlayerStart',0,2.8,1)
  start.pawn='first'
  const actors:Actor[]=[
    start,
    {...actor('Platform',0,0,0),scale:[2.05,.8,2.05],color:'#3d4c59'},
    {...actor('Platform',0,-4.35,0),scale:[2.05,5,.12],color:'#2c3a46'},
    {...actor('Platform',0,4.35,0),scale:[2.05,5,.12],color:'#2c3a46'},
    {...actor('Platform',-4.35,0,0),scale:[.12,5,2.05],color:'#2c3a46'},
    {...actor('Platform',4.35,0,0),scale:[.12,5,2.05],color:'#2c3a46'},
    actor('Lamp',-3.2,3),
    actor('Lamp',3.2,-3),
    {...actor('Column',-2.5,-2.3,0),color:'#cfc6b4'},
    {...actor('Column',2.8,.2,0),scale:[.7,.55,.7]},
    {...actor('Crate',-.4,.8,0),scale:[1.1,.7,.5],color:'#6d5a48'},
    {...actor('Sphere',-2.5,-2.3,4),color:'#ff4d3a',behaviors:['Target'],blueprint:spinGraph()},
    {...actor('Sphere',2.7,-3.1,1.7),color:'#ffb03a',behaviors:['Target','Bob']},
    {...actor('Sphere',.2,-1.1,2.3),color:'#ffe08a',behaviors:['Target']},
    {...actor('Crate',-3.3,1.1,.55),scale:[.65,.65,.65],color:'#ff5d73',behaviors:['Target']},
    {...actor('Sphere',2.8,.2,2.45),color:'#ff7a45',behaviors:['Target','Bob']},
    {...actor('Crate',1.2,-3.2,.55),scale:[.55,.55,.55],color:'#ffd166',behaviors:['Target']},
  ]
  return {version:2,name:'FPS Arena',settings:{...defaultSettings(),time:18.6,fog:.014,bloom:.72,exposure:1.05,grade:true,vignette:true,vignetteStrength:.22,contrast:1.06,saturation:1.08,temperature:.12},actors:numbered(actors)}
}

export function platformer():Scene {
  const start=actor('PlayerStart',0,7.2,1)
  start.pawn='third'
  start.color='#7ee0ff'
  const actors:Actor[]=[start]
  const decks=[{x:0,z:7.2,y:0,s:1.25},{x:0,z:1.8,y:.3,s:.95},{x:2.8,z:-2,y:.85,s:.85},{x:-.2,z:-6,y:1.35,s:1}]
  decks.forEach((deck,index)=>{
    actors.push({...actor('Platform',deck.x,deck.z,deck.y),scale:[deck.s,1,deck.s],color:index%2?'#c9c2b2':'#8aa0b4'})
    if(index)actors.push(actor('Coin',deck.x,deck.z,deck.y+1.35))
  })
  actors.push({...actor('Platform',-4.5,1.8,.9),scale:[.7,1,.7],color:'#d7e38a',behaviors:['Bob']})
  actors.push(actor('Coin',-4.5,1.8,2.35))
  actors.push({...actor('Platform',5.8,-3.6,1.05),scale:[.5,1,.5],color:'#ff6b57',behaviors:['Hazard','Bob']})
  actors.push(actor('Pad',-.2,-6,1.8))
  actors.push({...actor('Platform',0,-18,3.6),scale:[1.6,1,4.2],color:'#e9dfbe'})
  for(let index=0;index<4;index++){
    const angle=index/4*Math.PI*2
    actors.push({...actor('Coin',Math.cos(angle)*1.6,-18+Math.sin(angle)*2.4,5),behaviors:['Collectible','Spin','Bob']})
  }
  actors.push(actor('Lamp',-2.2,6.2),{...actor('Column',5.2,4.5),asset:'/assets/ruins/gravestone.glb',scale:[.5,.5,.5]},{...actor('Tower',-7.2,6.5),asset:'/assets/ruins/crypt.glb',scale:[.25,.25,.25]})
  return {version:2,name:'Third Person Platformer',settings:{...defaultSettings(),time:17.2,bloom:.75,grade:true,vignette:true,vignetteStrength:.18,saturation:1.06,temperature:.15},actors:numbered(actors)}
}

export function playground():Scene {
  const start=actor('PlayerStart',0,6.6,1)
  start.pawn='first'
  const loose:BodySettings={...defaultBody,mode:'dynamic',mass:5,bounce:.45,friction:.4}
  const actors:Actor[]=[start,actor('Lamp',-3.4,2.4),actor('Lamp',3.4,-1)]
  actors.push({...actor('Platform',0,-1.2,0),scale:[2.2,.7,2.3],color:'#607888'})
  actors.push({...actor('Platform',-2.1,-1.6,1.15),scale:[.9,1,1.55],rotation:[.46,0,0],color:'#597b90'})
  for(let row=0;row<4;row++)for(let column=0;column<4-row;column++){
    actors.push({...actor('Crate',2.7+(column-1.5+row*.5)*1.12,-.4,row*1.12+.5),body:{...loose,mass:3.5,bounce:.2},color:row%2?'#e8934d':'#f4c77c'})
  }
  for(const [index,offset] of [-1.25,0,1.25].entries()){
    const ball:Actor={...actor('Sphere',-2.1+offset,-3.8,3.5),color:index===1?'#ffd166':'#37dbc4',body:{...loose,mass:8,bounce:.62}}
    if(index===1)ball.blueprint=popGraph()
    actors.push(ball)
  }
  actors.push({...actor('Crate',-2.1,1.5,0),scale:[2.1,.5,.28],color:'#314552'})
  return {version:2,name:'Physics Playground',settings:{...defaultSettings(),time:16.2,bloom:.65},actors:numbered(actors)}
}

/** 2000 static props on a grid for render stress testing (Round 13). */
export function stress():Scene {
  const start=actor('PlayerStart',0,0,1)
  start.pawn='first'
  const staticBody:BodySettings={...defaultBody,mode:'static'}
  const actors:Actor[]=[start,actor('Lamp',0,0)]
  const kinds:Kind[]=['Pine','Boulder','Column','Crate']
  const side=45
  let placed=0
  for(let row=0;row<side&&placed<2000;row++){
    for(let col=0;col<side&&placed<2000;col++){
      const kind=kinds[placed%kinds.length]!
      const x=(col-side*.5)*3.1+(row%2)*1.55
      const z=(row-side*.5)*3.1
      const entry:Actor={...actor(kind,x,z,0),body:{...staticBody}}
      if(kind==='Boulder')entry.scale=[.75,.75,.75]
      else if(kind==='Pine')entry.scale=[.85,.85,.85]
      actors.push(entry)
      placed++
    }
  }
  return {
    version:2,
    name:'Stress Grid (2000)',
    settings:{...defaultSettings(),time:15,fog:.004,bloom:0,ssao:false,grade:false,shadows:0},
    actors:numbered(actors),
  }
}

const box=new THREE.BoxGeometry(), rock=new THREE.DodecahedronGeometry(1), ball=new THREE.SphereGeometry(.5,32,16)
const crateEdges=new THREE.EdgesGeometry(box),crateInk=new THREE.LineBasicMaterial({color:'#263842'})
const cylinder=new THREE.CylinderGeometry(1,1,1,16), cone=new THREE.ConeGeometry(1,1,9), disc=new THREE.CylinderGeometry(1,1,1,28)
const paints=new Map<string,THREE.MeshStandardMaterial>()
export const glow=new THREE.MeshStandardMaterial({color:'#ffcf69',emissive:'#ff9911',emissiveIntensity:1.2,flatShading:true})
function paint(color:string,flat=true,emissive=0){
  const key=color+flat+emissive
  if(!paints.has(key))paints.set(key,new THREE.MeshStandardMaterial({color,flatShading:flat,emissive:emissive?color:'#000',emissiveIntensity:emissive,metalness:emissive?.22:0,roughness:emissive?.4:.94,envMapIntensity:.62}))
  return paints.get(key)!
}
function mesh(parent:THREE.Object3D,shape:THREE.BufferGeometry,color:string|THREE.Material,x:number,y:number,z:number,width:number,height:number,depth:number,emissive=0){
  const object=new THREE.Mesh(shape,typeof color==='string'?paint(color,shape!==ball&&shape!==disc,emissive):color)
  object.position.set(x,y,z);object.scale.set(width,height,depth);object.castShadow=object.receiveShadow=true
  parent.add(object);return object
}

export function isLight(kind:Kind){return kind==='Directional'||kind==='Point'||kind==='Spot'}
export function lightSettings(entry:Actor){
  const spot=entry.kind==='Spot', directional=entry.kind==='Directional'
  return {intensity:entry.intensity??(directional?2.5:spot?20:14),shadows:entry.shadows??(directional||spot),angle:entry.angle??32}
}
const textures=new Map<string,THREE.Texture>()
function mapTexture(url:string){
  let texture=textures.get(url)
  if(!texture){
    texture=new THREE.TextureLoader().load(url)
    texture.colorSpace=THREE.SRGBColorSpace
    texture.wrapS=texture.wrapT=THREE.RepeatWrapping
    textures.set(url,texture)
  }
  return texture
}
function tiledMap(url:string,repeatX:number,repeatY:number,color:boolean,offsetX=0,offsetY=0){
  const texture=mapTexture(url).clone()
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping
  texture.repeat.set(repeatX,repeatY)
  texture.offset.set(offsetX%1,offsetY%1)
  texture.colorSpace=color?THREE.SRGBColorSpace:THREE.NoColorSpace
  texture.needsUpdate=true
  return texture
}
function pierWoodSeed(entry:Actor){
  const [px,,pz]=entry.position
  const label=entry.name.length*1.73
  return Math.abs(Math.sin(px*12.9898+pz*78.233+label)*43758.5453)
}
export function retainMaps(entries:Actor[]){
  const keep=new Set(entries.flatMap(entry=>entry.map?[entry.map]:[]))
  for(const [url,texture] of textures)if(!keep.has(url)){texture.dispose();textures.delete(url)}
}
function pbrMapsFromColor(url:string){
  const match=url.match(/^(.+\/)color\.jpg$/i)
  if(!match)return null
  const base=match[1]!
  return {
    color:mapTexture(url),
    normal:mapTexture(`${base}normal.jpg`),
    rough:mapTexture(`${base}roughness.jpg`),
  }
}
export function applyLook(root:THREE.Object3D,entry:Actor){
  const custom=entry.metalness!==undefined||entry.roughness!==undefined||entry.emissive!==undefined||entry.emissiveIntensity!==undefined||!!entry.map
  const tint=new THREE.Color(entry.color)
  const recolor=entry.kind==='Model'&&tint.getHex()!==0xffffff
  const pbr=entry.map?pbrMapsFromColor(entry.map):null
  if(!custom&&!recolor)return
  root.traverse(object=>{
    if(!(object instanceof THREE.Mesh))return
    const sources=Array.isArray(object.material)?object.material:[object.material]
    let changed=false
    const next=sources.map(material=>{
      if(!(material instanceof THREE.MeshStandardMaterial))return material
      if(entry.kind!=='Model'&&!material.userData.owned&&material.color.getHex()!==tint.getHex())return material
      const unique=material.userData.owned?material:material.clone()
      if(unique!==material)unique.userData.owned=true
      if((entry.kind==='Model'&&recolor)||(entry.kind!=='Model'&&!material.userData.owned))unique.color.copy(tint)
      if(entry.metalness!==undefined)unique.metalness=entry.metalness
      if(entry.roughness!==undefined)unique.roughness=entry.roughness
      if(entry.emissive!==undefined)unique.emissive.set(entry.emissive)
      if(entry.emissiveIntensity!==undefined)unique.emissiveIntensity=entry.emissiveIntensity
      if(entry.map){
        const wood=entry.map.includes('/pbr/wood/')
        const pier=!!entry.name?.startsWith('Pier')
        const span=Math.max(Math.abs(entry.scale[0]),Math.abs(entry.scale[2]))
        const plankLen=Math.abs(entry.scale[0])*4, plankWide=Math.abs(entry.scale[2])*4
        const repeatX=wood&&pier?Math.max(.42,plankLen*.28):wood?Math.max(1.4,plankLen*1.05):Math.max(1,span*1.15)
        const repeatY=wood&&pier?Math.max(.48,plankWide*.92):wood?Math.max(1.1,plankWide*1.35):Math.max(1,span*1.15)
        const seed=pierWoodSeed(entry)
        const offX=wood&&pier?seed-Math.floor(seed):0
        const offY=wood&&pier?(seed*1.6180339)%1:0
        if(pbr){
          unique.map=tiledMap(entry.map,repeatX,repeatY,true,offX,offY)
          unique.normalMap=tiledMap(entry.map.replace(/color\.jpg$/i,'normal.jpg'),repeatX,repeatY,false,offX,offY)
          unique.roughnessMap=tiledMap(entry.map.replace(/color\.jpg$/i,'roughness.jpg'),repeatX,repeatY,false,offX,offY)
          unique.normalScale=new THREE.Vector2(pier?.88:.75,pier?.88:.75)
        }else{unique.map=tiledMap(entry.map,repeatX,repeatY,true,offX,offY)}
        unique.flatShading=false
      }
      changed=true
      return unique
    })
    if(changed)object.material=Array.isArray(object.material)?next:next[0]
  })
}
function markLight<T extends THREE.DirectionalLight|THREE.PointLight|THREE.SpotLight>(light:T,intensity:number,shadows:boolean){
  light.intensity=intensity
  light.userData.actor=true
  light.userData.shadows=shadows
  light.castShadow=shadows
  light.layers.enable(2)
  const point=light instanceof THREE.PointLight
  light.shadow.mapSize.set(point?512:1024,point?512:1024)
  light.shadow.bias=point?-0.006:-0.0008
  light.shadow.normalBias=point?.08:.05
  return light
}

function artMesh(entry:Actor){
  if(!actorUsesArt(entry))return null
  const mesh=instantiateModel({...entry,kind:'Model'})
  const bounds=new THREE.Box3().setFromObject(mesh)
  mesh.position.y-=bounds.min.y
  return mesh
}

export function model(entry:Actor){
  const root=new THREE.Group(), color=entry.color, dark='#263842', red='#c84b32'
  const art=artMesh(entry)
  if(art){
    root.add(art)
    applyLook(root,entry)
    root.position.fromArray(entry.position);root.rotation.set(...entry.rotation as [number,number,number]);root.scale.fromArray(entry.scale);root.visible=entry.visible
    return root
  }
  switch(entry.kind){
    case 'Model': root.add(instantiateModel(entry));break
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
      root.add(new THREE.LineSegments(crateEdges,crateInk).translateY(.55));root.children[1].scale.setScalar(1.11);break
    case 'Platform': {
      const wood=!!entry.map?.includes('/pbr/wood/')
      const label=entry.name??''
      if(wood&&label.startsWith('Pier rail')&&!label.includes('post')){
        const len=entry.scale[0]*4, radius=Math.max(entry.scale[1]*.4,entry.scale[2]*4)*.48
        const rail=new THREE.CylinderGeometry(radius*.95,radius,len,12,1)
        rail.rotateZ(Math.PI/2)
        mesh(root,rail,color,0,radius,0,1,1,1)
        break
      }
      if(wood&&(label.startsWith('Pier rail post')||label==='Pier pile'||label.startsWith('Pier bench leg'))){
        const height=entry.scale[1]*.4
        const radius=Math.max(entry.scale[0],entry.scale[2])*4*.44
        mesh(root,new THREE.CylinderGeometry(radius*.9,radius*1.05,height,12,1),color,0,height*.5,0,1,1,1)
        break
      }
      mesh(root,box,color,0,.2,0,4,.4,4)
      if(!wood)mesh(root,box,dark,0,.02,0,4.08,.06,4.08)
      break
    }
    case 'Sphere': mesh(root,ball,color,0,.5,0,1,1,1);break
    case 'Lamp': {
      mesh(root,cylinder,dark,0,1,0,.07,2,.07);mesh(root,cylinder,dark,0,.06,0,.25,.12,.25);mesh(root,ball,color,0,2,0,.55,.55,.55,1.05).castShadow=false
      const light=new THREE.PointLight(color,entry.intensity??8.5,9,1.75);light.position.y=2;light.layers.enable(2);root.add(light);break
    }
    case 'Spawn': mesh(root,cone,color,0,.65,0,.32,.9,.32).rotation.x=Math.PI;break
    case 'PlayerStart': {
      mesh(root,disc,color,0,.05,0,.62,.08,.62)
      const arrow=mesh(root,cone,'#1b2430',0,.2,-.42,.16,.5,.16)
      arrow.rotation.x=Math.PI/2
      mesh(root,cylinder,color,0,.72,0,.16,.7,.16)
      mesh(root,ball,color,0,1.22,0,.26,.26,.26)
      break
    }
    case 'Emitter': {
      mesh(root,cylinder,dark,0,.08,0,.18,.16,.18)
      const nozzle=mesh(root,cone,color,0,.34,0,.14,.36,.14)
      nozzle.castShadow=false
      root.add(createEmitter(entry))
      break
    }
    case 'Enemy': {
      mesh(root,cylinder,color,0,.55,0,.34,.55,.34)
      mesh(root,ball,color,0,1.05,0,.28,.28,.28)
      mesh(root,ball,'#1a1012',-.1,1.1,-.2,.07,.07,.07)
      mesh(root,ball,'#1a1012',.1,1.1,-.2,.07,.07,.07)
      mesh(root,box,color,.46,.62,0,.28,.1,.12)
      mesh(root,box,color,-.46,.62,0,.28,.1,.12)
      break
    }
    case 'Waypoint': {
      mesh(root,cylinder,dark,0,.45,0,.045,.9,.045)
      mesh(root,cone,color,0,1.15,0,.16,.42,.16)
      mesh(root,box,color,.2,.95,0,.34,.16,.05)
      break
    }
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
    case 'Directional': {
      const settings=lightSettings(entry)
      const sun=mesh(root,ball,color,0,.4,0,.34,.34,.34,2);sun.castShadow=false
      const ray=mesh(root,cone,color,0,.95,0,.12,.5,.12,1);ray.rotation.x=Math.PI;ray.castShadow=false
      const sunLight=markLight(new THREE.DirectionalLight(color,settings.intensity),settings.intensity,settings.shadows)
      sunLight.position.set(0,12,0)
      sunLight.target.position.set(0,0,0)
      Object.assign(sunLight.shadow.camera,{left:-18,right:18,top:18,bottom:-18,near:.5,far:40})
      root.add(sunLight,sunLight.target);break
    }
    case 'Point': {
      const settings=lightSettings(entry)
      const bulb=mesh(root,ball,color,0,.4,0,.32,.32,.32,2.4);bulb.castShadow=false
      const point=markLight(new THREE.PointLight(color,settings.intensity,16,1.6),settings.intensity,settings.shadows)
      point.position.y=.4
      root.add(point);break
    }
    case 'Spot': {
      const settings=lightSettings(entry)
      const housing=mesh(root,ball,color,0,.72,0,.2,.2,.2,2);housing.castShadow=false
      const beam=mesh(root,cone,color,0,.4,0,.26,.46,.26,1);beam.rotation.x=Math.PI;beam.castShadow=false
      const spread=THREE.MathUtils.clamp(settings.angle/32,.45,1.8);beam.scale.x*=spread;beam.scale.z*=spread
      const spot=markLight(new THREE.SpotLight(color,settings.intensity,18,THREE.MathUtils.degToRad(settings.angle),.45,1.6),settings.intensity,settings.shadows)
      spot.position.set(0,.72,0)
      spot.target.position.set(0,-.2,0)
      root.add(spot,spot.target);break
    }
  }
  applyLook(root,entry)
  root.position.fromArray(entry.position);root.rotation.set(...entry.rotation as [number,number,number]);root.scale.fromArray(entry.scale);root.visible=entry.visible
  if(entry.kind!=='Model'&&entry.kind!=='Tower'&&entry.kind!=='Enemy'&&entry.kind!=='Waypoint'&&!isLight(entry.kind))installActorLod(root)
  return root
}

const smooth=(low:number,high:number,value:number)=>THREE.MathUtils.smoothstep(value,low,high)
const mix=(a:string,b:string,amount:number)=>new THREE.Color(a).lerp(new THREE.Color(b),amount)
export type Live = {entry:Actor,object:THREE.Group,base:THREE.Vector3,bounds:THREE.Box3,collected:boolean,moving:boolean,solid:boolean,destroyed?:boolean}
export type PlayEvent = 'collect'|'pad'|'respawn'|'finish'
function describeLive(entry:Actor,object:THREE.Group,playing:boolean):Live{
  const tags=entry.behaviors??[]
  if((entry.kind==='Spawn'||entry.kind==='PlayerStart'||entry.kind==='Waypoint')&&playing)object.visible=false
  const solid=!isLight(entry.kind)&&entry.kind!=='Spawn'&&entry.kind!=='PlayerStart'&&entry.kind!=='Emitter'&&entry.kind!=='Waypoint'&&entry.kind!=='Enemy'&&!tags.includes('Collectible')&&entry.kind!=='Coin'&&!tags.includes('Hazard')
  const moving=(!solid||entry.body?.mode!=='dynamic')&&(tags.includes('Spin')||tags.includes('Bob'))
  return {entry,object,base:object.position.clone(),bounds:new THREE.Box3().setFromObject(object),collected:false,moving,solid}
}

export class World {
  scene=new THREE.Scene()
  camera=new THREE.PerspectiveCamera(48,1,.05,2400)
  renderer=new THREE.WebGLRenderer({antialias:false,powerPreference:'high-performance'})
  objects=new THREE.Group()
  composer:EffectComposer
  outline:OutlinePass
  bloom:UnrealBloomPass
  hdrClamp!:ShaderPass
  ssao!:SSAOPass
  dof!:BokehPass
  grade!:ShaderPass
  godRays!:ShaderPass
  smaa!:SMAAPass
  look?:Look
  aoCamera!:THREE.PerspectiveCamera
  sky=new Sky()
  sun=new THREE.DirectionalLight(0xffe4ba,2.35)
  hemi=new THREE.HemisphereLight(0xfffaff,0xa8b1b7,1.65)
  stars:THREE.Points
  clock={value:0}
  settings=defaultSettings()
  live:Live[]=[]
  terrain=new TerrainSurface()
  vegetation:THREE.InstancedMesh[]=[]
  simulation?:Simulation|WorkerSimulation
  scriptSession?:ScriptSession
  blueprintSession?:BlueprintSession
  scriptTime=0
  vars=new VarStore()
  widgets:HudWidget[]=[]
  private book:Level[]=[]
  private runtimeId=''
  private pendingLevel=''
  private levelLock=0
  private aiSession?:AiSession
  private caughtActors=new Set<object>()
  private aiPoint=new THREE.Vector3()
  private spawnedActors=0
  private playBounds=new THREE.Box3()
  collected=0
  total=0
  spawn=new THREE.Vector3(0,1.7,8)
  eye=new THREE.Vector3()
  pawnKind:PawnMode='first'
  pawn?:THREE.Group
  private heroRim?:THREE.DirectionalLight
  private heroFill?:THREE.DirectionalLight
  onEvent:(event:PlayEvent)=>void=()=>{}
  private shown=0
  private aimRay=new THREE.Raycaster()
  private shotRay=new THREE.Raycaster()
  private aimDir=new THREE.Vector3()
  private shotDir=new THREE.Vector3()
  private aimAt=new THREE.Vector3()
  private camRight=new THREE.Vector3()
  private blockers:THREE.Object3D[]=[]
  private pmrem!:THREE.PMREMGenerator
  private probe=new Sky()
  private probeScene=new THREE.Scene()
  private envTarget:THREE.WebGLRenderTarget|null=null
  private hdrEquirect:THREE.Texture|null=null
  private envKey=''
  private envAt=0
  private envDirty=true
  private envHdrKey=''
  private envHdrLoading=false
  readonly staticBatcher=new StaticBatcher()
  perf:PerfStats={frustumCulled:0,lodSwapped:0,instances:0}
  private viewSize=new THREE.Vector2()
  private dofSmoothed=28
  private shadowTick=0
  private readonly centerRay=new THREE.Raycaster()
  private readonly ndcCenter=new THREE.Vector2(0,0)
  private readonly sunScreen=new THREE.Vector3()
  constructor(host:HTMLElement){
    const {scene,renderer,camera}=this
    this.renderCamera=camera
    this.host=host
    bindListener(camera)
    renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap
    renderer.toneMapping=THREE.ACESFilmicToneMapping
    this.pmrem=new THREE.PMREMGenerator(renderer)
    this.probe.scale.setScalar(450)
    this.probe.material.uniforms.turbidity.value=2.25;this.probe.material.uniforms.rayleigh.value=2.85
    this.probe.material.uniforms.mieCoefficient.value=.0048;this.probe.material.uniforms.mieDirectionalG.value=.84
    this.probeScene.add(this.probe)
    camera.layers.enable(1);camera.layers.enable(2)
    this.aoCamera=camera.clone()
    this.aoCamera.layers.set(0)
    host.append(renderer.domElement)
    const target=new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,samples:0})
    this.composer=new EffectComposer(renderer,target)
    this.outline=new OutlinePass(new THREE.Vector2(1,1),scene,camera)
    Object.assign(this.outline,{edgeStrength:4,edgeThickness:1.2,edgeGlow:0,pulsePeriod:0})
    this.outline.visibleEdgeColor.set('#ffb03a');this.outline.hiddenEdgeColor.set('#7a5418')
    this.bloom=new UnrealBloomPass(new THREE.Vector2(1,1),.55,.45,2.2)
    this.ssao=new SSAOPass(scene,this.aoCamera,1,1,16)
    this.ssao.normalMaterial.fog=false
    this.dof=new BokehPass(scene,camera,{focus:28,aperture:.005,maxblur:.008})
    const depth=(this.dof as unknown as {_materialDepth?:{fog:boolean}})._materialDepth
    if(depth)depth.fog=false
    this.grade=new ShaderPass(gradeShader)
    this.grade.enabled=false
    this.godRays=new ShaderPass(godRayShader)
    this.godRays.enabled=false
    this.smaa=new SMAAPass()
    this.hdrClamp=new ShaderPass(hdrClampShader)
    for(const pass of [new RenderPass(scene,camera),this.ssao,this.outline,this.hdrClamp,this.bloom,this.godRays,this.dof,this.grade,this.smaa,new OutputPass()])this.composer.addPass(pass)
    new ResizeObserver(()=>{if(host.clientWidth&&host.clientHeight)this.fitFrame()}).observe(host)
    this.sky.scale.setScalar(1800);this.sky.frustumCulled=false;this.sky.layers.set(1);scene.add(this.sky)
    this.sky.material.uniforms.turbidity.value=2.25;this.sky.material.uniforms.rayleigh.value=2.85
    this.sky.material.uniforms.mieCoefficient.value=.0048;this.sky.material.uniforms.mieDirectionalG.value=.84
    const points=new Float32Array(2400*3)
    for(let index=0;index<2400;index++){const point=new THREE.Vector3().randomDirection();point.y=Math.abs(point.y);point.multiplyScalar(1000).toArray(points,index*3)}
    this.stars=new THREE.Points(new THREE.BufferGeometry().setAttribute('position',new THREE.BufferAttribute(points,3)),new THREE.PointsMaterial({color:'#dfe9ff',size:1.6,sizeAttenuation:false,transparent:true,fog:false,depthWrite:false}))
    this.stars.layers.set(1);scene.add(this.stars)
    scene.fog=new THREE.FogExp2('#9eb8d0',.014)
    this.sun.layers.enable(2);this.hemi.layers.enable(2)
    scene.add(this.objects,this.hemi,this.sun,this.sun.target)
    this.sun.castShadow=true
    Object.assign(this.sun.shadow.camera,{left:-24,right:24,top:24,bottom:-24,near:1,far:120});this.sun.shadow.mapSize.set(2048,2048)
    this.sun.shadow.bias=-0.0005;this.sun.shadow.normalBias=.08;this.sun.shadow.radius=1.5
    scene.add(this.terrain.mesh)
    const bedrock=mesh(scene,cylinder,'#8f7d62',0,-5.2,0,14.5,2.4,14.5)
    bedrock.visible=false
    bedrock.castShadow=false
    bedrock.receiveShadow=false
    this.look=createLook({scene,renderer,camera,clock:this.clock,surface:this.terrain,foliage:()=>this.vegetation,grassBlockers:()=>this.grassStructureFootprints()})
    const previousGround=this.terrain.mesh.material
    this.terrain.mesh.material=this.look.terrain
    if(previousGround instanceof THREE.Material&&previousGround!==this.look.terrain)previousGround.dispose()
    this.vegetation.push(this.look.grass,this.look.cover)
    const backdropNear=valleyBackdropMountainMaterial(0), backdropFar=valleyBackdropMountainMaterial(1)
    buildValleyBackdropMountains(scene,backdropNear,backdropFar)
    this.apply(this.settings)
    if(host.clientWidth&&host.clientHeight)this.fitFrame()
  }
  apply(input:Settings){
    const settings=this.settings=normalizeSettings(input)
    this.dofSmoothed=settings.dofFocus
    const hours=settings.time, phase=(hours-6)/12*Math.PI, elevation=Math.sin(phase)
    const altitude=elevation*THREE.MathUtils.degToRad(64), direction=new THREE.Vector3().setFromSphericalCoords(1,Math.PI/2-altitude,.9-phase*.55)
    this.sky.material.uniforms.sunPosition.value.copy(direction)
    this.sun.position.copy(direction).multiplyScalar(60)
    const day=smooth(-.12,.28,elevation), sunset=day*(1-smooth(.06,.5,elevation)), lit=smooth(-.03,.12,elevation)
    const goldenHour=smooth(.38,.06,elevation)
    const sunsetHint=Math.min(1,Math.max(sunset*.55,goldenHour*.82))
    const skyUniforms=this.sky.material.uniforms
    const vividSky=!!settings.ibl&&settings.ibl.includes('valley_sky')
    skyUniforms.turbidity.value=(vividSky?1.42:2.05)+sunsetHint*(vividSky?.52:.82)
    skyUniforms.rayleigh.value=(vividSky?4.85:2.92)+goldenHour*(vividSky?.12:0)-sunsetHint*(vividSky?.1:.22)
    skyUniforms.mieCoefficient.value=.0048-goldenHour*.0012
    this.sun.intensity=(2.35+goldenHour*1.45)*Math.max(lit,.32)
    this.sun.color.copy(mix('#fff4e8','#ff8a38',goldenHour))
    this.hemi.intensity=.44+.88*day+goldenHour*.18
    this.hemi.color.copy(mix('#5a82b8','#e0ecff',day))
    if(goldenHour>.08)this.hemi.color.lerp(new THREE.Color('#7ca0c8'),goldenHour*.42)
    this.hemi.groundColor.copy(mix('#2a2820','#98a890',day))
    this.hemi.groundColor.lerp(new THREE.Color('#b89068'),goldenHour*.58)
    const fog=this.scene.fog as THREE.FogExp2
    const fogBase=mix('#4a6278','#a8bdd4',day)
    fogBase.lerp(new THREE.Color('#d8b080'),goldenHour*.42)
    fogBase.lerp(new THREE.Color('#8aa8c8'),(1-goldenHour)*.12)
    fog.color.copy(fogBase)
    fog.density=settings.fog*(.86+.16*goldenHour)
    ;(this.stars.material as THREE.PointsMaterial).opacity=1-smooth(-.05,.12,elevation)
    this.renderer.toneMappingExposure=settings.exposure*(.78+.22*day)*(1-goldenHour*.06)
    this.look?.sync(direction,this.sun.color,goldenHour)
    const iblScale=settings.ibl?hdriExposureScale(settings.ibl):1
    this.scene.environmentIntensity=(settings.envIntensity??.72)*iblScale
    const dusk=settings.ibl?1.15+3.8*(1-day):1.6+6*(1-day)
    glow.emissiveIntensity=dusk
    this.tunePost()
    this.applySunShadow()
    this.applyActorShadows()
    this.refreshEnvironment()
  }
  private grassFootprintBox=new THREE.Box3()
  grassStructureFootprints(){
    let pier:THREE.Box3|undefined
    for(const actor of this.live){
      const name=actor.entry.name
      if(!name?.startsWith('Pier')||!actor.entry.visible)continue
      const box=this.grassFootprintBox.setFromObject(actor.object)
      pier=pier?pier.union(box):box.clone()
    }
    if(!pier)return []
    pier.expandByVector(new THREE.Vector3(.22,.32,.32))
    return [pier]
  }
  setTerrain(data?:Terrain){
    this.terrain.set(data)
    this.look?.replantGrass()
    const matrix=new THREE.Matrix4()
    for(const batch of this.vegetation){
      if(batch.userData.foliage==='grass'||batch.userData.foliage==='cover')continue
      const total=typeof batch.userData.capacity==='number'?batch.userData.capacity:batch.count
      const lift=.008
      for(let index=0;index<total;index++){
        batch.getMatrixAt(index,matrix)
        matrix.elements[13]=lift+this.terrain.height(matrix.elements[12],matrix.elements[14])
        batch.setMatrixAt(index,matrix)
      }
      batch.instanceMatrix.needsUpdate=true;batch.computeBoundingSphere()
    }
  }
  private releaseActors(){
    this.staticBatcher.unhide(this.live)
    this.staticBatcher.dispose()
    this.objects.traverse(object=>{
      if(object instanceof THREE.Light&&object.shadow?.map){object.shadow.map.dispose();object.shadow.map=null}
      if(object instanceof THREE.Points&&object.userData.emitter){
        object.geometry.dispose()
        const material=object.material
        if(!Array.isArray(material))material.dispose()
      }
      if(!(object instanceof THREE.Mesh))return
      for(const material of [object.material].flat())if(material?.userData?.owned)material.dispose()
    })
  }
  private shadowResolution(){
    const requested=THREE.MathUtils.clamp(Math.round(this.settings.shadows),0,3)
    if(this.quality===0||requested===0)return 0
    const size=[0,512,1024,2048][requested]
    return this.quality===1?Math.min(size,this.playMode?512:768):size
  }
  private applySunShadow(){
    const size=this.shadowResolution(), sun=this.sun, cast=size>0
    if(sun.castShadow!==cast||(cast&&sun.shadow.mapSize.x!==size)){
      sun.castShadow=cast
      if(cast)sun.shadow.mapSize.set(size,size)
      sun.shadow.map?.dispose();sun.shadow.map=null
    }
  const still=this.valleyStillCapture
  const span=still?34:this.quality===2?26:this.quality===1?20:16
  Object.assign(sun.shadow.camera,{left:-span,right:span,top:span,bottom:-span,near:.8,far:still?112:this.quality===2?96:76})
  sun.shadow.bias=-0.0005;sun.shadow.normalBias=still?.1:.08
  sun.shadow.radius=still?2.15:this.quality===2?1.35:.75
  }
  applyActorShadows(){
    const size=this.shadowResolution()
    let pointLights=0
    const pointCap=this.quality===2?2:this.quality===1?1:0
    this.objects.traverse(object=>{
      if(!(object instanceof THREE.DirectionalLight||object instanceof THREE.PointLight||object instanceof THREE.SpotLight)||!object.userData.actor)return
      const point=object instanceof THREE.PointLight
      let enabled=size>0&&!!object.userData.shadows
      if(point&&enabled){pointLights++;if(pointLights>pointCap)enabled=false}
      const map=point?Math.min(size||512,384):Math.min(size||1024,768)
      if(object.castShadow!==enabled||(enabled&&object.shadow.mapSize.x!==map)){
        object.castShadow=enabled
        if(enabled)object.shadow.mapSize.set(map,map)
        object.shadow.map?.dispose();object.shadow.map=null
      }
      object.shadow.bias=point?-0.006:-0.0008
      object.shadow.normalBias=point?.08:.05
    })
  }
  load(entries:Actor[],playing=false,spectator=false){
    this.playMode=playing
    this.spectatorPlay=playing&&spectator
    this.simulation?.dispose();this.simulation=undefined;this.scriptSession=undefined;this.blueprintSession=undefined;this.aiSession=undefined;this.caughtActors.clear()
    this.spawnedActors=0
    this.clearPawn()
    stopActorAudio(this.objects)
    this.releaseActors()
    this.objects.clear();this.live=[];this.collected=0;this.total=0
    ensureActors(entries)
    for(const entry of entries){
      const object=model(entry);this.objects.add(object)
      if(playing&&entry.visible&&this.isGoal(entry))this.total++
      this.live.push(describeLive(entry,object,playing))
    }
    linkObjects(entries,this.live.map(actor=>actor.object))
    for(const actor of this.live)actor.bounds.setFromObject(actor.object)
    this.applyActorShadows()
    retainMaps(entries)
    retainAudio(new Set(entries.flatMap(entry=>entry.audio?[entry.audio]:[])))
    const leanBatch=this.live.length>1500||(playing&&this.live.length>42)
    const coarseBatch=playing&&(leanBatch||this.quality===0)
    this.staticBatcher.rebuild(this.live,this.objects,playing,leanBatch||this.quality===0,coarseBatch)
    const bench=!playing&&entries.length>1500
    this.benchOrbit=bench
    if(this.look){
      this.look.setBenchMode(bench)
      this.look.grass.visible=!bench
      this.look.cover.visible=!bench
      this.look.water.visible=!bench
      if(bench){
        if(!this.benchGround)this.benchGround=new THREE.MeshStandardMaterial({color:'#5a7354',flatShading:true,roughness:1})
        this.terrain.mesh.material=this.benchGround
      }else this.terrain.mesh.material=this.look.terrain
      this.look.setPlayLean(playing)
      if(!bench)this.look.replantGrass()
    }
    this.setQuality(this.quality)
    if(playing){
      for(const actor of this.live){
        if(!actor.object.userData.batched)continue
        actor.object.getWorldPosition(this.aiPoint)
        actor.bounds.setFromCenterAndSize(this.aiPoint,new THREE.Vector3(.6,.6,.6))
      }
    }
  }
  async createSimulation(withPlayer:boolean){
    const actors=this.live.slice(),terrain=this.terrain.mesh
    const {createSimulation}=await import('./physics')
    return createSimulation(actors,terrain,withPlayer)
  }
  private resolveSpawn(entries:Actor[]){
    const anchor=playerAnchor(entries)
    this.pawnKind=anchor.pawn
    const start=this.live.find(item=>item.entry.visible&&item.entry.kind==='PlayerStart')??this.live.find(item=>item.entry.visible&&item.entry.kind==='Spawn')
    let yaw=anchor.yaw
    if(start){
      start.object.getWorldPosition(this.spawn)
      const quaternion=new THREE.Quaternion()
      start.object.getWorldQuaternion(quaternion)
      yaw=new THREE.Euler().setFromQuaternion(quaternion,'XYZ').y
    }else this.spawn.fromArray(anchor.position)
    this.spawn.y+=1.7
    this.spawn.y=Math.max(this.spawn.y,this.terrain.height(this.spawn.x,this.spawn.z)+1.72)
    for(const {bounds,solid,entry} of this.live){
      if(!solid||!entry.visible||entry.body?.mode==='none'||entry.body?.mode==='dynamic')continue
      const {x,y,z}=this.spawn
      if(x>=bounds.min.x&&x<=bounds.max.x&&z>=bounds.min.z&&z<=bounds.max.z&&bounds.min.y<y&&bounds.max.y>y-1.7)this.spawn.y=bounds.max.y+1.72
    }
    return {anchor,yaw}
  }
  placePlayer(entries:Actor[]){
    const {anchor,yaw}=this.resolveSpawn(entries)
    this.mountPawn(anchor.color)
    this.respawn()
    return yaw
  }
  /** Orbit / simulate — show the third-person pawn without moving the editor camera. */
  showSpectatorPawn(entries:Actor[]){
    const {anchor,yaw}=this.resolveSpawn(entries)
    if(this.pawnKind!=='third')return
    this.mountPawn(anchor.color)
    if(!this.pawn)return
    this.pawn.position.set(this.spawn.x,this.spawn.y-1.7,this.spawn.z)
    this.pawn.rotation.set(0,yaw,0)
  }
  /** Marketing still — orbit camera, no play mode; Epic SSAO stays on. */
  stageMarketingPawn(entries:Actor[],x:number,y:number,z:number,yaw:number){
    const anchor=playerAnchor(entries)
    this.pawnKind=anchor.pawn
    if(this.pawnKind!=='third')return
    this.mountPawn(anchor.color)
    if(!this.pawn)return
    this.pawn.position.set(x,y,z)
    this.pawn.rotation.set(0,yaw,0)
    posePawnIdle(this.pawn)
  }
  setHeroLights(focus:THREE.Vector3, on=true, strengths?:{rim:number,fill:number}){
    if(!this.heroRim||!this.heroFill){
      this.heroRim=new THREE.DirectionalLight(0xffc890,2.1)
      this.heroFill=new THREE.DirectionalLight(0xc8daf0,.38)
      this.heroRim.castShadow=false
      this.heroFill.castShadow=false
      this.scene.add(this.heroRim,this.heroRim.target,this.heroFill,this.heroFill.target)
    }
    this.heroRim.visible=on
    this.heroFill.visible=on
    if(!on)return
    this.heroRim.intensity=strengths?.rim??1.85
    this.heroFill.intensity=strengths?.fill??.42
    this.heroRim.position.copy(focus).add(new THREE.Vector3(1.55,2.15,-1.85))
    this.heroRim.target.position.copy(focus).add(new THREE.Vector3(0,1.12,0))
    this.heroFill.position.copy(focus).add(new THREE.Vector3(1.55,1.35,2.15))
    this.heroFill.target.position.copy(focus).add(new THREE.Vector3(0,.92,0))
    this.heroRim.target.updateMatrixWorld()
    this.heroFill.target.updateMatrixWorld()
  }
  private mountPawn(color:string){
    this.clearPawn()
    if(this.pawnKind!=='third')return
    for(const marker of this.live)if(marker.entry.kind==='PlayerStart'||marker.entry.kind==='Spawn')marker.object.visible=false
    this.pawn=makeCharacter(color)
    this.scene.add(this.pawn)
  }
  private clearPawn(){
    if(!this.pawn)return
    disposeCharacter(this.pawn)
    this.pawn=undefined
    this.setHeroLights(this.spawn,false)
  }
  useBook(levels:Level[], id:string){
    this.book=levels
    this.runtimeId=id
    this.pendingLevel=''
    const level=levels.find(item=>item.id===id)??levels[0]
    this.vars.reset(level?.variables)
    this.widgets=level?.hud??[]
  }
  requestLevel(name:string){
    const query=name.trim().toLowerCase()
    if(!query)return 'name a level'
    if(this.levelLock>0)return ''
    const found=this.book.find(level=>level.id.toLowerCase()===query||level.name.toLowerCase()===query)
    if(!found)return `unknown level ${name.trim().slice(0,40)}`
    if(found.id===this.runtimeId)return ''
    this.pendingLevel=found.id
    return ''
  }
  pullLevel(){
    const id=this.pendingLevel
    if(!id)return
    this.pendingLevel=''
    const level=this.book.find(item=>item.id===id)
    if(!level||level.id===this.runtimeId)return
    this.levelLock=.75
    return level
  }
  mountAi(){
    const walls:Box[]=[]
    const floors:Box[]=[]
    const seeds:{x:number,z:number}[]=[]
    for(const actor of this.live){
      if(actor.destroyed||!actor.entry.visible)continue
      actor.object.getWorldPosition(this.aiPoint)
      seeds.push({x:this.aiPoint.x,z:this.aiPoint.z})
      if(!actor.solid||actor.entry.body?.mode==='none'||actor.bounds.isEmpty())continue
      const box:Box={minX:actor.bounds.min.x,minY:actor.bounds.min.y,minZ:actor.bounds.min.z,maxX:actor.bounds.max.x,maxY:actor.bounds.max.y,maxZ:actor.bounds.max.z}
      if(isSlab(box))floors.push(box)
      else if(isWall(box))walls.push(box)
    }
    seeds.push({x:this.spawn.x,z:this.spawn.z})
    this.aiSession=buildSession(walls,floors,seeds)
    this.caughtActors.clear()
  }
  tickAi(dt:number, player:Point|null){
    this.caughtActors.clear()
    if(this.levelLock>0)this.levelLock=Math.max(0,this.levelLock-dt)
    if(!this.aiSession)return
    const located=new Map<string,Point>()
    const ordered:{name:string,point:Point}[]=[]
    for(const actor of this.live){
      if(actor.destroyed||actor.entry.kind!=='Waypoint'||!actor.entry.visible)continue
      actor.object.getWorldPosition(this.aiPoint)
      const point={x:this.aiPoint.x,y:this.aiPoint.y,z:this.aiPoint.z}
      if(actor.entry.id)located.set(actor.entry.id,point)
      ordered.push({name:actor.entry.name,point})
    }
    ordered.sort((a,b)=>a.name.localeCompare(b.name))
    const fallback=ordered.map(item=>item.point)
    let moved=false
    for(const actor of this.live){
      if(actor.destroyed||actor.entry.kind!=='Enemy'||!actor.entry.visible)continue
      actor.object.getWorldPosition(this.aiPoint)
      const ids=actor.entry.patrol
      const route=ids?.length?ids.flatMap(id=>{const point=located.get(id);return point?[point]:[]}):fallback
      const result=tickEnemy(this.aiSession,{
        id:actor.entry.id||actor.entry.name,
        x:this.aiPoint.x,y:this.aiPoint.y,z:this.aiPoint.z,
        yaw:actor.object.rotation.y,
        sight:actor.entry.sight??8,
        speed:actor.entry.speed??2.4,
        catchRadius:actor.entry.catchRadius??1.2,
        route,player,dt,
        ground:(x,z)=>this.terrain.height(x,z),
      })
      writeWorldPosition(actor.object,result.x,result.y,result.z)
      actor.object.rotation.y=result.yaw
      actor.bounds.setFromObject(actor.object)
      if(this.simulation?.follow(actor))moved=true
      if(result.caught)this.caughtActors.add(actor)
    }
    if(moved)this.simulation?.flush()
  }
  pulseCaught(dt:number){this.blueprintSession?.caught(dt)}
  private scriptHosts(){
    return this.live.map(actor=>({name:actor.entry.name,script:actor.entry.script,position:actor.object.position,rotation:actor.object.rotation,scale:actor.object.scale,active:()=>!actor.destroyed}))
  }
  private syncDriven(){
    let moved=false
    for(const actor of this.live){
      if(actor.destroyed||(!actor.entry.script?.trim()&&!hasBlueprint(actor.entry.blueprint)))continue
      actor.bounds.setFromObject(actor.object)
      if(this.simulation?.follow(actor))moved=true
    }
    if(moved)this.simulation?.flush()
  }
  private playerBounds(active:boolean){
    if(!active)return null
    const eye=this.eye
    this.playBounds.min.set(eye.x-.34,eye.y-1.62,eye.z-.34)
    this.playBounds.max.set(eye.x+.34,eye.y+.12,eye.z+.34)
    return this.playBounds
  }
  private spawnRuntime(kind:string,x:number,y:number,z:number):SpawnResult{
    if(!kinds.includes(kind as Kind)||kind==='Model'||kind==='PlayerStart')return {error:`unknown prefab ${kind}`}
    if(this.live.length>=500||this.spawnedActors>=48)return {}
    const entry=actor(kind as Kind,x,z,y)
    this.spawnedActors++
    entry.name=`${kind} spawned ${this.spawnedActors}`
    let object:THREE.Group
    try{object=model(entry)}catch{this.spawnedActors--;return {error:`could not spawn ${kind}`}}
    this.objects.add(object)
    const live=describeLive(entry,object,true)
    this.live.push(live)
    if(entry.visible&&this.isGoal(entry))this.total++
    this.simulation?.include(live)
    return {actor:live}
  }
  private destroyRuntime(actor:Live){
    if(actor.destroyed)return
    actor.destroyed=true
    actor.object.visible=false
    if(!actor.collected&&this.isGoal(actor.entry))this.total=Math.max(0,this.total-1)
    actor.object.removeFromParent()
    this.simulation?.remove(actor)
  }
  private impulseRuntime(actor:Live,x:number,y:number,z:number){
    if(this.simulation?.impulse(actor,x,y,z))return
    const scale=.2/(actor.entry.body?.mass||defaultBody.mass)
    actor.object.position.x+=x*scale
    actor.object.position.y+=y*scale
    actor.object.position.z+=z*scale
  }
  startScripts(keys:ReadonlySet<string>,withPlayer=true){
    this.scriptTime=0
    beginActorAudio(this.live)
    this.scriptSession=bindScripts(this.scriptHosts(),keys,()=>this.scriptTime,this.vars)
    this.blueprintSession=bindBlueprints({
      actors:this.live,
      time:()=>this.scriptTime,
      keys,
      playerBox:()=>this.playerBounds(withPlayer),
      spawn:(kind,x,y,z)=>this.spawnRuntime(kind,x,y,z),
      destroy:actor=>{const live=this.live.find(item=>item===actor);if(live)this.destroyRuntime(live)},
      impulse:(actor,x,y,z)=>{const live=this.live.find(item=>item===actor);if(live)this.impulseRuntime(live,x,y,z)},
      playClip:actor=>{if(actor.entry.audio)playActorSound(actor.object,actor.entry.audio,false)},
      variables:this.vars,
      justCaught:actor=>this.caughtActors.has(actor),
      loadLevel:name=>this.requestLevel(name),
    })
    this.syncDriven()
    return [...this.scriptSession.errors,...this.blueprintSession.errors]
  }
  runScripts(time:number,dt:number){
    this.scriptTime=time
    const scriptBefore=this.scriptSession?.errors.length??0
    const blueprintBefore=this.blueprintSession?.errors.length??0
    this.scriptSession?.update(dt)
    this.blueprintSession?.tick(dt)
    this.syncDriven()
    const scriptError=this.scriptSession&&this.scriptSession.errors.length>scriptBefore?this.scriptSession.errors[this.scriptSession.errors.length-1]:''
    const blueprintError=this.blueprintSession&&this.blueprintSession.errors.length>blueprintBefore?this.blueprintSession.errors[this.blueprintSession.errors.length-1]:''
    return blueprintError||scriptError||''
  }
  pawnAirborne(){
    const sim=this.simulation
    if(!sim||!('grounded' in sim))return false
    return !sim.grounded||sim.velocity>.2
  }
  updatePawnMotion(seconds:number,horizontalSpeed:number,running:boolean){
    if(this.pawnKind!=='third')return
    tickPawn(this.pawn,seconds,horizontalSpeed,running,this.pawnAirborne())
  }
  syncPawnSecondary(seconds:number,lookAt:THREE.Vector3){
    if(this.pawnKind!=='third'||!this.pawn)return
    this.pawn.updateMatrixWorld(true)
    applyPawnSecondary(this.pawn,seconds,{
      lookAt,
      airborne:this.pawnAirborne(),
      sampleGround:(x,z)=>this.terrain.height(x,z),
    })
  }
  pawnAnimState(){return pawnLocomotionState(this.pawn)}
  animate(time:number,seconds:number){
    for(const actor of this.live){
      if(actor.destroyed||actor.collected)continue
      if((actor.entry.kind==='Model'||actorUsesArt(actor.entry))&&actor.object.visible)tickModel(actor.object,seconds)
      if(!actor.moving||!actor.entry.visible)continue
      const tags=actor.entry.behaviors!
      if(tags.includes('Spin'))actor.object.rotation.y+=seconds*2
      if(tags.includes('Bob'))actor.object.position.y=actor.base.y+Math.sin(time*2+actor.base.x)*.35
      actor.bounds.setFromObject(actor.object)
    }
  }
  private isGoal(entry:Actor){
    const tags=entry.behaviors??[]
    return tags.includes('Collectible')||tags.includes('Target')
  }
  private scoreActor(actor:Live){
    if(actor.collected||actor.destroyed||!this.isGoal(actor.entry))return
    actor.collected=true
    actor.object.visible=false
    this.collected++
    if(actor.entry.behaviors?.includes('Target'))this.simulation?.remove(actor)
    this.onEvent(this.total>0&&this.collected>=this.total?'finish':'collect')
  }
  shoot(){
    const miss={result:'miss' as const,name:''}
    if(this.pawnKind!=='first')return miss
    this.camera.getWorldDirection(this.shotDir)
    this.shotRay.near=.2
    this.shotRay.far=80
    this.shotRay.set(this.camera.position,this.shotDir)
    const roots:THREE.Object3D[]=[this.terrain.mesh]
    for(const actor of this.live)if(!actor.destroyed&&!actor.collected&&actor.object.visible)roots.push(actor.object)
    const hit=this.shotRay.intersectObjects(roots,true)[0]
    if(!hit)return miss
    let node:THREE.Object3D|null=hit.object
    let actor:Live|undefined
    while(node){
      if(node===this.terrain.mesh)return miss
      actor=this.live.find(item=>item.object===node)
      if(actor)break
      node=node.parent
    }
    if(!actor||actor.destroyed||actor.collected)return miss
    if(actor.entry.behaviors?.includes('Target')){
      this.scoreActor(actor)
      return {result:'target' as const,name:actor.entry.name}
    }
    if(actor.entry.body?.mode==='dynamic'){
      const force=9
      this.impulseRuntime(actor,this.shotDir.x*force,this.shotDir.y*force+1.5,this.shotDir.z*force)
      return {result:'impulse' as const,name:actor.entry.name}
    }
    return miss
  }
  respawn(){this.eye.copy(this.spawn);this.camera.position.copy(this.spawn);this.simulation?.reset(this.eye)}
  present(yaw:number,pitch:number){
    if(this.pawnKind!=='third'||!this.pawn){
      this.camera.position.copy(this.eye)
      this.camera.rotation.set(pitch,yaw,0,'YXZ')
      return
    }
    this.pawn.position.set(this.eye.x,this.eye.y-1.7,this.eye.z)
    this.pawn.rotation.set(0,yaw,0)
    this.setHeroLights(this.pawn.position,true,{rim:1.05,fill:.26})
    this.camera.rotation.set(pitch,yaw,0,'YXZ')
    this.camera.getWorldDirection(this.aimDir)
    this.aimDir.multiplyScalar(-1)
    this.aimAt.copy(this.eye)
    this.aimAt.y-=.42
    this.camRight.set(Math.cos(yaw),0,-Math.sin(yaw))
    this.aimAt.addScaledVector(this.camRight,.34)
    const distance=6.85
    this.aimRay.near=.4
    this.aimRay.far=distance
    this.aimRay.set(this.aimAt,this.aimDir)
    this.blockers.length=0
    this.blockers.push(this.terrain.mesh)
    for(const actor of this.live)if(actor.solid&&!actor.destroyed&&actor.object.visible)this.blockers.push(actor.object)
    const hit=this.aimRay.intersectObjects(this.blockers,true)[0]
    const span=hit?Math.max(.9,hit.distance-.4):distance
    this.camera.position.copy(this.aimAt).addScaledVector(this.aimDir,span).addScaledVector(this.camRight,-.28)
    this.camera.lookAt(this.aimAt)
    this.syncPawnSecondary(1/60,this.camera.position)
  }
  step(delta:THREE.Vector3,jump:boolean,spectator=false){
    const point=this.eye
    if(this.simulation?.move(point,delta,jump))this.onEvent('pad')
    this.simulation?.advance()
    if(spectator)return
    if(point.y<.6){this.respawn();this.onEvent('respawn');return}
    const body=new THREE.Vector3(point.x,point.y-.9,point.z)
    for(const actor of this.live){
      if(actor.destroyed||!actor.entry.visible||!actor.object.visible||actor.collected)continue
      const tags=actor.entry.behaviors??[]
      if(tags.includes('Collectible')&&!actor.collected&&actor.bounds.distanceToPoint(body)<.75)this.scoreActor(actor)
      else if(tags.includes('Hazard')&&actor.bounds.distanceToPoint(body)<.6){this.respawn();this.onEvent('respawn');return}
    }
  }
  quality=2
  playMode=false
  spectatorPlay=false
  heroStill=false
  valleyStillCapture=false
  private valleyWorld?:THREE.Group
  ensureValleyWorld(){
    if(this.valleyWorld)return
    const shore=valleyBackdropMountainMaterial(0)
    this.valleyWorld=buildValleyWorldComposition(this.scene,shore)
  }
  captureBackdropDiag(){
    return {still:this.valleyStillCapture,play:this.playMode,equirect:!!this.hdrEquirect,background:!!this.scene.background,sky:this.sky.visible}
  }
  setValleyStillCapture(on:boolean){
    this.valleyStillCapture=on
    const ibl=this.settings.ibl
    if(on)this.syncValleyStillBackdrop()
    if(ibl?.includes('valley_sky'))this.applyValleyHdrBackdrop(ibl)
    if(ibl?.includes('valley_sky'))this.rebuildEnvironment()
    this.applySunShadow()
    this.tunePost()
  }
  rebuildEnvironment(){this.refreshEnvironment(true)}
  private goldenSunScratch=new THREE.Vector3()
  /** Marketing stills — sun ~10° above horizon behind the camera for warm rim and long shadows. */
  orientGoldenHourSun(view:THREE.Camera,aimAt=new THREE.Vector3(0,2.8,-1)){
    const forward=this.goldenSunScratch.set(0,0,-1).applyQuaternion(view.quaternion)
    forward.y*=.38
    forward.normalize()
    const horiz=forward.clone().multiplyScalar(-1)
    horiz.y=0
    if(horiz.lengthSq()<1e-4)horiz.set(0,0,1)
    horiz.normalize()
    horiz.applyAxisAngle(new THREE.Vector3(0,1,0),.52)
    const elev=THREE.MathUtils.degToRad(11)
    const direction=new THREE.Vector3(horiz.x*Math.cos(elev),Math.sin(elev),horiz.z*Math.cos(elev)).normalize()
    const skyUniforms=this.sky.material.uniforms
    skyUniforms.sunPosition.value.copy(direction)
    skyUniforms.turbidity.value=1.55
    skyUniforms.rayleigh.value=5.1
    skyUniforms.mieCoefficient.value=.0034
    skyUniforms.mieDirectionalG.value=.9
    this.sun.position.copy(direction).multiplyScalar(60)
    const warm=new THREE.Color('#ffb36a')
    this.sun.color.copy(warm)
    this.sun.intensity=4.15
    this.sun.target.position.copy(aimAt)
    this.sun.target.updateMatrixWorld()
    this.hemi.intensity=.58
    this.hemi.color.set('#8ca8c8')
    this.hemi.groundColor.set('#d0a070')
    const fog=this.scene.fog as THREE.FogExp2
    fog.color.set('#d4b090')
    fog.density=this.settings.fog*.62
    this.scene.environmentIntensity=(this.settings.envIntensity??.72)*.62
    this.renderer.toneMappingExposure=this.settings.exposure*.92
    this.look?.sync(direction,warm,1)
  }
  private heroSkyDome?:THREE.Mesh
  private ensureHeroSkyDome(){
    if(this.heroSkyDome)return
    const dome=new THREE.Mesh(
      new THREE.SphereGeometry(1250,28,14),
      new THREE.MeshBasicMaterial({color:0x2f84d0,side:THREE.BackSide,depthWrite:false,fog:false,toneMapped:false,depthTest:false}),
    )
    dome.frustumCulled=false
    dome.renderOrder=-3
    dome.layers.enable(0);dome.layers.enable(1)
    this.scene.add(dome)
    this.heroSkyDome=dome
  }
  setHeroStill(on:boolean){
    this.heroStill=on
    if(on){
      this.ensureHeroSkyDome()
      this.heroSkyDome!.visible=true
      this.sky.visible=false
      this.scene.background=null
    }else if(this.heroSkyDome)this.heroSkyDome.visible=false
    this.tunePost()
  }
  benchOrbit=false
  private benchGround?:THREE.MeshStandardMaterial
  host!:HTMLElement
  private fitFrame(){
    const width=this.host.clientWidth||1, height=this.host.clientHeight||1
    this.camera.aspect=width/height;this.camera.updateProjectionMatrix()
    this.renderer.setSize(width,height)
    this.composer.setPixelRatio(this.renderer.getPixelRatio());this.composer.setSize(width,height)
    const drawing=this.renderer.getDrawingBufferSize(this.viewSize)
    const hdrPlay=this.playMode&&this.settings.ibl
    const aoScale=this.quality>1?(hdrPlay&&this.spectatorPlay?.3:1):.5
    this.ssao.setSize(Math.max(1,Math.floor(drawing.x*aoScale)),Math.max(1,Math.floor(drawing.y*aoScale)))
    this.look?.resize(drawing.x,drawing.y)
    this.syncAoCamera()
  }
  private syncAoCamera(){
    const view=this.aoCamera, camera=this.camera
    view.position.copy(camera.position);view.quaternion.copy(camera.quaternion);view.up.copy(camera.up)
    if(view.fov!==camera.fov||view.aspect!==camera.aspect||view.near!==camera.near||view.far!==camera.far){
      view.fov=camera.fov;view.aspect=camera.aspect;view.near=camera.near;view.far=camera.far;view.updateProjectionMatrix()
    }
    view.updateMatrixWorld()
    const uniforms=this.ssao.ssaoMaterial.uniforms
    uniforms.cameraProjectionMatrix.value.copy(view.projectionMatrix)
    uniforms.cameraInverseProjectionMatrix.value.copy(view.projectionMatrixInverse)
    uniforms.cameraNear.value=view.near;uniforms.cameraFar.value=view.far
  }
  private ssaoKernel=16
  private applySsaoKernel(size:number){
    if(this.ssaoKernel===size)return
    this.ssaoKernel=size
    const pass=this.ssao as SSAOPass&{kernel:THREE.Vector3[],_generateSampleKernel:(kernelSize:number)=>void}
    pass.kernel.length=0
    pass._generateSampleKernel(size)
    pass.ssaoMaterial.defines.KERNEL_SIZE=size
    pass.ssaoMaterial.uniforms.kernel.value=pass.kernel
    pass.ssaoMaterial.needsUpdate=true
  }
  private tunePost(){
    const settings=this.settings, expensive=this.quality>0, span=Math.max(1,this.camera.far-this.camera.near)
    const playHdr=this.playMode&&settings.ibl
    const goldenStill=this.valleyStillCapture
    const liteAo=playHdr&&this.spectatorPlay
    this.ssao.kernelRadius=this.quality===2?(liteAo?.78:this.playMode?1.1:1.35):1.05;this.ssao.minDistance=.12/span;this.ssao.maxDistance=2.6/span
    this.applySsaoKernel(liteAo?6:this.playMode&&this.quality===2?12:16)
    this.ssao.enabled=expensive&&settings.ssao&&this.quality===2&&!(this.playMode&&settings.ibl&&!this.spectatorPlay)&&!this.heroStill
    this.dof.enabled=expensive&&settings.dof
    const dof=this.dof.materialBokeh.uniforms
    if(!settings.dof)dof.focus.value=settings.dofFocus
    dof.aperture.value=settings.dofAperture;dof.maxblur.value=Math.min(.02,.003+settings.dofAperture)
    this.bloom.strength=settings.bloom*(this.quality===2?1:.72)
    this.bloom.enabled=expensive&&settings.bloom>.001&&!this.heroStill&&!goldenStill
      &&(!(this.playMode&&this.quality===1)&&!(playHdr&&settings.bloom<.22))
    this.bloom.radius=this.quality===2?.45:.34
    this.bloom.threshold=settings.ibl?0.84:0.9
    this.outline.enabled=expensive&&!this.playMode
    this.hdrClamp.enabled=!goldenStill&&!this.heroStill&&!(playHdr&&this.playMode&&this.quality===2)
    this.smaa.enabled=expensive&&(!this.playMode||(this.quality===2&&!settings.ibl))&&!this.heroStill
    const grade=this.grade.uniforms
    grade.contrast.value=settings.contrast;grade.saturation.value=settings.saturation;grade.temperature.value=settings.temperature
    grade.vignette.value=settings.vignetteStrength;grade.gradeOn.value=settings.grade?1:0;grade.vignetteOn.value=settings.vignette?1:0
    grade.aoOn.value=settings.ssao&&!this.ssao.enabled?1:0
    const stillGrade=this.valleyStillCapture
    this.grade.enabled=(settings.grade||settings.vignette||(settings.ssao&&!this.ssao.enabled)||stillGrade)&&!(this.playMode&&this.quality===1)&&!(playHdr&&this.playMode&&this.quality===2&&!this.valleyStillCapture)
    if(stillGrade)this.smaa.enabled=expensive
  const hours=this.settings.time, phase=(hours-6)/12*Math.PI, elevation=Math.sin(phase)
  const dayLit=smooth(-.12,.28,elevation)
  const shaftOn=this.quality===2&&!this.benchOrbit&&((this.playMode&&!this.spectatorPlay&&!playHdr)||goldenStill)
  this.godRays.enabled=shaftOn&&settings.bloom>.04&&!this.heroStill&&!goldenStill
  const goldenShaft=smooth(.38,.06,elevation)
  this.godRays.uniforms.sunStrength.value=goldenStill
    ?.16+goldenShaft*.14
    :settings.ibl?(dayLit>.15?.34:.22):(dayLit>.12?.42:.32)
    if(this.benchOrbit){
      this.outline.enabled=false
      this.smaa.enabled=false
      this.ssao.enabled=false
      this.bloom.enabled=false
      this.dof.enabled=false
      this.grade.enabled=false
      this.godRays.enabled=false
    }
  }
  private refreshEnvironment(force=false){
    const ibl=this.settings.ibl
    const goldenStill=this.valleyStillCapture&&!!ibl?.includes('valley_sky')
    const size=goldenStill?256:this.quality===0&&this.playMode?64:this.quality>1?(this.playMode?128:256):128
    if(ibl&&!goldenStill){
      const hdrKey=`${ibl}:${size}`
      if(!force&&hdrKey===this.envHdrKey&&this.scene.environment){
        if(!this.hdrEquirect)this.hdrEquirect=cachedHdriTexture(ibl)??null
        this.applyValleyHdrBackdrop(ibl)
        this.syncValleyStillBackdrop()
        this.envDirty=false;return
      }
      if(this.envHdrLoading)return
      this.envHdrLoading=true
      loadHdriEnvironment(ibl,this.pmrem).then(next=>{
        const previous=this.envTarget
        this.envTarget=next.target;this.hdrEquirect=next.equirect;this.scene.environment=next.texture
        this.applyValleyHdrBackdrop(ibl)
        if(previous&&previous!==next.target)previous.dispose()
        this.envHdrKey=hdrKey;this.envKeyPublic=hdrKey;this.envDirty=false;this.envAt=performance.now()
      }).catch(()=>{/* sky probe fallback below */}).finally(()=>{this.envHdrLoading=false})
      return
    }
    this.sky.visible=true
    if(this.scene.background)this.scene.background=null
    const source=this.sky.material.uniforms, target=this.probe.material.uniforms
    target.turbidity.value=source.turbidity.value;target.rayleigh.value=source.rayleigh.value
    target.mieCoefficient.value=source.mieCoefficient.value;target.mieDirectionalG.value=source.mieDirectionalG.value
    target.sunPosition.value.copy(source.sunPosition.value)
    const cycling=this.settings.cycle
    const sun=source.sunPosition.value
    const bucket=cycling?0:Math.round(this.settings.time*2)/2
    const key=cycling
      ?`${sun.x.toFixed(2)}:${sun.y.toFixed(2)}:${sun.z.toFixed(2)}:${size}`
      :`${bucket.toFixed(1)}:${size}`
    const minGap=cycling?200:this.playMode?6000:1200
    if(!force&&this.playMode&&!cycling&&this.scene.environment&&!document.hidden){this.envDirty=false;return}
    if(!force&&key===this.envKey&&this.scene.environment){this.envDirty=false;return}
    const now=performance.now()
    if(!force&&!this.scene.environment)this.envDirty=true
    if(!force&&this.scene.environment&&this.envKey&&(document.hidden||now-this.envAt<minGap)){this.envDirty=true;return}
    try{
      const next=this.pmrem.fromScene(this.probeScene,.05,1,200,{size})
      const previous=this.envTarget
      this.envTarget=next;this.scene.environment=next.texture
      if(previous&&previous!==next)previous.dispose()
      this.envKey=key;this.envKeyPublic=key;this.envHdrKey='';this.envDirty=false;this.envAt=now
    }catch{/* keep the last sky probe */}
  }
  /** Valley HDR — PMREM lights the scene; background uses the equirect map in stills, procedural Sky in Play. */
  private syncValleyStillBackdrop(){
    const ibl=this.settings.ibl
    if(!this.valleyStillCapture||!ibl?.includes('valley_sky'))return
    this.scene.background=null
    this.scene.backgroundIntensity=1
    this.sky.visible=true
  }
  private applyValleyHdrBackdrop(ibl:string){
    if(ibl.includes('valley_sky')){
      const skyMap=this.hdrEquirect??cachedHdriTexture(ibl)
      if(this.heroStill)return
      if(this.playMode&&!this.valleyStillCapture){
        this.scene.background=null
        this.scene.backgroundIntensity=1
        this.sky.visible=true
        return
      }
      if(this.valleyStillCapture){
        this.scene.background=null
        this.scene.backgroundIntensity=1
        this.sky.visible=true
        return
      }
      if(skyMap){
        this.scene.background=skyMap
        this.scene.backgroundIntensity=.84
        this.sky.visible=false
        return
      }
      this.scene.background=null
      this.scene.backgroundIntensity=1
      this.sky.visible=true
      return
    }
    const skyMap=cachedHdriTexture(ibl)
    if(skyMap){
      this.scene.background=skyMap
      this.scene.backgroundIntensity=.78
      this.sky.visible=false
      return
    }
    this.scene.background=null
    this.scene.backgroundIntensity=1
    this.sky.visible=true
  }
  envKeyPublic=''
  skySample={r:0,g:0,b:0}
  private sampleSkyPixel(){
    const canvas=this.renderer.domElement
    const w=canvas.width,h=canvas.height
    if(w<8||h<8)return
    const gl=this.renderer.getContext() as WebGL2RenderingContext|WebGLRenderingContext
    const pixels=new Uint8Array(4)
    const view=this.renderCamera??this.camera
    const ray=new THREE.Raycaster()
    const probes=[.18,.36,.5,.64,.82]
    let best={r:0,g:0,b:0,score:-999}
    for(const u of probes){
      for(const v of [.92,.95,.97]){
        ray.setFromCamera(new THREE.Vector2(u*2-1,1-v*2),view)
        ray.layers.enable(1);ray.layers.enable(2)
        const block=ray.intersectObjects(this.scene.children,true).some(hit=>{
          if(hit.object===this.sky||hit.object===this.stars)return false
          let node:THREE.Object3D|null=hit.object
          while(node){if(node.name==='valleyBackdrop')return false;node=node.parent}
          return hit.distance<28
        })
        if(block)continue
        gl.readPixels(Math.floor(w*u),Math.floor(h*v),1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
        const score=pixels[2]!-pixels[0]!
        if(score>best.score)best={r:pixels[0]!,g:pixels[1]!,b:pixels[2]!,score}
      }
    }
    if(best.score>-999)this.skySample={r:best.r,g:best.g,b:best.b}
  }
  private updateAutofocus(dt:number){
    if(!this.settings.dof||this.quality<1)return
    this.camera.updateMatrixWorld()
    this.centerRay.setFromCamera(this.ndcCenter,this.camera)
    const roots:THREE.Object3D[]=[this.terrain.mesh]
    for(const actor of this.live)if(!actor.destroyed&&!actor.collected&&actor.object.visible)roots.push(actor.object)
    const hit=this.centerRay.intersectObjects(roots,true)[0]
    const goal=hit?Math.max(.4,hit.distance):this.settings.dofFocus
    const blend=1-Math.exp(-Math.max(0,dt)/.14)
    this.dofSmoothed+= (goal-this.dofSmoothed)*blend
    this.dof.materialBokeh.uniforms.focus.value=this.dofSmoothed
    this.dofFocusPublic=this.dofSmoothed
  }
  dofFocusPublic=28
  setQuality(level:number){
    this.quality=THREE.MathUtils.clamp(Math.round(level),0,2)
    const hdrCap=this.playMode&&this.settings.ibl
    const epicCap=hdrCap?(this.spectatorPlay?1:this.playMode?1:1.5):1.75
    const ratio=[.42,this.playMode?.8:1,Math.min(devicePixelRatio,epicCap)][this.quality]
    this.renderer.setPixelRatio(this.benchOrbit?.32:ratio)
    const shadowSize=this.shadowResolution()
    this.renderer.shadowMap.enabled=shadowSize>0
    this.renderer.shadowMap.type=this.quality===2?THREE.PCFSoftShadowMap:THREE.PCFShadowMap
    this.fitFrame()
    this.tunePost()
    this.applySunShadow()
    this.applyActorShadows()
    this.look?.setQuality(this.quality)
    if(this.look){
      if(this.benchOrbit){
        if(!this.benchGround)this.benchGround=new THREE.MeshStandardMaterial({color:'#5a7354',flatShading:true,roughness:1})
        this.terrain.mesh.material=this.benchGround
      }else this.terrain.mesh.material=this.look.terrain
    }
    if(this.playMode&&this.live.length){
      const lean=this.live.length>1500||this.live.length>42
      const coarse=lean||this.quality===0
      this.staticBatcher.rebuild(this.live,this.objects,true,coarse,coarse)
      for(const actor of this.live){
        if(!actor.object.userData.batched)continue
        actor.object.getWorldPosition(this.aiPoint)
        actor.bounds.setFromCenterAndSize(this.aiPoint,new THREE.Vector3(.6,.6,.6))
      }
    }
    if(!this.benchOrbit)this.refreshEnvironment(true)
    else if(this.envDirty)this.refreshEnvironment()
  }
  get software(){
    const gl=this.renderer.getContext(), info=gl.getExtension('WEBGL_debug_renderer_info')
    return /swiftshader|llvmpipe|software/i.test(String(info?gl.getParameter(info.UNMASKED_RENDERER_WEBGL):''))
  }
  setPassCamera(view:THREE.Camera){this.renderCamera=view
    for(const pass of this.composer.passes){
      const maybe=pass as {camera?:THREE.Camera}
      if(maybe.camera)maybe.camera=view
    }
  }
  private renderCamera:THREE.Camera
  render(time:number){
    const dt=this.shown?Math.min(.05,Math.max(0,time-this.shown)):0
    this.shown=time
    if(this.valleyStillCapture)this.syncValleyStillBackdrop()
    if(!this.benchOrbit){
      tickEmitters(this.objects,dt,this.quality)
      if(this.valleyWorld)tickValleyBirds(this.valleyWorld,time)
    }
    this.clock.value=time
    strataWindTime.value=time
    if(this.envDirty)this.refreshEnvironment()
    if(dt>0)this.updateAutofocus(dt)
    if(this.godRays.enabled){
      const view=this.renderCamera??this.camera
      this.sunScreen.copy(this.sun.position).project(view)
      const rays=this.godRays.uniforms
      rays.sunUv.value.set(this.sunScreen.x*.5+.5,this.sunScreen.y*.5+.5)
      rays.sunVisible.value=this.sunScreen.z<1&&this.sunScreen.z>0&&this.sunScreen.x>-1.2&&this.sunScreen.x<1.2&&this.sunScreen.y>-1.2&&this.sunScreen.y<1.2?1:0
    }
    if(this.ssao.enabled)this.syncAoCamera()
    if(this.benchOrbit)this.perf={frustumCulled:0,lodSwapped:0,instances:this.staticBatcher.root.children.reduce((sum,child)=>sum+((child as THREE.InstancedMesh).count??0),0)}
    else{
      this.perf=updateScenePerf(this.camera,this.live,this.quality,this.staticBatcher,this.benchOrbit,this.valleyStillCapture)
      if(!this.benchOrbit&&++this.shadowTick%6===0){
        const scenery:THREE.Object3D[]=[]
        this.scene.traverse(node=>{
          if(node===this.sky||node===this.stars||node===this.objects||node===this.staticBatcher.root||node===this.terrain.mesh)return
          if(node===this.look?.water||node===this.look?.grass||node===this.look?.cover||node===this.pawn)return
          if(node instanceof THREE.InstancedMesh||node instanceof THREE.Mesh)scenery.push(node)
        })
        applyShadowCasters(this.camera,this.quality,[this.objects,this.staticBatcher.root,...scenery],[])
        this.terrain.mesh.castShadow=false
        this.sun.castShadow=this.shadowResolution()>0
      }
    }
    this.renderer.info.reset()
    const view=this.renderCamera??this.camera
    const playHdr=this.playMode&&this.settings.ibl
    const litePlay=this.playMode&&(this.quality===1||playHdr)&&this.quality>0&&!this.dof.enabled&&!this.ssao.enabled&&!this.bloom.enabled&&!this.grade.enabled&&(!this.settings.vignette||this.settings.vignetteStrength<.01)
    const hdrPlayFast=playHdr&&this.quality===2&&!this.heroStill&&!this.valleyStillCapture
    if(this.quality===0||litePlay||this.benchOrbit||this.heroStill||hdrPlayFast)this.renderer.render(this.scene,view)
    else this.composer.render()
    if(this.settings.ibl?.includes('valley_sky')&&(this.valleyStillCapture||!this.playMode))this.sampleSkyPixel()
  }
}
