import * as THREE from 'three'
import { TerrainSurface, type Terrain } from './terrain'
import { actor, defaultSettings, type Actor, type Scene } from './runtime'
import type { Blueprint } from './blueprint/graph'
import type { GameVar } from './variables'
import type { HudWidget } from './hud'

const {clamp, smoothstep} = THREE.MathUtils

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

function caughtGraph():Blueprint {
  return {
    nodes:[
      {id:'caught',type:'OnCaught',x:60,y:80},
      {id:'hurt',type:'SetNumber',x:320,y:70,values:{name:'Energy',value:28}},
      {id:'say',type:'Print',x:580,y:70,values:{text:'Bridge guard!',value:0}},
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
      {id:'msg',type:'SetString',x:300,y:70,values:{name:'Motto',value:'Cross the river — collect eight relics'}},
    ],
    wires:[{id:'w1',from:'start',fromPin:'then',to:'msg',toPin:'exec'}],
  }
}

function valleyHeight(x:number,z:number):number {
  const radius=Math.hypot(x,z)
  const rim=smoothstep(radius,8.6,10.4)
  const riverAxis=0.28*Math.sin(z*.38)+0.18*Math.sin(z*.12+1.1)
  const riverDist=Math.abs(x-riverAxis)
  const riverMask=1-smoothstep(riverDist,.28,2.05)
  const riverFloor=-0.42+smoothstep(riverDist,.4,2.8)*.55
  const westRidge=smoothstep(-x,-.6,4.8)*(2.4+.9*Math.sin(z*.22+.4))
  const eastBank=smoothstep(x,1.8,5.2)*(1.05+.35*Math.cos(z*.31))
  const meadow=.62+.14*Math.sin(x*.62+z*.41)
  const ripples=.18*Math.sin(x*2.05+z*1.63)*Math.sin(z*2.2-x*.77)
  let height=meadow+westRidge*.85+eastBank*.55+ripples
  height=height*(1-riverMask*.72)+riverFloor*riverMask
  height-=rim*4.5
  return clamp(height,-.55,9.2)
}

function buildTerrain():{terrain:Terrain, ground:(x:number,z:number)=>number} {
  const surface=new TerrainSurface()
  const terrain=surface.fromHeightField(valleyHeight)
  const ground=(x:number,z:number)=>surface.sampleHeight(x,z)
  return {terrain,ground}
}

function tree(actors:Actor[], x:number,z:number, asset:string, scale:number, ground:(x:number,z:number)=>number){
  const y=ground(x,z)
  actors.push({...actor('Pine',x,z,y),asset,scale:[scale,scale,scale]})
}

function relic(actors:Actor[], x:number,z:number, ground:(x:number,z:number)=>number, extra?:Partial<Actor>){
  actors.push({...actor('Coin',x,z,ground(x,z)+1.1),behaviors:['Collectible','Spin','Bob'],...extra})
}

const numbered=(actors:Actor[])=>{actors.forEach((entry,index)=>entry.name+=` ${String(index+1).padStart(2,'0')}`);return actors}

