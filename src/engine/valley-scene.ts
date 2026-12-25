import * as THREE from 'three'
import { TerrainSurface, type Terrain } from './terrain'
import { actor, defaultSettings, type Actor, type Scene } from './runtime'
import type { Blueprint } from './blueprint/graph'
import type { GameVar } from './variables'
import type { HudWidget } from './hud'

const {clamp, smoothstep} = THREE.MathUtils

const woodMap='/assets/pbr/wood/color.jpg'
const woodTint='#e8e2d8'
const woodDark='#b8aea2'

type WoodProps={color:string,map:string,roughness:number}

function woodPlatform(actors:Actor[], x:number,z:number,y:number, size:[number,number,number], props:WoodProps, name:string, rotation:[number,number,number]=[0,0,0]){
  actors.push({
    ...actor('Platform',x,z,y),
    scale:[size[0]/4,size[1]/.4,size[2]/4],
    color:props.color,map:props.map,roughness:props.roughness,name,rotation,
  })
}

function woodPile(actors:Actor[], x:number,z:number, deckY:number, bed:number, props:WoodProps){
  const pileH=Math.max(deckY-bed,.28)
  woodPlatform(actors,x,z,bed,[.46,pileH,.46],props,'Pier pile')
}

function inland(x:number,z:number,ground:(x:number,z:number)=>number,minH=.08):[number,number]{
  let px=x,pz=z
  for(let step=0;step<18;step++){
    if(ground(px,pz)>=minH)return [px,pz]
    px*=.93;pz*=.93
  }
  return [px,pz]
}

function appendValleyForegroundRocks(actors:Actor[],ground:(x:number,z:number)=>number){
  const rocks=[
    [-5.35,7.85,.3,1.02,.88],[-4.65,8.35,.26,.95,1.04],[-5.95,7.45,.28,1.08,.92],
    [-4.15,7.55,.24,.9,.86],[-5.55,8.65,.22,.88,.94],[-4.85,6.95,.27,1.05,.9],
  ] as const
  rocks.forEach(([x,z,s,sx,sz],index)=>{
    const [rx,rz]=inland(x,z,ground,.16)
    const asset=index%3===0?'/assets/rocks/sculpted_rock.glb':index%3===1?'/assets/rocks/sculpted_rock_b.glb':'/assets/rocks/sculpted_rock_c.glb'
    actors.push({
      ...actor('Boulder',rx,rz,ground(rx,rz)-.03),asset,
      scale:[s*sx*1.35,s*1.15,s*sz*1.35],rotation:[0,Math.atan2(rx,rz)+.35,(rx-rz)%1*.05],name:'Framing rock',
    })
  })
}

function coastRadius(angle:number,ground:(x:number,z:number)=>number,target:number){
  let radius=5.4
  for(let step=0;step<28;step++){
    const x=Math.sin(angle)*radius,z=Math.cos(angle)*radius
    if(ground(x,z)<=target)return radius
    radius+=.16
  }
  return radius
}

function appendValleyCoastRim(actors:Actor[],ground:(x:number,z:number)=>number){
  for(let index=0;index<18;index++){
    const angle=index*(Math.PI*2/18)+Math.sin(index*1.9)*.28
    const radius=coastRadius(angle,ground,-1.28)+(index%3===0?.22:-.1)
    const x=Math.sin(angle)*radius,z=Math.cos(angle)*radius
    const y=ground(x,z)
    if(y<-1.55||y>-.72)continue
    const scale=.78+(index%5)*.1
    actors.push({
      ...actor('Boulder',x,z,Math.max(y,-1.08)+.04),
      asset:index%3===0?'/assets/rocks/sculpted_rock.glb':index%3===1?'/assets/rocks/sculpted_rock_b.glb':'/assets/rocks/sculpted_rock_c.glb',
      scale:[scale*1.28,scale*1.12,scale*1.22],
      rotation:[0,angle+(index%3)*.45,0],name:'Coast rock',
    })
  }
}

