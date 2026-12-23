import * as THREE from 'three'
import { TerrainSurface, type Terrain } from './terrain'
import { actor, defaultSettings, type Actor, type Scene } from './runtime'
import type { Blueprint } from './blueprint/graph'
import type { GameVar } from './variables'
import type { HudWidget } from './hud'

const {clamp, smoothstep} = THREE.MathUtils

const woodMap='/assets/pbr/terrain/dirt/color.jpg'
const woodTint='#dcc2a0'
const woodDark='#6f5642'

function appendValleyCoastRim(actors:Actor[],ground:(x:number,z:number)=>number){
  const spots=[
    [-9.5,2.6,1.32,'/assets/cliffs/cliff_large.glb',.45],[-8.4,6.4,1.15,'/assets/cliffs/cliff_large.glb',.9],
    [-9.2,-6.4,1.18,'/assets/rocks/rock_large.glb',.35],[8.8,-6.2,1.12,'/assets/cliffs/cliff_large.glb',2.3],
    [9.4,3.6,.98,'/assets/rocks/rock_large.glb',2.8],[4.2,-9.4,1.02,'/assets/cliffs/cliff_large.glb',-.15],
    [-3.5,9.8,.92,'/assets/polyhaven/coast_rocks_01/coast_rocks.gltf',2.45],[-6.2,-9.2,1.08,'/assets/cliffs/cliff_large.glb',.65],
  ] as const
  for(const [x,z,scale,asset,face] of spots){
    const y=ground(x,z)-(asset.includes('cliff')?.28:.1)
    actors.push({
      ...actor('Boulder',x,z,y),asset,scale:[scale,scale*(asset.includes('cliff')?1.02:.94),scale],
      rotation:[0,face,(x*z)%1*.06-.03],name:'Coast rock',
    })
  }
}

function appendValleyBridge(actors:Actor[],ground:(x:number,z:number)=>number,bridgeZ:number,deckY:number){
  const water=-.42
  actors.push({...actor('Platform',0,bridgeZ,deckY),scale:[1.82,.66,.74],color:woodTint,map:woodMap,roughness:.86,name:'Bridge deck'})
  const pileXs=[-3.15,-1.58,0,1.58,3.15] as const
  const pileZs=[bridgeZ-1.02,bridgeZ+1.02] as const
  for(const x of pileXs){
    const bed=Math.min(ground(x,bridgeZ),water-.08)
    const pileH=Math.max(deckY-.14-bed,.55)
    const midY=bed+pileH*.5
    const yScale=pileH/2.92
    for(const z of pileZs){
      actors.push({...actor('Column',x,z,midY),scale:[.2,yScale,.2],color:woodDark,map:woodMap,roughness:.92,name:'Bridge pile'})
    }
    actors.push({...actor('Crate',x,bridgeZ,deckY-.2),scale:[.92,.07,2.48],color:woodDark,map:woodMap,roughness:.9,name:'Bridge beam'})
  }
  for(let segment=0;segment<7;segment++){
    const x=-3+segment
    for(const zOff of [-1.26,1.26] as const){
      actors.push({...actor('Column',x,bridgeZ+zOff,deckY+.2),scale:[.09,.32,.09],color:woodDark,map:woodMap,roughness:.9,name:'Bridge post'})
    }
    if(segment<6){
      const railX=x+.5
      for(const zOff of [-1.26,1.26] as const){
        actors.push({...actor('Crate',railX,bridgeZ+zOff,deckY+.36),scale:[1.04,.06,.1],color:woodTint,map:woodMap,roughness:.88,name:'Bridge rail'})
      }
    }
  }
  for(const [x,z] of [[-3.35,bridgeZ],[3.35,bridgeZ]] as const){
    const bank=ground(x,z)
    const rampY=bank+(deckY-bank)*.42
    actors.push({
      ...actor('Platform',x,z,rampY),scale:[.42,.38,.68],color:woodTint,map:woodMap,roughness:.88,
      rotation:[0,x<0?Math.PI*.08:-Math.PI*.08,0],name:'Bridge ramp',
    })
  }
}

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
  const angle=Math.atan2(x,z)
  const coastWave=0.26*Math.sin(angle*6.8+.35)+0.14*Math.cos(angle*11.4-1.05)+0.08*Math.sin(angle*14.2+z*.4)
  const rimEdge=9.15+coastWave
  const rim=smoothstep(radius,rimEdge,rimEdge+1.65)
  const riverAxis=0.32*Math.sin(z*.34)+0.22*Math.sin(z*.11+1.05)+0.08*Math.cos(x*.4)
  const riverDist=Math.abs(x-riverAxis)
  const riverMask=1-smoothstep(riverDist,.32,2.35)
  const riverFloor=-0.52+smoothstep(riverDist,.45,3.1)*.62
  const westRidge=smoothstep(-x,-.4,5.4)*(2.85+1.05*Math.sin(z*.19+.55)+.35*Math.cos(x*.28))
  const eastCliff=smoothstep(x,2.1,6.2)*(1.35+.42*Math.cos(z*.27-.2))
  const northHill=smoothstep(-z,2.8,7.5)*(.55+.25*Math.sin(x*.5))
  const meadow=.68+.16*Math.sin(x*.58+z*.39)+.09*Math.cos(z*.71-x*.33)
  const ripples=.2*Math.sin(x*1.9+z*1.55)*Math.sin(z*2.05-x*.8)
  let height=meadow+westRidge*.92+eastCliff*.58+northHill*.4+ripples
  height=height*(1-riverMask*.76)+riverFloor*riverMask
  height-=rim*5.2
  return clamp(height,-.58,10.4)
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