export function buildValleyScene():Scene {
  const {terrain,ground}=buildTerrain()
  const start=actor('PlayerStart',4.6,8.8,ground(4.6,8.8)+.04)
  start.pawn='third'
  start.color='#7ee0ff'
  start.rotation=[0,Math.PI,0]
  start.name='Player Start'
  const actors:Actor[]=[start]

  actors.push({...actor('Column',4.2,7.1,ground(4.2,7.1)),color:'#cfc6b4',scale:[.85,1,.85],blueprint:shrineGraph()})

  const bridgeZ=-.35
  const deckY=Math.max(ground(0,bridgeZ)+1.35,1.75)
  for(let step=0;step<6;step++){
    const x=-2.4+step*1.05
    actors.push({
      ...actor('Platform',x,bridgeZ,deckY),scale:[1.08,.32,2.6],
      color:step%2?'#a8845c':'#8f6d48',
    })
  }
  for(const [x,z,scale] of [[-2.5,bridgeZ,.9],[-2.5,bridgeZ,1.5],[3.2,bridgeZ,.9],[3.2,bridgeZ,1.5]] as const){
    actors.push({...actor('Column',x,z,deckY-scale*.5),scale:[.35,scale,.35],color:'#6d5a48'})
  }

  const pathSteps=[[4.6,7.2],[4.3,5],[4.1,2.5],[3.8,.2],[2.5,-2.8],[.8,-5.2],[-1.5,-6.5]] as const
  pathSteps.forEach(([x,z],index)=>{
    const y=ground(x,z)+.05
    actors.push({...actor('Platform',x,z,y),scale:[index<4?1.15:.95,1,index<4?1.15:.95],color:index%2?'#9cab7e':'#b8c48e'})
  })

  relic(actors,3.9,5.8,ground)
  relic(actors,4,.8,ground)
  relic(actors,1.2,bridgeZ,()=>deckY+.35)
  relic(actors,-3.2,-2.5,ground)
  relic(actors,-5.8,-4.2,ground)
  relic(actors,-6.4,-1.2,ground,{behaviors:['Collectible','Spin']})
  relic(actors,-2.2,3.8,ground)
  relic(actors,6.2,-6.8,ground)

  actors.push({...actor('Pad',-.8,-6.8,ground(-.8,-6.8)+.1)})

  actors.push({...actor('Waypoint',1.1,bridgeZ,deckY),id:'wp-a',name:'Waypoint A'})
  actors.push({...actor('Waypoint',-5.5,-3.4,ground(-5.5,-3.4)),id:'wp-b',name:'Waypoint B'})
  actors.push({
    ...actor('Enemy',-.4,1.8,ground(-.4,1.8)),id:'guard',name:'Bridge Guard',color:'#ff6688',
    sight:9.5,speed:2.65,catchRadius:1.25,patrol:['wp-a','wp-b'],blueprint:caughtGraph(),
  })

  actors.push({
    ...actor('Emitter',-7.2,1.6,ground(-7.2,1.6)+.2),color:'#d6ff8e',emitRate:22,emitLife:2.8,
    emitVelocity:[.15,1.4,.1],emitSize:.09,
  })
  actors.push({
    ...actor('Emitter',-6.4,-2.2,ground(-6.4,-2.2)+.3),color:'#9df0ff',emitRate:16,emitLife:2.4,
    emitVelocity:[0,1.1,0],emitSize:.11,
  })
  actors.push({
    ...actor('Emitter',5.6,4.8,ground(5.6,4.8)+1.4),color:'#ffd9a6',emitRate:28,emitLife:1.35,
    emitVelocity:[-.2,2.2,.15],emitSize:.08,
  })
  actors.push({
    ...actor('Emitter',0,bridgeZ,deckY+.2),color:'#ffe7b8',emitRate:12,emitLife:1.6,
    emitVelocity:[.25,1.8,-.1],emitSize:.07,
  })

  actors.push({...actor('Tower',-7.3,-3.8,ground(-7.3,-3.8)),asset:'/assets/ruins/crypt.glb',scale:[.38,.38,.38]})
  actors.push({...actor('Column',-5.9,-5.1,ground(-5.9,-5.1)),asset:'/assets/ruins/pillar_obelisk.glb',scale:[.82,.82,.82],color:'#b8a998'})
  actors.push({...actor('Column',-6.8,-2.1,ground(-6.8,-2.1)),asset:'/assets/ruins/gravestone.glb',scale:[.6,.6,.6]})
  actors.push({...actor('Column',-4.6,-1.6,ground(-4.6,-1.6)),asset:'/assets/ruins/gravestone.glb',scale:[.5,.5,.5],rotation:[0,.6,0]})

  for(const [x,z,s] of [[-8.2,.8,1.35],[-7.4,3.2,1.1],[-6.2,5.5,.95],[-5.4,1.8,1.25],[-4.8,-5.6,1.15],[-3.6,-7.2,1.05],[-8.6,-2.8,1.2],[-2.8,4.2,.85],[-7.8,-6.4,1.3],[-5.1,6.8,1]] as const)tree(actors,x,z,'/assets/trees/birch.glb',s,ground)
  for(const [x,z,s] of [[6.4,5.2,1.1],[7.2,1.4,1.05],[5.5,-4.6,.9],[6.8,-7.4,1.15],[4.8,3.3,.95],[7.5,-1.8,1],[3.2,6.5,.85]] as const)tree(actors,x,z,'/assets/trees/oak.glb',s,ground)
  for(const [x,z,s] of [[-3.4,2.6,.75],[-4.8,.4,.7],[-6.1,4.1,.8],[5.2,-2.2,.72],[3.4,-7.6,.68],[-2.2,-5.4,.74]] as const){
    const y=ground(x,z)
    actors.push({...actor('Pine',x,z,y),asset:'/assets/foliage/bush_detailed.glb',scale:[s,s,s]})
  }
  for(const [x,z,s] of [[-4.2,5.8,.65],[-5.6,-3.3,.6],[4.1,-5.4,.55]] as const){
    const y=ground(x,z)
    actors.push({...actor('Pine',x,z,y),asset:'/assets/foliage/flowers.glb',scale:[s,s,s]})
  }

  for(const [x,z,s,asset] of [[-9,2.2,1.25,'/assets/cliffs/cliff_large.glb'],[8.4,-5.6,1.15,'/assets/cliffs/cliff_large.glb'],[-7.6,7.2,1.05,'/assets/cliffs/cliff_large.glb'],[2.2,-8.6,.95,'/assets/rocks/rock_large.glb'],[-1.5,8.4,.88,'/assets/rocks/quaternius_rock.glb'],[7.6,7.2,.9,'/assets/rocks/quaternius_rock.glb']] as const){
    const y=ground(x,z)
    actors.push({...actor('Boulder',x,z,y),asset,scale:[s,s,s]})
  }
  for(const [x,z] of [[-.8,bridgeZ],[1.6,-1.2],[5,-3.4],[-3.2,6.2]] as const){
    const y=ground(x,z)
    actors.push({...actor('Boulder',x,z,y),asset:'/assets/polyhaven/coast_rocks_01/coast_rocks.gltf',scale:[.52,.52,.52]})
  }

  actors.push(actor('Lamp',5.2,7.4,ground(5.2,7.4)+.02),actor('Lamp',-.8,bridgeZ,deckY+.15),actor('Lamp',-6.6,-4.4,ground(-6.6,-4.4)))
  actors.push({...actor('Sphere',-6.2,-3.6,ground(-6.2,-3.6)+1.1),color:'#53dcaf',behaviors:['Bob'],blueprint:spinGraph()})

  const variables:GameVar[]=[{name:'Energy',type:'number',value:100},{name:'Motto',type:'string',value:'Strata Valley'}]
  const hud:HudWidget[]=[
    {id:'motto',kind:'text',name:'Motto',anchor:'top-left',x:18,y:14,w:300,h:36,text:'',bind:'Motto',color:'#fff0d0',size:17,min:0,max:1,amount:0},
    {id:'energy',kind:'bar',name:'Energy',anchor:'bottom-left',x:16,y:-18,w:188,h:14,text:'',bind:'Energy',color:'#67e2bd',size:13,min:0,max:100,amount:100},
  ]

  return {
    version:2,name:'Strata Valley',
    settings:{
      ...defaultSettings(),time:16.85,cycle:true,fog:.013,bloom:.9,exposure:1.2,ssao:true,
      grade:true,vignette:true,vignetteStrength:.28,contrast:1.06,saturation:1.1,temperature:.16,shadows:3,
    },
    actors:numbered(actors),variables,hud,terrain,
    bookmarks:[
      {position:[12.5,5.4,11.8],target:[-.2,.75,-2.2]},
      null,null,null,null,null,null,null,null,
    ],
  }
}