function appendValleyPier(actors:Actor[],ground:(x:number,z:number)=>number,bridgeZ:number,deckY:number){
  const light:WoodProps={color:woodTint,map:woodMap,roughness:.72}
  const dark:WoodProps={color:woodDark,map:woodMap,roughness:.84}
  const walkW=1.92,spanX=8.4,deckThick=.18
  const deckTop=deckY+deckThick
  const plankCount=15,plankW=spanX/plankCount
  for(let plank=0;plank<plankCount;plank++){
    const x=-spanX*.5+plankW*(plank+.5)
    const tonePalette=[
      light,
      {color:'#d8d0c6',map:woodMap,roughness:.74},
      {color:'#ccc4ba',map:woodMap,roughness:.76},
      {color:'#c4bcb2',map:woodMap,roughness:.78},
      {color:'#ded6cc',map:woodMap,roughness:.7},
    ] as const
    const tone=tonePalette[plank%tonePalette.length]!
    woodPlatform(actors,x,bridgeZ,deckY,[plankW*.97,deckThick,walkW*.98],tone,plank===0?'Pier deck':`Pier plank ${plank}`)
  }
  woodPlatform(actors,0,bridgeZ,deckY-.08,[spanX*.98,.08,walkW*.22],light,'Pier keel')
  const pileXs=[-3.15,-1.05,1.05,3.15]
  for(const x of pileXs){
    for(const zOff of [-walkW*.36,walkW*.36] as const){
      const surface=ground(x,bridgeZ+zOff)
      const bed=(surface<-90?-2.15:Math.min(surface,deckY-.36))-.12
      woodPile(actors,x,bridgeZ+zOff,deckY,bed,dark)
    }
  }
  for(const zRail of [bridgeZ-walkW*.47,bridgeZ+walkW*.47] as const){
    woodPlatform(actors,0,zRail,deckTop+.42,[spanX*.96,.11,.11],{color:'#cfc6bc',map:woodMap,roughness:.78},'Pier rail')
    for(const x of [-spanX*.38,0,spanX*.38] as const){
      woodPlatform(actors,x,zRail,deckTop,[.12,.4,.12],{color:'#b8aea2',map:woodMap,roughness:.82},'Pier rail post')
    }
  }
  const addStairs=(bankX:number,dir:number,bankY:number)=>{
    const drop=deckTop-bankY
    if(drop<.14)return
    const steps=Math.max(4,Math.min(8,Math.round(drop/.17)))
    const run=.3
    for(let step=0;step<steps;step++){
      const t=(step+1)/steps
      const y=deckTop-drop*t
      woodPlatform(actors,bankX+dir*(step+.5)*run,bridgeZ,y-.12,[run,.12,walkW*.92],light,'Pier step')
    }
    const outer=bankX+dir*(steps+.15)*run
    const bed=Math.min(ground(outer,bridgeZ),bankY)-.1
    woodPile(actors,outer,bridgeZ-walkW*.28,bankY+.12,bed,dark)
    woodPile(actors,outer,bridgeZ+walkW*.28,bankY+.12,bed,dark)
  }
  addStairs(-spanX*.5-.04,-1,Math.max(ground(-spanX*.5-.85,bridgeZ),-1.18))
  addStairs(spanX*.5+.04,1,Math.max(ground(spanX*.5+.85,bridgeZ),-1.18))
}

function appendSkiff(actors:Actor[], bridgeZ:number, deckY:number, props:WoodProps, dark:WoodProps){
  const bowX=3.35, moorZ=bridgeZ+1.65, waterY=-1.31
  woodPlatform(actors,bowX,moorZ,waterY+.1,[1.05,.12,1.55],dark,'Skiff hull')
  woodPlatform(actors,bowX-.34,moorZ,waterY+.16,[.14,.08,1.45],props,'Skiff rail port')
  woodPlatform(actors,bowX+.34,moorZ,waterY+.16,[.14,.08,1.45],props,'Skiff rail starboard')
  woodPlatform(actors,bowX,moorZ-.78,waterY+.22,[.08,.08,.62],props,'Skiff bow')
  woodPlatform(actors,bowX,moorZ+waterY*.04,waterY+.42,[.08,1.05,.08],dark,'Skiff mast')
  woodPlatform(actors,bowX,moorZ,deckY+.04,[.16,.08,.16],dark,'Mooring post')
}