function relic(actors:Actor[], x:number,z:number, height:(x:number,z:number)=>number, extra?:Partial<Actor>){
  actors.push({...actor('Coin',x,z,height(x,z)+1.05),behaviors:['Collectible','Spin','Bob'],...extra})
}

const numbered=(actors:Actor[])=>{actors.forEach((entry,index)=>entry.name+=` ${String(index+1).padStart(2,'0')}`);return actors}

export function buildValleyScene():Scene {
  const {terrain,ground}=buildTerrain()
  const sx=5.2, sz=9.4
  const start=actor('PlayerStart',sx,sz,ground(sx,sz)+.04)
  start.pawn='third'
  start.color='#7ee0ff'
  start.rotation=[0,Math.PI*.92,0]
  start.name='Player Start'
  const actors:Actor[]=[start]

  actors.push({
    ...actor('Column',4.8,7.8,ground(4.8,7.8)),color:'#e8dfd0',scale:[.9,1.05,.9],
    map:'/assets/pbr/stone/color.jpg',roughness:.9,blueprint:shrineGraph(),
  })
  actors.push({...actor('Column',5.6,7.2,ground(5.6,7.2)),asset:'/assets/ruins/pillar_obelisk.glb',scale:[.62,.62,.62],color:'#b8a998'})

  const bridgeZ=-.15
  const deckY=Math.max(ground(0,bridgeZ)+1.42,1.82)
  appendValleyBridge(actors,ground,bridgeZ,deckY)

  const pathSteps=[[5.2,7.5],[4.8,4.8],[4.4,2.2],[3.9,-.5],[2.6,-3.2],[1,-5.6],[-1.8,-7.2],[-4.2,-7.8]] as const
  pathSteps.forEach(([x,z],index)=>{
    const y=ground(x,z)+.05
    actors.push({
      ...actor('Platform',x,z,y),scale:[index<5?1.2:1,.92,index<5?1.2:1],
      color:index%2?'#d6ccc0':'#cbc3b6',map:'/assets/pbr/stone/color.jpg',roughness:.9,
    })
  })

  relic(actors,4.2,6.2,ground)
  relic(actors,4.3,1.1,ground)
  relic(actors,1.4,bridgeZ,()=>deckY+.32)
  relic(actors,-3.5,-2.8,ground)
  relic(actors,-6.2,-4.6,ground)
  relic(actors,-6.9,-.6,ground,{behaviors:['Collectible','Spin']})
  relic(actors,-2.5,4.2,ground)
  relic(actors,6.6,-7.2,ground)

  actors.push({...actor('Pad',-1.2,-7.5,ground(-1.2,-7.5)+.1)})

  actors.push({...actor('Waypoint',1.4,bridgeZ,deckY),id:'wp-a',name:'Waypoint A'})
  actors.push({...actor('Waypoint',-6.2,-3.8,ground(-6.2,-3.8)),id:'wp-b',name:'Waypoint B'})
  actors.push({
    ...actor('Enemy',-6.4,-5.1,ground(-6.4,-5.1)),id:'guard',name:'Bridge Guard',color:'#ff6688',
    sight:10,speed:2.7,catchRadius:1.25,patrol:['wp-b','wp-a'],blueprint:caughtGraph(),
  })

  const emitter=(x:number,z:number,color:string,rate:number,life:number,vel:[number,number,number],size:number)=>{
    const y=ground(x,z)+.25
    actors.push({...actor('Emitter',x,z,y),color,emitRate:rate,emitLife:life,emitVelocity:vel,emitSize:size})
  }
  emitter(-7.8,2.4,'#d6ff8e',24,2.9,[.12,1.35,.08],.09)
  emitter(-6.9,-2.5,'#9df0ff',18,2.5,[0,1.05,0],.11)
  emitter(6.1,5.6,'#ffd9a6',30,1.4,[-.18,2.1,.12],.08)
  emitter(.5,bridgeZ,'#ffe7b8',14,1.7,[.22,1.65,-.08],.07)
  emitter(-4.2,6.4,'#fff4c8',20,2.2,[.08,1.2,.05],.06)
  emitter(3.2,-6.8,'#e8d4b0',16,1.5,[.05,.9,.12],.05)

  actors.push({...actor('Tower',-7.8,-4.2,ground(-7.8,-4.2)),asset:'/assets/ruins/crypt.glb',scale:[.4,.4,.4]})
  actors.push({...actor('Column',-6.4,-5.6,ground(-6.4,-5.6)),asset:'/assets/ruins/pillar_obelisk.glb',scale:[.78,.78,.78],color:'#b8a998'})
  actors.push({...actor('Column',-7.2,-1.8,ground(-7.2,-1.8)),asset:'/assets/ruins/gravestone.glb',scale:[.62,.62,.62]})
  actors.push({...actor('Column',-5.1,-1.2,ground(-5.1,-1.2)),asset:'/assets/ruins/gravestone.glb',scale:[.52,.52,.52],rotation:[0,.55,0]})
  actors.push({...actor('Column',-5.8,-3.1,ground(-5.8,-3.1)),asset:'/assets/ruins/gravestone.glb',scale:[.48,.48,.48],rotation:[0,1.1,0]})

  const birchSpots=[[-8.8,1.2,1.3],[-7.6,3.6,1.05],[-6.5,6.2,.98],[-5.6,2.2,1.2],[-5.1,-6.2,1.1],[-3.9,-7.8,1],[-8.9,-3.2,1.15],[-3.2,4.8,.88],[-8.2,-7,1.25],[-5.4,7.4,.95]] as const
  for(const [x,z,s] of birchSpots)tree(actors,x,z,'/assets/trees/birch.glb',s,ground)
  const oakSpots=[[6.8,5.8,1.05],[7.6,1.8,1],[5.9,-4.9,.92],[7.2,-7.8,1.1],[5.1,3.6,.98],[7.8,-1.5,1.02]] as const
  for(const [x,z,s] of oakSpots)tree(actors,x,z,'/assets/trees/oak.glb',s,ground)
  for(const [x,z,s] of [[-3.6,2.9,.76],[-5.2,.6,.72],[-6.4,4.5,.82],[5.4,-2.5,.7],[3.6,-7.9,.66],[-2.5,-5.8,.76],[9.2,5.4,.88],[10.4,4.35,.8],[8.6,3.95,.72],[9.8,8.1,.64]] as const){
    const y=ground(x,z)
    actors.push({...actor('Pine',x,z,y),asset:'/assets/foliage/bush_detailed.glb',scale:[s,s,s]})
  }
  for(const [x,z,s] of [[-4.5,6.2,.68],[-6,-3.6,.62],[4.4,-5.8,.58],[10.25,11.55,.92],[9.15,10.55,.78]] as const){
    const y=ground(x,z)
    actors.push({...actor('Pine',x,z,y),asset:'/assets/foliage/flowers.glb',scale:[s,s,s]})
  }
  for(const [x,z,s] of [[9.55,11.05,1.62],[11.05,10.75,1.38],[8.85,9.85,1.22],[10.15,9.45,1.32]] as const){
    const y=ground(x,z)
    actors.push({...actor('Pine',x,z,y),asset:'/assets/foliage/bush_detailed.glb',scale:[s,s,s]})
  }

  appendValleyCoastRim(actors,ground)
  for(const [x,z,s] of [[-1.8,8.9,.92],[8.2,7.6,.94],[2.8,-9.2,.88]] as const){
    const y=ground(x,z)
    actors.push({...actor('Boulder',x,z,y),asset:'/assets/rocks/quaternius_rock.glb',scale:[s,s,s]})
  }
  for(const [x,z,s] of [[-.6,bridgeZ,.62],[1.9,-1.4,.55],[5.2,-3.6,.58],[-3.5,6.5,.52]] as const){
    const y=ground(x,z)
    actors.push({...actor('Boulder',x,z,y),asset:'/assets/rocks/quaternius_rock.glb',scale:[s,s,s]})
  }

  actors.push(
    {...actor('Lamp',5.6,7.9,ground(5.6,7.9)+.02),intensity:5.2},
    {...actor('Lamp',-.5,bridgeZ,deckY+.18),intensity:4.6},
    {...actor('Lamp',-7,-4.8,ground(-7,-4.8)),intensity:5.4},
  )
  actors.push({...actor('Sphere',-6.5,-3.9,ground(-6.5,-3.9)+1.15),color:'#53dcaf',behaviors:['Bob'],blueprint:spinGraph()})

  const variables:GameVar[]=[{name:'Energy',type:'number',value:100},{name:'Motto',type:'string',value:'Strata Valley'}]
  const hud:HudWidget[]=[
    {id:'motto',kind:'text',name:'Motto',anchor:'top-left',x:14,y:58,w:280,h:40,text:'',bind:'Motto',color:'#fff0d0',size:15,min:0,max:1,amount:0},
    {id:'energy',kind:'bar',name:'Energy',anchor:'bottom-left',x:14,y:-104,w:176,h:12,text:'',bind:'Energy',color:'#67e2bd',size:13,min:0,max:100,amount:100},
  ]

  return {
    version:2,name:'Strata Valley',
    settings:{
      ...defaultSettings(),time:17.74,cycle:false,fog:.0162,bloom:.38,exposure:1.14,ssao:true,
      grade:true,vignette:true,vignetteStrength:.26,contrast:1.1,saturation:1.14,temperature:.46,shadows:2,
      ibl:'/assets/pbr/hdri/valley_sky_1k.hdr',envIntensity:.94,
    },
    actors:numbered(actors),variables,hud,terrain,
    bookmarks:[
      {position:[11.25,4.08,11.72],target:[-.05,1.55,bridgeZ]},
      {position:[9.85,3.48,10.35],target:[.35,1.42,bridgeZ]},
      {position:[-8.6,4.5,5.8],target:[-7.2,1.8,-4.6]},
      null,null,null,null,null,
    ],
  }
}