function appendLakesideCabin(actors:Actor[],ground:(x:number,z:number)=>number){
  const light:WoodProps={color:woodTint,map:woodMap,roughness:.74}
  const dark:WoodProps={color:woodDark,map:woodMap,roughness:.82}
  const [cx,cz]=inland(-5.35,7.95,ground,.1)
  const floor=ground(cx,cz)
  woodPlatform(actors,cx,cz,floor,[1.35,.12,1.18],dark,'Cabin floor')
  const wallH=1.22
  for(const [wx,wz,label] of [[cx-.62,cz,'Cabin wall west'],[cx+.62,cz,'Cabin wall east'],[cx,cz-.58,'Cabin wall north'],[cx,cz+.58,'Cabin wall south']] as const){
    woodPlatform(actors,wx,wz,floor+wallH*.5,[.12,wallH,.92],light,label)
  }
  woodPlatform(actors,cx,cz,floor+wallH+.18,[1.5,.14,1.32],dark,'Cabin roof')
  woodPlatform(actors,cx+.62,cz,floor+wallH*.42,[.08,.62,.08],dark,'Cabin door frame')
  woodPlatform(actors,cx+.38,cz,floor+.72,[.14,.18,.05],{color:'#ffc878',map:woodMap,roughness:.42},'Cabin window glow')
  actors.push({
    ...actor('Lamp',cx+.38,cz,floor+.62),
    color:'#ffb86a',intensity:4.2,name:'Cabin hearth',
  })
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
  const coastWave=
    1.18*Math.sin(angle*1.28+.38)+.74*Math.cos(angle*2.68-.82)+.42*Math.sin(angle*4.42+.16)+
    .22*Math.cos(angle*6.85-.5)+.14*Math.sin(x*.62+z*.41)+.08*Math.cos(z*.95-x*.36)
  const bay=
    .95*Math.max(0,Math.sin(angle*1.18+.2))+.68*Math.max(0,Math.cos(angle*2.22-.7))+
    .36*Math.max(0,Math.sin(angle*3.6+z*.04))
  const camBay=1.28*Math.max(0,Math.cos(angle-.76))+.55*Math.max(0,Math.sin(angle+1.48))+.42*Math.max(0,Math.cos(angle+1.05))
  const headland=.88*Math.max(0,Math.cos(angle-2.42))+.62*Math.max(0,Math.sin(angle+2.08))+.4*Math.max(0,Math.cos(angle-1.18))
  const waterline=clamp(6.95+coastWave*1.18-bay*1.15-camBay*1.12+headland*1.2,5.35,8.55)
  const riverAxis=0.32*Math.sin(z*.34)+0.22*Math.sin(z*.11+1.05)+0.08*Math.cos(x*.4)
  const riverDist=Math.abs(x-riverAxis)
  const riverMask=1-smoothstep(riverDist,.32,2.35)
  const riverFloor=-0.18+smoothstep(riverDist,.45,3.1)*.42
  const westRidge=smoothstep(-x,-.4,5.4)*(2.85+1.05*Math.sin(z*.19+.55)+.35*Math.cos(x*.28))
  const eastCliff=smoothstep(x,2.1,6.2)*(1.35+.42*Math.cos(z*.27-.2))
  const northHill=smoothstep(-z,2.8,7.5)*(.55+.25*Math.sin(x*.5))
  const meadow=.62+.16*Math.sin(x*.58+z*.39)+.09*Math.cos(z*.71-x*.33)
  const micro=.05*Math.sin(x*1.9+z*1.55)*Math.sin(z*2.05-x*.8)
  let height=meadow+westRidge*.92+eastCliff*.58+northHill*.4+micro
  height=height*(1-riverMask*.62)+riverFloor*riverMask
  const sandMask=clamp(.22+.52*Math.max(0,Math.sin(angle*1.7+.4))+.26*Math.max(0,-Math.cos(angle-.5)),0,1)
  const rampStart=waterline-3.15-sandMask*.28
  const beach=-1.2+.014*Math.sin(angle*3.8)+.01*Math.cos(x*.6+z*.4)
  const waterEdge=-1.35
  const deep=-5.35+.04*Math.sin(angle*4.6)+.03*Math.cos(x*.45+z*.55)
  if(radius>rampStart){
    const inlandT=smoothstep(radius,rampStart,waterline-.55)
    height=height*(1-inlandT)+beach*inlandT
  }
  if(radius>waterline-.55){
    const wetT=smoothstep(radius,waterline-.55,waterline)
    height=beach+(waterEdge-beach)*wetT
  }
  if(radius>waterline){
    const seaT=smoothstep(radius,waterline,waterline+.72)
    height=waterEdge+(deep-waterEdge)*seaT
  }
  height=height*(1-smoothstep(radius,waterline+.55,waterline+1.45))+deep*smoothstep(radius,waterline+.55,waterline+1.45)
  return clamp(height,-6.2,10.4)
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

export type ValleyShotConfig={
  fov:number
  pawnX:number
  pawnZ:number
  pawnYaw:number
  camera:[number,number,number]
  target:[number,number,number]
  /** Extra Y added to pier deck height for the camera (wide shots use absolute coords). */
  cameraDeckY?:number
  targetDeckY?:number
  showWater?:boolean
  time?:number
  fog?:number
  exposure?:number
  shadows?:number
  bloom?:number
  grade?:boolean
  temperature?:number
  saturation?:number
  contrast?:number
  /** When set, `camera` and `target` are absolute world coordinates (wide establishing shots). */
  worldSpaceCamera?:boolean
}

/** Cinematic 35 mm three-quarter hero framing for the valley still. */
export const valleyHeroShot:ValleyShotConfig={
  fov:36,
  pawnX:-2.18,
  pawnZ:.18,
  pawnYaw:1.12,
  camera:[.08,3.68,4.78],
  target:[-1.28,3.18,-2.35],
  cameraDeckY:1.28,
  targetDeckY:.86,
  showWater:true,
  time:17.34,
  fog:.00032,
  exposure:.98,
  shadows:3,
  bloom:.08,
  grade:true,
  temperature:.26,
  saturation:1.06,
  contrast:1.08,
}

/** Establishing shot — hero island in the foreground third, lake islets, shore hills, and layered ranges. */
export const valleyWideShot:ValleyShotConfig={
  fov:48,
  pawnX:-1.12,
  pawnZ:.28,
  pawnYaw:.82,
  camera:[26.5,9.8,34.2],
  target:[1.6,3.85,-9.5],
  worldSpaceCamera:true,
  showWater:true,
  time:17.38,
  fog:.0011,
  exposure:.88,
  shadows:3,
  bloom:.1,
  grade:true,
  temperature:.18,
  saturation:1.05,
  contrast:1.07,
}

export function buildValleyScene():Scene {
  const {terrain,ground}=buildTerrain()
  const [sx,sz]=inland(2.4,4.1,ground,.22)
  const start=actor('PlayerStart',sx,sz,ground(sx,sz)+.04)
  start.pawn='third'
  start.color='#7ee0ff'
  start.rotation=[0,Math.PI*.92,0]
  start.name='Player Start'
  const actors:Actor[]=[start]

  const [shrineX,shrineZ]=inland(3.6,6.4,ground,.14)
  actors.push({
    ...actor('Column',shrineX,shrineZ,ground(shrineX,shrineZ)),asset:'/assets/ruins/pillar_obelisk.glb',
    scale:[.72,.72,.72],color:'#d8cbb8',blueprint:shrineGraph(),
  })
  const [obeliskX,obeliskZ]=inland(4.5,6.9,ground,.14)
  actors.push({...actor('Column',obeliskX,obeliskZ,ground(obeliskX,obeliskZ)),asset:'/assets/ruins/pillar_obelisk.glb',scale:[.58,.58,.58],color:'#b8a998'})

  const bridgeZ=-.15
  let pierPeak=-10
  for(let x=-4.1;x<=4.1;x+=.35)pierPeak=Math.max(pierPeak,ground(x,bridgeZ))
  const deckY=pierPeak+.16
  const pierWood:WoodProps={color:woodTint,map:woodMap,roughness:.72}
  const pierDark:WoodProps={color:woodDark,map:woodMap,roughness:.84}
  appendValleyPier(actors,ground,bridgeZ,deckY)
  appendSkiff(actors,bridgeZ,deckY,pierWood,pierDark)
  appendLakesideCabin(actors,ground)

  const pathSteps=[[4.6,6.4],[4.4,4.6],[4.4,2.2],[3.9,-.5],[2.6,-3.2],[1,-5.6],[-1.8,-7.2],[-3.6,-6.6]] as const
  pathSteps.forEach(([x,z],index)=>{
    const [px,pz]=inland(x,z,ground,.16)
    actors.push({
      ...actor('Boulder',px,pz,ground(px,pz)-.02),asset:index%2===0?'/assets/rocks/sculpted_rock_b.glb':'/assets/rocks/sculpted_rock_c.glb',
      scale:[.42,.16,.36],rotation:[0,index*.7,0],name:'Path stone',
    })
  })

  for(const [x,z] of [[4.2,6.2],[4.3,1.1],[-3.5,-2.8],[-6.2,-4.6],[-6.9,-.6],[-2.5,4.2],[5.4,-6.2]] as const){
    const [rx,rz]=inland(x,z,ground,.18)
    relic(actors,rx,rz,ground,x===-6.9?{behaviors:['Collectible','Spin']}:undefined)
  }
  relic(actors,1.4,bridgeZ,()=>deckY+.28)

  {
    const [px,pz]=inland(-1.2,-7.5,ground,.18)
    actors.push({...actor('Pad',px,pz,ground(px,pz)+.1)})
  }

  actors.push({...actor('Waypoint',1.4,bridgeZ,deckY+.14),id:'wp-a',name:'Waypoint A'})
  {
    const [wx,wz]=inland(-6.2,-3.8,ground,.18)
    actors.push({...actor('Waypoint',wx,wz,ground(wx,wz)),id:'wp-b',name:'Waypoint B'})
  }
  {
    const [ex,ez]=inland(-6.4,-5.1,ground,.18)
    actors.push({
      ...actor('Enemy',ex,ez,ground(ex,ez)),id:'guard',name:'Bridge Guard',color:'#ff6688',
      sight:10,speed:2.7,catchRadius:1.25,patrol:['wp-b','wp-a'],blueprint:caughtGraph(),
    })
  }

  const emitter=(x:number,z:number,color:string,rate:number,life:number,vel:[number,number,number],size:number)=>{
    const [ex,ez]=inland(x,z,ground,.18)
    const y=ground(ex,ez)+.25
    actors.push({...actor('Emitter',ex,ez,y),color,emitRate:rate,emitLife:life,emitVelocity:vel,emitSize:size})
  }
  emitter(-7.8,2.4,'#d6ff8e',24,2.9,[.12,1.35,.08],.09)
  emitter(-6.9,-2.5,'#9df0ff',18,2.5,[0,1.05,0],.11)
  emitter(6.1,5.6,'#ffd9a6',30,1.4,[-.18,2.1,.12],.08)
  emitter(.5,bridgeZ,'#ffe7b8',14,1.7,[.22,1.65,-.08],.07)
  emitter(-4.2,6.4,'#fff4c8',20,2.2,[.08,1.2,.05],.06)
  emitter(3.2,-6.8,'#e8d4b0',16,1.5,[.05,.9,.12],.05)

  {
    const [cx,cz]=inland(-7.2,-3.8,ground,.12)
    actors.push({...actor('Tower',cx,cz,ground(cx,cz)),asset:'/assets/ruins/crypt.glb',scale:[.4,.4,.4]})
  }
  {
    const [ox,oz]=inland(-6.4,-5.6,ground,.14)
    actors.push({...actor('Column',ox,oz,ground(ox,oz)),asset:'/assets/ruins/pillar_obelisk.glb',scale:[.78,.78,.78],color:'#b8a998'})
  }
  {
    const [gx,gz]=inland(-7.2,-1.8,ground,.14)
    actors.push({...actor('Column',gx,gz,ground(gx,gz)),asset:'/assets/ruins/gravestone.glb',scale:[.62,.62,.62]})
  }
  {
    const [gx,gz]=inland(-5.1,-1.2,ground,.14)
    actors.push({...actor('Column',gx,gz,ground(gx,gz)),asset:'/assets/ruins/gravestone.glb',scale:[.52,.52,.52],rotation:[0,.55,0]})
  }
  {
    const [gx,gz]=inland(-5.8,-3.1,ground,.14)
    actors.push({...actor('Column',gx,gz,ground(gx,gz)),asset:'/assets/ruins/gravestone.glb',scale:[.48,.48,.48],rotation:[0,1.1,0]})
  }

  const birchSpots=[[-8.8,1.2,1.3],[-7.6,3.6,1.05],[-6.5,6.2,.98],[-5.6,2.2,1.2],[-5.1,-6.2,1.1],[-3.9,-7.8,1],[-8.9,-3.2,1.15],[-3.2,4.8,.88],[-8.2,-7,1.25],[-5.4,7.4,.95]] as const
  for(const [x,z,s] of birchSpots){
    const [tx,tz]=inland(x,z,ground,.14)
    tree(actors,tx,tz,s>1.12?'/assets/trees/oak.glb':'/assets/trees/birch.glb',s*1.18,ground)
    actors[actors.length-1]!.scale=[s*1.08,s*1.22,s*1.08]
    actors[actors.length-1]!.rotation=[0,tx*.7+tz*.3,0]
    actors.push({...actor('Pine',tx+.35,tz-.22,ground(tx,tz)),asset:'/assets/foliage/bush_detailed.glb',scale:[.72,.72,.72]})
    actors.push({...actor('Pine',tx-.18,tz+.32,ground(tx,tz)),asset:'/assets/foliage/bush_detailed.glb',scale:[.48,.48,.48]})
    actors.push({...actor('Pine',tx+.5,tz+.08,ground(tx,tz)),asset:'/assets/foliage/flowers.glb',scale:[.42,.42,.42]})
  }
  const oakSpots=[[7.2,6.1,1.05],[7.8,2.1,1],[6.2,-5.2,.92],[6.8,-6.8,1.1],[6.4,3.9,.98],[7.6,-3.1,1.02]] as const
  for(const [x,z,s] of oakSpots){
    const [tx,tz]=inland(x,z,ground,.14)
    tree(actors,tx,tz,'/assets/trees/oak.glb',s*1.16,ground)
    actors[actors.length-1]!.scale=[s*1.12,s*1.2,s*1.12]
    actors[actors.length-1]!.rotation=[0,tx*.5-tz*.4,0]
    actors.push({...actor('Pine',tx-.28,tz+.3,ground(tx,tz)),asset:'/assets/foliage/bush_detailed.glb',scale:[.68,.68,.68]})
    actors.push({...actor('Pine',tx+.22,tz-.34,ground(tx,tz)),asset:'/assets/foliage/bush_detailed.glb',scale:[.52,.52,.52]})
  }
  {
    const [tx,tz]=inland(7.1,4.6,ground,.16)
    tree(actors,tx,tz,'/assets/trees/oak.glb',1.28,ground)
    actors[actors.length-1]!.scale=[1.18,1.48,1.18]
  }
  for(const [tx,tz] of [[-7.4,7.35],[-6.8,6.85],[-5.9,7.55],[7.6,6.95],[6.9,7.4],[-7.8,-5.9],[7.3,-7.2]] as const){
    const [bx,bz]=inland(tx,tz,ground,.06)
    tree(actors,bx,bz,'/assets/trees/birch.glb',.88,ground)
    actors[actors.length-1]!.scale=[.82,1.02,.82]
  }
  {
    const [wx,wz]=inland(6.85,-7.35,ground,.14)
    actors.push({
      ...actor('Tower',wx,wz,ground(wx,wz)),
      scale:[.42,.42,.42],color:'#9a9088',name:'Ruined watchtower',
    })
    actors.push({...actor('Lamp',wx,wz,ground(wx,wz)+3.35),color:'#ffd090',intensity:3.4,name:'Watchtower beacon'})
  }
  for(const [x,z,s] of [[-3.6,2.9,.76],[-5.2,.6,.72],[-6.4,4.5,.82],[5.4,-2.5,.7],[3.6,-7.9,.66],[-2.5,-5.8,.76],[7.4,3.8,.8],[-8.4,1.4,.7],[-6.2,6.0,.62],[7.0,5.8,.7],[6.0,-5.0,.66]] as const){
    const [bx,bz]=inland(x,z,ground,.08)
    actors.push({...actor('Pine',bx,bz,ground(bx,bz)),asset:'/assets/foliage/bush_detailed.glb',scale:[s,s,s]})
  }
  for(const [x,z,s] of [[-3.2,3.4,.62],[-2.6,2.8,.58],[3.1,2.6,.56]] as const){
    const [fx,fz]=inland(x,z,ground,.16)
    actors.push({...actor('Pine',fx,fz,ground(fx,fz)),asset:'/assets/foliage/flowers.glb',scale:[s,s,s]})
  }
  for(const [x,z,s] of [[6.6,6.8,1.12],[7.1,6.2,1.02],[6.1,7.1,.96],[5.8,5.2,.9]] as const){
    const [bx,bz]=inland(x,z,ground,.08)
    actors.push({...actor('Pine',bx,bz,ground(bx,bz)),asset:'/assets/foliage/bush_detailed.glb',scale:[s,s,s]})
  }

  appendValleyCoastRim(actors,ground)
  appendValleyForegroundRocks(actors,ground)
  for(const [x,z,s,yaw] of [[-6.8,5.4,1.15,.4],[6.4,-6.6,1.05,1.2],[-7.4,-2.2,.98,2.1],[5.8,7.1,1.08,-.6]] as const){
    const [cx,cz]=inland(x,z,ground,-1.05)
    actors.push({
      ...actor('Boulder',cx,cz,ground(cx,cz)-.18),asset:'/assets/cliffs/cliff_large.glb',
      scale:[s*1.15,s*.82,s*1.05],rotation:[0,yaw,0],name:'Shore cliff',
    })
  }
  for(const [x,z,s] of [[-1.6,7.6,.92],[6.6,6.4,.94],[2.4,-7.6,.88]] as const){
    const [rx,rz]=inland(x,z,ground,.16)
    actors.push({...actor('Boulder',rx,rz,ground(rx,rz)),asset:'/assets/rocks/sculpted_rock.glb',scale:[s*1.08,s*1.02,s*1.08]})
  }
  for(const [x,z,s] of [[-.6,bridgeZ,.62],[1.9,-1.4,.55],[5.2,-3.6,.58],[-3.5,6.5,.52]] as const){
    const [rx,rz]=inland(x,z,ground,.16)
    actors.push({...actor('Boulder',rx,rz,ground(rx,rz)),asset:'/assets/rocks/sculpted_rock_b.glb',scale:[s*1.08,s*1.02,s*1.08]})
  }

  {
    const [lx,lz]=inland(3.4,5.6,ground,.22)
    actors.push({...actor('Lamp',lx,lz,ground(lx,lz)+.02),intensity:5.2})
  }
  {
    const [lx,lz]=inland(-7,-4.8,ground,.22)
    actors.push(
      {...actor('Lamp',-.5,bridgeZ,deckY+.14),intensity:4.6},
      {...actor('Lamp',lx,lz,ground(lx,lz)),intensity:5.4},
    )
  }
  {
    const [sx,sz]=inland(-6.5,-3.9,ground,.18)
    actors.push({...actor('Sphere',sx,sz,ground(sx,sz)+1.15),color:'#53dcaf',behaviors:['Bob'],blueprint:spinGraph()})
  }

  const variables:GameVar[]=[{name:'Energy',type:'number',value:100},{name:'Motto',type:'string',value:'Strata Valley'}]
  const hud:HudWidget[]=[
    {id:'motto',kind:'text',name:'Motto',anchor:'top-left',x:14,y:58,w:280,h:40,text:'',bind:'Motto',color:'#fff0d0',size:15,min:0,max:1,amount:0},
    {id:'energy',kind:'bar',name:'Energy',anchor:'bottom-left',x:14,y:-104,w:176,h:12,text:'',bind:'Energy',color:'#67e2bd',size:13,min:0,max:100,amount:100},
  ]

  return {
    version:2,name:'Strata Valley',
    settings:{
      ...defaultSettings(),time:17.35,cycle:false,fog:.00108,bloom:.12,exposure:.94,ssao:true,
      grade:true,vignette:true,vignetteStrength:.15,contrast:1.07,saturation:1.07,temperature:.1,shadows:3,
      ibl:'/assets/pbr/hdri/valley_sky_1k.hdr',envIntensity:.56,
    },
    actors:numbered(actors),variables,hud,terrain,
    bookmarks:[
      {position:[.08,3.68,4.78],target:[-1.28,3.18,-2.35]},
      {position:[9.65,3.05,10.15],target:[.25,0,bridgeZ]},
      {position:[-8.6,4.5,5.8],target:[-7.2,1.8,-4.6]},
      null,null,null,null,null,
    ],
  }
}