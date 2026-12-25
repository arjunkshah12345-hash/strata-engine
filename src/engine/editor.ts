import { terrainBrush } from './brush'
import { defaultBody, validBody, type BodySettings } from './body'
import { validTerrain, type Terrain } from './terrain'
import { builtinActor, builtinPrefabs, PAWN_ASSET } from './builtin-assets'
import { animationNames, assetStorageWeight, getPreparedModel, importModel, isPackagedAsset, packagedAssetsForActors, prepareCatalogAssets, prepareModels, preparePackagedAssets, releaseModelsExcept } from './models'
import * as THREE from 'three'
import { createIcons, Save, Play, Square, Undo2, Redo2, Download, FolderOpen, Move, RotateCw, Scaling, Focus, Box, Boxes, Eye, EyeOff, Copy, Trash2, Plus, Search, ChevronDown, Settings2, Layers, Grid3X3, Mountain, Trees, Package, Lightbulb, Flag, Circle, Castle, PanelBottom, Maximize, MousePointer2, Coins, ArrowUpFromLine, Landmark, Magnet, Share2, Globe, Puzzle, Trophy, Timer, Link, Github, X, Code, FileCode, Sun, Flashlight, Lamp, Workflow, PersonStanding, Sparkles, Volume2, Image, Axis3d, Ghost, MapPin } from 'lucide'
import { World, actor, beacon, course, valley, empty, laboratory, arena, platformer, playground, stress, kinds, behaviors, behaviorHelp, model, defaultSettings, normalizeSettings, applyLook, isLight, lightSettings, playerAnchor, type Actor, type Kind, type Scene, type Behavior, type Prefab, type CameraBookmark, type Level, type Settings } from './runtime'
import { valleyHeroShot, valleyWideShot, type ValleyShotConfig } from './valley-scene'
import { posePawnIdle, PAWN_MARKETING_IDLE_TIME } from './pawn'
import { prepareValleyPbr } from './look'
import { childIndices, ensureActors, makeId, parentIndex, releaseRemoved, reparent, subtree, topmost, worldMatrix, writeLocal, linkObjects } from './hierarchy'

const [{OrbitControls},{TransformControls}]=await Promise.all([
  import('three/examples/jsm/controls/OrbitControls.js'),
  import('three/examples/jsm/controls/TransformControls.js'),
])
import { maxScriptLength, scriptError } from './scripting'
import { standaloneHtml } from './export-html'
import { hasBlueprint, validBlueprint } from './blueprint/graph'
import { blueprintOpen, closeBlueprint, openBlueprint } from './blueprint/canvas'
import { clearPrint, primeAudio } from './blueprint/effects'
import { readHud, mountHud } from './hud'
import { cloneLevel, levelCatalog, maxLevels, openLevelId, openLevelName, projectLevels } from './levels'
import { readVariables } from './variables'
import { mountEnemyPanel, mountProjectPanel, usedLevelIds } from './gameplay-ui'
import { mountEditorChrome, renderKindThumb, renderModelThumb, thumbForContent, type CommandAction } from './editor-chrome'

const icons = { Save, Play, Square, Undo2, Redo2, Download, FolderOpen, Move, RotateCw, Scaling, Focus, Box, Boxes, Eye, EyeOff, Copy, Trash2, Plus, Search, ChevronDown, Settings2, Layers, Grid3X3, Mountain, Trees, Package, Lightbulb, Flag, Circle, Castle, PanelBottom, Maximize, MousePointer2, Coins, ArrowUpFromLine, Landmark, Magnet, Share2, Globe, Puzzle, Trophy, Timer, Link, Github, X, Code, FileCode, Sun, Flashlight, Lamp, Workflow, PersonStanding, Sparkles, Volume2, Image, Axis3d, Ghost, MapPin }
const refresh = () => createIcons({icons})
const get = <ElementType extends HTMLElement = HTMLElement>(id:string) => document.getElementById(id) as ElementType
const icon = (name:string) => `<i data-lucide="${name}"></i>`
const button = (id:string, symbol:string, title:string, label='') => `<button id="${id}" title="${title}" aria-label="${title}">${icon(symbol)}${label}</button>`
const symbols = ['castle','trees','mountain','package','box','circle','lightbulb','flag','coins','arrow-up-from-line','landmark','sun','lamp','flashlight']
const extraSymbols:Partial<Record<Kind,string>> = {Model:'box',PlayerStart:'person-standing',Emitter:'sparkles',Enemy:'ghost',Waypoint:'map-pin'}
const symbolOf = (kind:Kind) => extraSymbols[kind]??symbols[kinds.indexOf(kind)]
const templates:Record<string,()=>Scene> = {empty,arena,platformer,playground,beacon,course,valley,laboratory,stress}
const repo = 'https://github.com/arjunkshah12345-hash/strata-engine'
document.body.innerHTML = `
<header><a class="brand" href="../" title="Strata home"><svg width="27" height="27" viewBox="0 0 30 30" fill="currentColor"><path d="M1 11 15 3 29 11 15 19ZM1 16l3-1.8 11 6.2 11-6.2 3 1.8-14 8ZM1 21l3-1.8 11 6.2 11-6.2 3 1.8-14 8Z"/></svg><span>STRATA</span></a><span class="divider"></span><span class="project">${icon('box')}<span id="project"></span><span id="dirty"></span></span>
<nav><select id="template" aria-label="New project"><option value="">New project…</option><optgroup label="Projects"><option value="empty">Empty</option><option value="arena">First Person Shooter arena</option><option value="platformer">Third Person platformer</option><option value="playground">Physics playground</option></optgroup><optgroup label="Samples"><option value="valley">Strata Valley (showcase)</option><option value="beacon">Beacon Island</option><option value="course">Sky Course</option><option value="laboratory">Physics Lab</option></optgroup><optgroup label="Performance"><option value="stress">Stress grid (2000)</option></optgroup></select>${button('open','folder-open','Open scene file')}${button('save','save','Save locally (Ctrl+S)')}${button('export','download','Export JSON')}${button('exportHtml','file-code','Export standalone HTML','HTML')}${button('share','share-2','Share link')}<span class="divider"></span>${button('undo','undo-2','Undo (Ctrl+Z)')}${button('redo','redo-2','Redo (Ctrl+Y)')}</nav>
<div class="spacer"></div><a class="repo" href="${repo}" target="_blank" rel="noopener" title="Source on GitHub">${icon('github')}</a>${button('play','play','Play or stop (P)','Play')}<input id="file" type="file" accept=".json" hidden></header>
<main><aside id="outliner"><h2>${icon('layers')}Outliner <small id="count"></small><span class="spacer"></span>${button('add','plus','Show assets')}</h2><label class="search">${icon('search')}<input id="search" placeholder="Search actors"></label><button class="root" id="world">${icon('chevron-down')}${icon('globe')}<span id="rootName"></span></button><div id="list"></div></aside>
<section id="view"><div id="canvas"></div><div id="marquee" hidden></div><div id="tools"><div class="cluster">${button('select','mouse-pointer-2','Select (Q)')}${button('translate','move','Move (W)')}${button('rotate','rotate-cw','Rotate (E)')}${button('scale','scaling','Scale (R)')}<span class="divider"></span>${button('snap','magnet','Snap to grid (G)')}${button('space','axis-3d','World or local gizmo (X)')}</div><div class="cluster">${button('focus','focus','Frame selection (F)')}${button('grid','grid-3-x-3','Toggle grid')}${button('expand','maximize','Toggle viewport (Tab)')}</div></div>
<div id="crosshair" aria-hidden="true"></div><div id="touch" hidden><div id="touchMove" aria-label="Move"><i></i></div><div id="touchLook" aria-label="Look"></div></div><div id="hud"><span>${icon('coins')}<b id="score">0 / 0</b></span><span>${icon('timer')}<b id="clock">0.0s</b></span></div><div id="banner" hidden></div><button id="start" hidden>${icon('play')}Click to play</button>
<div id="hint">W move · E rotate · R scale · X local · F frame · Del delete</div><div id="fps"></div></section>
<aside id="details"><h2>${icon('settings-2')}<span id="panelTitle">Inspector</span></h2><div id="fields"></div></aside>
<section id="assets"><h2>${icon('boxes')}Browser<span class="tabs"><button type="button" id="tabPrefabs" class="active">Prefabs</button><button type="button" id="tabContent">Content</button></span><span class="spacer"></span><span id="assetActions">${button('savePrefab','package','Save the selection as a prefab','Prefab')}${button('importGlb','box','Import a self-contained GLB, up to 8 MiB','GLB')}${button('importMap','image','Import a texture, up to 1.2 MiB','Image')}${button('importAudio','volume-2','Import audio, up to 1.5 MiB','Audio')}</span><small id="assetHint">Drag into the viewport or click to add</small></h2><div id="cards"></div><div id="content" hidden></div></section></main>
<footer>${button('drawer','panel-bottom','Toggle asset browser','Assets')}<span id="status" role="status">Ready</span><span class="spacer"></span><span id="stats"></span><select id="quality" aria-label="Render quality"><option value="2">Epic</option><option value="1">High</option><option value="0">Low</option></select><span>Strata Engine 0.3 · MIT</span></footer>
<input id="media" type="file" hidden>
<div id="sharePanel" hidden><div class="sheet"><h2>${icon('link')}Share this scene<span class="spacer"></span>${button('closeShare','x','Close')}</h2><p>The whole scene is packed into the link, so nothing is uploaded anywhere.</p><label>Editor link<span><input id="editLink" readonly>${button('copyEdit','copy','Copy editor link')}</span></label><label>Play-only link (embeddable)<span><input id="playLink" readonly>${button('copyPlay','copy','Copy play link')}</span></label></div></div>`

const world = new World(get('canvas'))
const hudLayer=mountHud(get('view'),{
  onPick(id){
    if(playing)return
    hudFocus=id
    if(selection.length||selected>=0){selection=[];selected=-1;anchor=-1}
    showSelection()
  },
  onBegin(){if(!playing)checkpoint()},
  onEnd(){if(!playing)markHud()},
})
function markHud(){
  stable=snapshot()
  get('dirty').textContent=JSON.stringify(doc)===saved?'':' •'
  get<HTMLButtonElement>('undo').disabled=!past.length
  get<HTMLButtonElement>('redo').disabled=!future.length
  syncHud()
}
function syncHud(){
  hudLayer.sync(playing?world.widgets:doc.hud,!playing)
  hudLayer.values(name=>playing?world.vars.get(name):doc.variables?.find(item=>item.name===name)?.value)
  const view=get('view')
  const overlay=playing&&!spectator&&(world.widgets?.length??0)>0
  const scoreboard=playing&&!spectator&&!!world.total
  view.classList.toggle('has-game-hud',overlay)
  view.classList.toggle('has-score-hud',scoreboard)
}
function syncGltfStatus(level:{actors:Actor[]}){
  const view=get('view')
  const urls=new Set(packagedAssetsForActors(level.actors))
  const third=level.actors.some(entry=>entry.visible&&entry.kind==='PlayerStart'&&entry.pawn==='third')
  if(world.pawnKind==='third'||third)urls.add(PAWN_ASSET)
  const list=[...urls]
  if(!list.length){
    delete view.dataset.gltfAssets
    delete view.dataset.gltfReady
    return
  }
  let ready=0
  for(const url of list) if(getPreparedModel(url)) ready++
  view.dataset.gltfAssets=String(list.length)
  view.dataset.gltfReady=`${ready}/${list.length}`
}
const {renderer,camera,scene,objects} = world
renderer.info.autoReset = false
const canvas = renderer.domElement
get('snap').insertAdjacentHTML('afterend',button('sculpt','mountain','Sculpt terrain (T)','Sculpt'))
get('play').insertAdjacentHTML('beforebegin',button('simulate','boxes','Simulate with orbit camera','Simulate')+'<div id="transport" class="cluster" hidden><button id="pause">Pause</button><button id="step">Step</button><button id="bake">Keep transforms</button></div>')
let spectator=false,paused=false,elapsed=0,accumulator=0,simGeneration=0
camera.position.set(14,10,22)
const orbit = new OrbitControls(camera,canvas)
orbit.target.set(0,3.5,0);orbit.enableDamping=true;orbit.dampingFactor=.12
orbit.update()
const orthoCam=new THREE.OrthographicCamera(-10,10,10,-10,.05,2400)
const gizmo = new TransformControls(camera,canvas)
gizmo.setSize(.77)
gizmo.setSpace('world')
scene.add(gizmo.getHelper())
const pivot=new THREE.Group()
pivot.name='selection-pivot'
let held:{object:THREE.Object3D,parent:THREE.Object3D}[]=[]
let driven:number[]=[]
function releasePivot(){
  for(const item of held)item.parent.attach(item.object)
  held=[]
  pivot.position.set(0,0,0)
  pivot.quaternion.identity()
  pivot.scale.set(1,1,1)
  pivot.removeFromParent()
}
function syncNavigation(){
  const picking=mode==='select'&&!playing&&!brush.active
  orbit.mouseButtons.LEFT=(picking?-1:THREE.MOUSE.ROTATE) as THREE.MOUSE
  orbit.mouseButtons.RIGHT=picking?THREE.MOUSE.ROTATE:THREE.MOUSE.PAN
}
const grid = new THREE.GridHelper(40,80,0x86cfff,0xe8f4ff)
grid.position.y=.03
grid.material.transparent=true;grid.material.opacity=.28;grid.visible=false
scene.add(grid)

const storageKey='strata.scene.v2'
const maxSceneBytes=24*1024*1024
const sceneLimit='Scene exceeds 24 MiB'
const hex=/^#[\da-f]{6}$/i
const spawnable=kinds.filter(kind=>kind!=='Model'&&kind!=='PlayerStart')
const ranged=(value:unknown,min:number,max:number)=>typeof value==='number'&&Number.isFinite(value)&&value>=min&&value<=max
function validExtras(entry:Actor){
  const unit=(value:unknown)=>value===undefined||typeof value==='number'&&value>=0&&value<=1
  if(!unit(entry.metalness)||!unit(entry.roughness))return false
  if(entry.emissive!==undefined&&(typeof entry.emissive!=='string'||!hex.test(entry.emissive)))return false
  if(entry.emissiveIntensity!==undefined&&!(typeof entry.emissiveIntensity==='number'&&entry.emissiveIntensity>=0&&entry.emissiveIntensity<=20))return false
  if(entry.intensity!==undefined&&!(typeof entry.intensity==='number'&&entry.intensity>=0&&entry.intensity<=50))return false
  if(entry.shadows!==undefined&&typeof entry.shadows!=='boolean')return false
  if(entry.angle!==undefined&&!(typeof entry.angle==='number'&&entry.angle>=5&&entry.angle<=70))return false
  if(entry.map!==undefined&&(typeof entry.map!=='string'||entry.map.length>1_700_000||!/^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(entry.map)))return false
  if(entry.loop!==undefined&&typeof entry.loop!=='boolean')return false
  if(entry.pawn!==undefined&&entry.pawn!=='first'&&entry.pawn!=='third')return false
  if(entry.emitRate!==undefined&&!ranged(entry.emitRate,0,80))return false
  if(entry.emitLife!==undefined&&!ranged(entry.emitLife,.05,8))return false
  if(entry.emitSize!==undefined&&!ranged(entry.emitSize,.02,1.5))return false
  if(entry.emitVelocity!==undefined&&!(Array.isArray(entry.emitVelocity)&&entry.emitVelocity.length===3&&entry.emitVelocity.every(value=>ranged(value,-40,40))))return false
  if(entry.audioPlayOnStart!==undefined&&typeof entry.audioPlayOnStart!=='boolean')return false
  if(entry.audioLoop!==undefined&&typeof entry.audioLoop!=='boolean')return false
  if(entry.audio!==undefined&&(typeof entry.audio!=='string'||entry.audio.length>2_100_000||!/^data:audio\/[-+.\w]+;base64,/i.test(entry.audio)))return false
  if(entry.asset!==undefined){
    if(typeof entry.asset!=='string'||!entry.asset)return false
    if(entry.kind==='Model'&&!isPackagedAsset(entry.asset)&&entry.asset.length>1_700_000)return false
    if(entry.kind!=='Model'&&!isPackagedAsset(entry.asset))return false
  }
  if(entry.animation!==undefined&&entry.kind!=='Model'&&!isPackagedAsset(entry.asset??''))return false
  if(entry.kind!=='Model'&&entry.loop!==undefined)return false
  if(entry.kind!=='PlayerStart'&&entry.pawn!==undefined)return false
  if(entry.kind!=='Emitter'&&(entry.emitRate!==undefined||entry.emitLife!==undefined||entry.emitSize!==undefined||entry.emitVelocity!==undefined))return false
  const idOk=(value:unknown)=>value===undefined||typeof value==='string'&&/^[\w-]{1,40}$/.test(value)
  if(!idOk(entry.id)||!idOk(entry.parent))return false
  if(entry.kind!=='Enemy'&&(entry.sight!==undefined||entry.speed!==undefined||entry.catchRadius!==undefined||entry.patrol!==undefined))return false
  if(entry.sight!==undefined&&!ranged(entry.sight,.5,80))return false
  if(entry.speed!==undefined&&!ranged(entry.speed,0,20))return false
  if(entry.catchRadius!==undefined&&!ranged(entry.catchRadius,.2,20))return false
  if(entry.patrol!==undefined&&!(Array.isArray(entry.patrol)&&entry.patrol.length<=24&&entry.patrol.every(id=>typeof id==='string'&&/^[\w-]{1,40}$/.test(id))))return false
  return true
}
const validActor=(entry:Actor)=>entry&&kinds.includes(entry.kind)&&typeof entry.name==='string'&&entry.name.length<=100&&typeof entry.visible==='boolean'&&typeof entry.color==='string'&&hex.test(entry.color)&&[entry.position,entry.rotation,entry.scale].every(values=>Array.isArray(values)&&values.length===3&&values.every(value=>Number.isFinite(value)&&Math.abs(value)<=10000))&&(entry.behaviors===undefined||Array.isArray(entry.behaviors)&&entry.behaviors.every(tag=>behaviors.includes(tag)))&&(entry.script===undefined||typeof entry.script==='string'&&entry.script.length<=maxScriptLength)&&validExtras(entry)
async function decode(raw:string):Promise<Scene>{
  if(raw.length>maxSceneBytes)throw Error(sceneLimit)
  const data=JSON.parse(raw)
  const source:Scene=Array.isArray(data)?{version:2,name:'Imported scene',settings:defaultSettings(),actors:data}:data
  const merged={...defaultSettings(),...source.settings}
  if(!source||!Array.isArray(source.actors)||source.actors.length>500||!source.actors.every(validActor)||typeof source.name!=='string'||!Object.values(merged).every(value=>typeof value==='boolean'||Number.isFinite(value)))throw Error('Invalid scene')
  const settings=normalizeSettings(merged)
  if(source.terrain!==undefined&&!validTerrain(source.terrain))throw Error('Invalid terrain')
  if(source.actors.some(entry=>entry.body!==undefined&&!validBody(entry.body)))throw Error('Invalid physics settings')
  if(source.actors.some(entry=>!validBlueprint(entry.blueprint,spawnable)))throw Error('Invalid blueprint')
  const actors=source.actors.map(entry=>({...entry,behaviors:entry.behaviors??[]}))
  ensureActors(actors)
  let prefabs:Prefab[]|undefined
  if(source.prefabs!==undefined){
    if(!Array.isArray(source.prefabs)||source.prefabs.length>80)throw Error('Invalid prefabs')
    const ids=new Set<string>()
    prefabs=[]
    for(const prefab of source.prefabs){
      if(!prefab||typeof prefab.name!=='string'||prefab.name.length>60||!Array.isArray(prefab.actors)||prefab.actors.length<1||prefab.actors.length>200||!prefab.actors.every(validActor))throw Error('Invalid prefabs')
      const nested=prefab.actors.map(entry=>({...entry,behaviors:entry.behaviors??[]}))
      ensureActors(nested)
      let id=typeof prefab.id==='string'&&/^[\w-]{1,40}$/.test(prefab.id)&&!ids.has(prefab.id)?prefab.id:makeId(ids)
      ids.add(id)
      prefabs.push({id,name:prefab.name.slice(0,60),actors:nested})
    }
  }
  let bookmarks:(CameraBookmark|null)[]|undefined
  if(source.bookmarks!==undefined){
    if(!Array.isArray(source.bookmarks)||source.bookmarks.length>9)throw Error('Invalid camera bookmarks')
    bookmarks=source.bookmarks.map(item=>{
      if(item==null)return null
      const mark=item as CameraBookmark
      const point=(value:unknown)=>Array.isArray(value)&&value.length===3&&value.every(coord=>typeof coord==='number'&&Number.isFinite(coord)&&Math.abs(coord)<=10000)
      if(!point(mark.position)||!point(mark.target))throw Error('Invalid camera bookmarks')
      return {position:mark.position.slice(0,3),target:mark.target.slice(0,3)}
    })
  }
  let variables:Scene['variables'], hud:Scene['hud']
  try{variables=readVariables(source.variables);hud=readHud(source.hud)}catch(error){throw error instanceof Error?error:Error('Invalid scene')}
  let levelId=source.levelId
  if(levelId!==undefined&&(typeof levelId!=='string'||!/^[\w-]{1,40}$/.test(levelId)))throw Error('Invalid levels')
  let levelName=source.levelName
  if(levelName!==undefined&&(typeof levelName!=='string'||!levelName.trim()||levelName.length>60))throw Error('Invalid levels')
  levelName=levelName?.trim()
  let levels:Level[]|undefined
  if(source.levels!==undefined){
    if(!Array.isArray(source.levels)||source.levels.length>maxLevels)throw Error('Invalid levels')
    const ids=new Set<string>(levelId?[levelId]:[])
    levels=[]
    for(const raw of source.levels){
      if(!raw||typeof raw!=='object')throw Error('Invalid levels')
      const level=raw as Level
      if(typeof level.id!=='string'||!/^[\w-]{1,40}$/.test(level.id)||ids.has(level.id))throw Error('Invalid levels')
      if(typeof level.name!=='string'||!level.name.trim()||level.name.length>60)throw Error('Invalid levels')
      if(!level.settings||typeof level.settings!=='object'||!Array.isArray(level.actors)||level.actors.length>500||!level.actors.every(validActor))throw Error('Invalid levels')
      if(level.terrain!==undefined&&!validTerrain(level.terrain))throw Error('Invalid levels')
      if(level.actors.some(entry=>entry.body!==undefined&&!validBody(entry.body)))throw Error('Invalid levels')
      if(level.actors.some(entry=>!validBlueprint(entry.blueprint,spawnable)))throw Error('Invalid levels')
      const nested=level.actors.map(entry=>({...entry,behaviors:entry.behaviors??[]}))
      ensureActors(nested)
      let levelVars:Scene['variables'], levelHud:Scene['hud']
      try{levelVars=readVariables(level.variables);levelHud=readHud(level.hud)}catch{throw Error('Invalid levels')}
      ids.add(level.id)
      levels.push({id:level.id,name:level.name.trim().slice(0,60),settings:normalizeSettings({...defaultSettings(),...level.settings}),actors:nested,terrain:level.terrain,variables:levelVars,hud:levelHud})
    }
    if(!levels.length)levels=undefined
  }
  await prepareModels([...actors,...prefabs?.flatMap(prefab=>prefab.actors)??[],...levels?.flatMap(level=>level.actors)??[]])
  return {version:2,name:source.name.slice(0,60)||'Untitled',terrain:source.terrain,settings,actors,prefabs,bookmarks,variables,hud,levelId,levelName,levels}
}
async function pack(text:string){
  const bytes=new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer())
  if(bytes.length>750000)throw Error('Too large for a link. Export JSON instead')
  let binary='';bytes.forEach(byte=>binary+=String.fromCharCode(byte))
  return btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')
}
async function unpack(code:string){
  const bytes=Uint8Array.from(atob(code.replace(/-/g,'+').replace(/_/g,'/')),char=>char.charCodeAt(0))
  const reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader()
  const decoder=new TextDecoder()
  let size=0,text=''
  while(true){
    const {done,value}=await reader.read()
    if(done)return text+decoder.decode()
    if((size+=value.length)>maxSceneBytes){await reader.cancel();throw Error(sceneLimit)}
    text+=decoder.decode(value,{stream:true})
  }
}

const params=new URLSearchParams(location.hash.slice(1)||location.search.slice(1))
window.addEventListener('hashchange',()=>location.reload())
const embed=params.has('play')
let doc:Scene=beacon(), selected=-1, selection:number[]=[], anchor=-1, playing=false, playPerfAt=0, saved='', mode:'select'|'translate'|'rotate'|'scale'='translate', snapping=false, gizmoSpace:'world'|'local'='world', displayTime=doc.settings.time, hudFocus=''
let frameOnRebuild=params.has('template')&&!params.get('scene')
if(params.get('template')&&templates[params.get('template')!])doc=templates[params.get('template')!]()
displayTime=doc.settings.time
saved=JSON.stringify(doc)
function snapshot(){
  const assets:string[]=[]
  const json=JSON.stringify({doc,selected,selection},(key,value)=>(key==='asset'||key==='map'||key==='audio')&&typeof value==='string'?assets.push(value)-1:value)
  return {json,assets}
}
type Snapshot=ReturnType<typeof snapshot>
const past:Snapshot[]=[], future:Snapshot[]=[]
let preparing=false
function pruneModels(){
  const keep=new Set<string>()
  for(const entry of doc.actors)if(entry.asset)keep.add(entry.asset)
  for(const level of doc.levels??[])for(const entry of level.actors)if(entry.asset)keep.add(entry.asset)
  for(const prefab of doc.prefabs??[])for(const entry of prefab.actors)if(entry.asset)keep.add(entry.asset)
  for(const state of [...past,...future])for(const asset of state.assets)keep.add(asset)
  for(const prefab of builtinPrefabs)keep.add(prefab.asset)
  keep.add('/assets/character/pawn.glb')
  releaseModelsExcept(keep)
}
let stable=snapshot()
function checkpoint(before=stable){
  past.push(before)
  if(past.length>100)past.shift()
  future.length=0
}
function restore(source:Snapshot[],target:Snapshot[]){
  if(!source.length||playing)return
  target.push(snapshot())
  const {json,assets}=source.pop()!
  const state=JSON.parse(json,(key,value)=>(key==='asset'||key==='map'||key==='audio')&&typeof value==='number'?assets[value]:value)
  doc=state.doc
  selected=typeof state.selected==='number'?state.selected:-1
  selection=Array.isArray(state.selection)?state.selection.filter((index:number)=>Number.isInteger(index)&&!!doc.actors[index]):selected>=0?[selected]:[]
  if(selected>=0&&!selection.includes(selected))selection=[selected,...selection]
  if(!doc.actors[selected])selected=selection.at(-1)??-1
  anchor=selected
  displayTime=doc.settings.time
  rebuild()
}
const search=get<HTMLInputElement>('search')
const collapsed=new Set<string>()
const actorDrag='application/x-strata-actors'
let skipRowClick=false
function outlinerRows(){
  const query=search.value.trim().toLowerCase()
  const rows:{index:number,depth:number}[]=[]
  const keep=(index:number):boolean=>{
    const entry=doc.actors[index]
    if(!entry)return false
    if(!query||entry.name.toLowerCase().includes(query))return true
    return childIndices(doc.actors,index).some(keep)
  }
  const visit=(index:number,depth:number)=>{
    if(!keep(index))return
    rows.push({index,depth})
    if(!query&&doc.actors[index].id&&collapsed.has(doc.actors[index].id!))return
    for(const child of childIndices(doc.actors,index))visit(child,depth+1)
  }
  doc.actors.forEach((_,index)=>{if(parentIndex(doc.actors,index)<0)visit(index,0)})
  return rows
}
function readActorDrag(event:DragEvent){
  const plain=event.dataTransfer?.getData('text/plain')??''
  const raw=event.dataTransfer?.getData(actorDrag)||(plain.startsWith('actors:')?plain.slice(7):'')
  if(!raw)return []
  try{
    const parsed=raw.trim().startsWith('[')?JSON.parse(raw):raw.split(',').map(Number)
    return Array.isArray(parsed)?parsed.filter((index):index is number=>Number.isInteger(index)&&!!doc.actors[index]):[]
  }catch{return []}
}
function drawList(){
  get('count').textContent=String(doc.actors.length)
  get('rootName').textContent=doc.name;get('project').textContent=doc.name
  get('world').classList.toggle('chosen',selection.length===0)
  const list=get('list');list.replaceChildren()
  for(const {index,depth} of outlinerRows()){
    const entry=doc.actors[index]
    const children=childIndices(doc.actors,index)
    const row=document.createElement('div')
    row.className=`row ${selection.includes(index)?'chosen':''} ${index===selected?'primary':''} ${entry.visible?'':'hidden'} ${entry.id&&collapsed.has(entry.id)?'shut':''}`
    row.style.paddingLeft=`${depth*14}px`
    row.draggable=true
    const twist=document.createElement('button')
    twist.type='button'
    twist.className='twist'
    twist.tabIndex=-1
    if(children.length){
      twist.innerHTML=icon('chevron-down')
      twist.title=collapsed.has(entry.id!)?'Expand':'Collapse'
      twist.onclick=event=>{
        event.stopPropagation()
        if(!entry.id)return
        if(collapsed.has(entry.id))collapsed.delete(entry.id)
        else collapsed.add(entry.id)
        drawList()
      }
    }else twist.disabled=true
    const name=document.createElement('button')
    name.type='button'
    name.className='name'
    name.innerHTML=`${icon(symbolOf(entry.kind))}<span></span>${hasBlueprint(entry.blueprint)?`<em title="Blueprint">${icon('workflow')}</em>`:''}${entry.script?.trim()?`<em title="Script">${icon('code')}</em>`:''}${entry.behaviors?.length?`<em title="${entry.behaviors.join(', ')}">${icon('puzzle')}</em>`:''}`
    name.querySelector('span')!.textContent=entry.name
    let pickedAt=0
    const pickRow=(event:MouseEvent)=>{
      if(skipRowClick||performance.now()-pickedAt<400)return
      pickedAt=performance.now()
      if(event.shiftKey&&(event.ctrlKey||event.metaKey))choose(index,'add-range')
      else if(event.shiftKey)choose(index,'range')
      else if(event.ctrlKey||event.metaKey)choose(index,'toggle')
      else choose(index)
    }
    name.onclick=pickRow
    name.oncontextmenu=event=>{
      if(!(event.ctrlKey||event.metaKey))return
      event.preventDefault()
      pickRow(event)
    }
    const eye=document.createElement('button')
    eye.type='button'
    eye.title='Toggle visibility'
    eye.innerHTML=icon(entry.visible?'eye':'eye-off')
    eye.onclick=event=>{event.stopPropagation();checkpoint();entry.visible=!entry.visible;rebuild()}
    row.append(twist,name,eye)
    row.ondragstart=event=>{
      const indices=selection.includes(index)?selection.slice():[index]
      event.dataTransfer?.setData(actorDrag,JSON.stringify(indices))
      event.dataTransfer?.setData('text/plain',`actors:${indices.join(',')}`)
      if(event.dataTransfer)event.dataTransfer.effectAllowed='move'
    }
    row.ondragover=event=>{event.preventDefault();row.classList.add('drop');if(event.dataTransfer)event.dataTransfer.dropEffect='move'}
    row.ondragleave=()=>row.classList.remove('drop')
    row.ondrop=event=>{
      event.preventDefault();event.stopPropagation();row.classList.remove('drop')
      const indices=readActorDrag(event)
      if(!indices.length)return
      skipRowClick=true
      window.setTimeout(()=>{skipRowClick=false},0)
      const count=reparent(doc.actors,indices,index)
      if(!count){get('status').textContent='Cannot parent an actor under itself';return}
      checkpoint()
      rebuild()
      get('status').textContent=count===1?`Parented ${doc.actors[indices[0]]?.name??'actor'}`:`Parented ${count} actors`
    }
    list.append(row)
  }
  refresh()
}
search.oninput=drawList
function shownMaterial(entry:Actor){
  const group=world.live[selected]?.object
  let material:THREE.MeshStandardMaterial|undefined
  const tint=new THREE.Color(entry.color).getHex()
  group?.traverse(object=>{
    if(material||!(object instanceof THREE.Mesh))return
    const source=[object.material].flat()[0]
    if(source instanceof THREE.MeshStandardMaterial&&(entry.kind==='Model'||source.userData.owned||source.color.getHex()===tint))material=source
  })
  return {
    metalness:entry.metalness??material?.metalness??0,
    roughness:entry.roughness??material?.roughness??1,
    emissive:entry.emissive??(material?'#'+material.emissive.getHexString():'#000000'),
    emissiveIntensity:entry.emissiveIntensity??material?.emissiveIntensity??0,
  }
}
const transforms=['position','rotation','scale'] as const
const range=(id:string,label:string,min:number,max:number,step:number)=>`<label class="slider"><span>${label}<output id="${id}Out"></output></span><input type="range" id="${id}" min="${min}" max="${max}" step="${step}"></label>`
function worldPanel(){
  get('panelTitle').textContent='World Settings'
  const fields=get('fields'), settings=doc.settings
  const started=doc.actors.some(entry=>entry.visible&&(entry.kind==='PlayerStart'||entry.kind==='Spawn'))
  const goals=(tag:Behavior)=>doc.actors.filter(entry=>entry.behaviors?.includes(tag)).length
  const check=(id:string,label:string)=>`<label class="prop">${label} <input type="checkbox" id="${id}"></label>`
  fields.innerHTML=`<div class="title">${icon('globe')}<input id="sceneName" maxlength="60" aria-label="Scene name"></div><h3>${icon('chevron-down')}Sky &amp; Light</h3>${range('time','Time of day',0,24,.05)}${check('cycle','Day/night cycle')}${range('exposure','Exposure',.2,2.5,.05)}<label class="prop">Shadow quality <select id="shadowQuality" aria-label="Shadow quality"><option value="0">Off</option><option value="1">Low</option><option value="2">Medium</option><option value="3">High</option></select></label><h3>${icon('chevron-down')}Post</h3>${range('fog','Fog density',0,.05,.001)}${range('bloom','Bloom',0,2.5,.05)}${check('ssao','Ambient occlusion')}${check('dof','Depth of field')}${range('dofFocus','Focus distance',.5,60,.1)}${range('dofAperture','Aperture',0,.02,.0005)}${check('vignette','Vignette')}${range('vignetteStrength','Vignette strength',0,1,.01)}${check('grade','Color grading')}${range('contrast','Contrast',.4,2,.01)}${range('saturation','Saturation',0,2,.01)}${range('temperature','Temperature',-1,1,.01)}<p class="note">Reflections come from the sky. Render quality Low turns off shadows, ambient occlusion, depth of field, and bloom.</p><h3>${icon('chevron-down')}Game Rules</h3><p class="note">Collectibles are picked up by touch. Targets are cleared with a click in first person. Clear every one of them to finish. Hazards and falls return you to the Player Start, or to Spawn if the scene has no Player Start. Set a Player Start to Third person to show the pawn.</p><p class="note">${goals('Collectible')} collectibles · ${goals('Target')} targets · ${started?'player start set':'<b>no Player Start</b>: add one from the asset browser'}</p>`
  const name=get<HTMLInputElement>('sceneName');name.value=doc.name
  name.onchange=()=>{checkpoint();doc.name=name.value.trim()||'Untitled';rebuild()}
  const format=(id:string,value:number)=>id==='time'?`${String(Math.floor(value)%24).padStart(2,'0')}:${String(Math.floor(value%1*60)).padStart(2,'0')}`:id==='fog'?value.toFixed(3):id==='dofAperture'?value.toFixed(4):value.toFixed(2)
  for(const id of ['time','exposure','fog','bloom','dofFocus','dofAperture','vignetteStrength','contrast','saturation','temperature'] as const){
    const input=get<HTMLInputElement>(id), out=get(id+'Out')
    input.value=String(settings[id]);out.textContent=format(id,settings[id])
    input.oninput=()=>{settings[id]=input.valueAsNumber;if(id==='time')displayTime=settings.time;out.textContent=format(id,settings[id]);world.apply({...settings,time:displayTime})}
    input.onchange=()=>{checkpoint();rebuild()}
  }
  for(const id of ['cycle','ssao','dof','vignette','grade'] as const){
    const input=get<HTMLInputElement>(id);input.checked=settings[id]
    input.onchange=()=>{checkpoint();settings[id]=input.checked;if(id==='cycle')displayTime=settings.time;rebuild()}
  }
  const shadows=get<HTMLSelectElement>('shadowQuality');shadows.value=String(settings.shadows)
  shadows.onchange=()=>{checkpoint();settings.shadows=+shadows.value;rebuild()}
  mountProjectPanel(fields,{
    scene:()=>doc,
    hudFocus:()=>hudFocus,
    transact(change){checkpoint();change();rebuild()},
    status:text=>{get('status').textContent=text},
    refresh,
    addLevel,
    openLevel,
    deleteLevel,
    selectWidget(id){hudFocus=id},
    icon,
  })
}
function blueprintLabel(entry:Actor){
  const count=entry.blueprint?.nodes.length??0
  return count?`${count} node${count===1?'':'s'} in this graph. It runs in Play and in a standalone HTML export, alongside the script.`:'Visual script for this actor. It runs in Play and in a standalone HTML export, alongside the script below.'
}
function mountBlueprint(entry:Actor,fields:HTMLElement){
  const block=document.createElement('div')
  const heading=document.createElement('h3')
  heading.innerHTML=`${icon('workflow')}Blueprint`
  const open=document.createElement('button')
  open.id='blueprintEdit'
  open.type='button'
  open.textContent='Open Blueprint'
  const note=document.createElement('p')
  note.id='blueprintNote'
  note.className='note'
  note.textContent=blueprintLabel(entry)
  open.onclick=()=>{
    if(playing)return
    const graph=entry.blueprint??{nodes:[],wires:[]}
    openBlueprint({
      title:entry.name,
      graph,
      spawnKinds:spawnable,
      names:(doc.variables??[]).map(item=>item.name),
      levels:levelCatalog(doc).map(item=>item.name),
      origin:[entry.position[0],entry.position[1],entry.position[2]],
      onCommit(){
        if(graph.nodes.length)entry.blueprint=graph
        else delete entry.blueprint
        if(snapshot().json===stable.json)return
        checkpoint()
        stable=snapshot()
        get('dirty').textContent=JSON.stringify(doc)===saved?'':' •'
        get<HTMLButtonElement>('undo').disabled=!past.length
        get<HTMLButtonElement>('redo').disabled=!future.length
        drawList()
        note.textContent=blueprintLabel(entry)
      },
    })
  }
  block.append(heading,open,note)
  fields.append(block)
}
function mountAudio(entry:Actor,fields:HTMLElement){
  const block=document.createElement('div')
  block.innerHTML=`<h3>${icon('volume-2')}Audio</h3><label class="prop">File <span><button type="button" id="pickAudio">Upload</button><button type="button" id="clearAudio">Clear</button></span></label><p class="note" id="audioNote"></p><label class="prop">Play on start <input type="checkbox" id="audioStart"></label><label class="prop">Loop <input type="checkbox" id="audioLoop"></label><p class="note">The file is stored in the scene and played from this actor. Play on start runs when Play begins. A blueprint Play Sound node plays it too, or a tone when there is no file.</p><input id="audioFile" type="file" accept="audio/*,.mp3,.wav,.ogg,.webm,.m4a" hidden>`
  fields.append(block)
  const note=block.querySelector('#audioNote') as HTMLElement
  note.textContent=entry.audio?'Audio stored in the scene':'MP3, WAV, OGG, or WebM, up to 1.5 MiB'
  const start=block.querySelector('#audioStart') as HTMLInputElement
  const loop=block.querySelector('#audioLoop') as HTMLInputElement
  start.checked=entry.audioPlayOnStart!==false
  loop.checked=entry.audioLoop===true
  start.onchange=()=>{checkpoint();entry.audioPlayOnStart=start.checked;rebuild()}
  loop.onchange=()=>{checkpoint();entry.audioLoop=loop.checked;rebuild()}
  ;(block.querySelector('#pickAudio') as HTMLButtonElement).onclick=()=>(block.querySelector('#audioFile') as HTMLInputElement).click()
  ;(block.querySelector('#clearAudio') as HTMLButtonElement).onclick=()=>{if(!entry.audio)return;checkpoint();delete entry.audio;rebuild()}
  ;(block.querySelector('#audioFile') as HTMLInputElement).onchange=()=>{
    const input=block.querySelector('#audioFile') as HTMLInputElement
    const file=input.files?.[0]
    input.value=''
    if(!file)return
    if(file.size>1_500_000){get('status').textContent='Audio exceeds 1.5 MiB';return}
    const reader=new FileReader()
    reader.onload=()=>{
      const url=String(reader.result??'')
      if(!/^data:audio\/[-+.\w]+;base64,/i.test(url)||url.length>2_100_000){get('status').textContent='Use an MP3, WAV, OGG, or WebM file';return}
      checkpoint();entry.audio=url;rebuild();get('status').textContent='Audio stored on this actor'
    }
    reader.readAsDataURL(file)
  }
}
function choose(index:number,gesture:'replace'|'toggle'|'range'|'add-range'='replace'){
  if(index<0||!doc.actors[index]){
    if(gesture==='replace'){selection=[];selected=-1;anchor=-1;showSelection()}
    return
  }
  if(gesture==='toggle'){
    selection=selection.includes(index)?selection.filter(item=>item!==index):[...selection,index]
    selected=selection.includes(index)?index:(selection.at(-1)??-1)
    anchor=index
  }else if(gesture==='range'||gesture==='add-range'){
    const order=outlinerRows().map(row=>row.index)
    const from=order.indexOf(anchor>=0&&order.includes(anchor)?anchor:selected)
    const to=order.indexOf(index)
    const range=from<0||to<0?[index]:order.slice(Math.min(from,to),Math.max(from,to)+1)
    selection=gesture==='add-range'?[...new Set([...selection,...range])]:range
    selected=index
  }else{
    selection=[index]
    selected=index
    anchor=index
  }
  showSelection()
}
function showSelection(){
  releasePivot()
  gizmo.detach()
  selection=selection.filter(index=>!!doc.actors[index])
  if(!selection.includes(selected))selected=selection.at(-1)??-1
  drawList()
  world.outline.selectedObjects=!playing?selection.flatMap(index=>world.live[index]?.object??[]):[]
  if(!selection.length){worldPanel();refresh();return}
  if(selection.length>1)fillMulti()
  else fillSingle()
  attachGizmo()
  refresh()
}
function fillSingle(){
  const entry=doc.actors[selected], fields=get('fields')
  if(!entry){worldPanel();refresh();return}
  get('panelTitle').textContent='Inspector'
  const tags=entry.behaviors??=[]
  const lit=isLight(entry.kind)
  const appearance=`<h3>${icon('chevron-down')}Appearance</h3><label class="prop">Base color <input type="color" id="color"></label><label class="prop">Visible <input type="checkbox" id="visible"></label><h3>${icon('chevron-down')}Material</h3>${range('metalness','Metalness',0,1,.01)}${range('roughness','Roughness',0,1,.01)}<label class="prop">Emissive color <input type="color" id="emissive"></label>${range('glow','Emissive',0,8,.05)}<label class="prop">Texture <span><button type="button" id="pickMap">Upload</button><button type="button" id="clearMap">Clear</button></span></label><p class="note" id="mapNote"></p><input id="mapFile" type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden>`
  const lighting=lit?`<h3>${icon('chevron-down')}Light</h3>${range('intensity','Intensity',0,40,.1)}<label class="prop">Shadows <input type="checkbox" id="shadows"></label>${entry.kind==='Spot'?range('angle','Cone',5,70,1):''}<p class="note">Color tints the light. Rotate a spot or sun to aim it.</p>`:''
  const pawnFields=entry.kind==='PlayerStart'?`<h3>${icon('chevron-down')}Pawn</h3><label class="prop">Controller <select id="pawn" aria-label="Character controller"><option value="first">First person</option><option value="third">Third person</option></select></label><p class="note">Play spawns this pawn at the marker. WASD moves, the mouse looks with pointer lock, and Space jumps. A Rapier capsule handles collision.</p>`:''
  const emitterFields=entry.kind==='Emitter'?`<h3>${icon('chevron-down')}Particles</h3>${range('emitRate','Rate',0,80,1)}${range('emitLife','Lifetime',.1,8,.1)}${range('emitSize','Size',.02,1,.01)}<fieldset><legend>Velocity</legend>${['X','Y','Z'].map((axis,num)=>`<label>${axis}<input aria-label="Velocity ${axis}" type="number" step="0.1" id="emitV${num}"></label>`).join('')}</fieldset><p class="note">Particles per second, lifetime in seconds, size in meters, and local velocity in meters per second. Color is the base color.</p>`:''
  fields.innerHTML=`<div class="title">${icon(symbolOf(entry.kind))}<input id="name" maxlength="100" aria-label="Actor name"></div><div class="actions">${button('duplicate','copy','Duplicate (Ctrl+D)','Duplicate')}${button('delete','trash-2','Delete actor (Del)','Delete')}<span class="spacer"></span><small>${entry.kind}</small></div><h3>${icon('chevron-down')}Transform</h3>${transforms.map(key=>`<fieldset><legend>${key}${key==='rotation'?' (°)':''}</legend>${['X','Y','Z'].map((axis,num)=>`<label>${axis}<input aria-label="${key} ${axis}" type="number" step="${key==='rotation'?5:.1}" id="${key}${num}"></label>`).join('')}</fieldset>`).join('')}${appearance}${lighting}${pawnFields}${emitterFields}<h3>${icon('chevron-down')}Behaviors</h3><div class="chips">${behaviors.map(tag=>`<label class="chip" title="${behaviorHelp[tag]}"><input type="checkbox" value="${tag}" ${tags.includes(tag)?'checked':''}>${tag}</label>`).join('')}</div><p class="note">Behaviors run in Play mode. Hover one for details.</p>`
  const name=get<HTMLInputElement>('name');name.value=entry.name
  name.onchange=()=>{checkpoint();entry.name=name.value.trim()||entry.kind;rebuild()}
  const color=get<HTMLInputElement>('color');color.value=entry.color
  if(entry.kind==='Model'){
    const clips=animationNames(entry.asset!)
    const select=document.createElement('select')
    select.style.maxWidth='60%'
    select.add(new Option(clips.length?'None':'No clips',''))
    for(const clip of clips)select.add(new Option(clip,clip))
    select.value=entry.animation??'';select.disabled=!clips.length
    select.onchange=()=>{checkpoint();entry.animation=select.value;rebuild()}
    const row=document.createElement('label')
    row.className='prop'
    row.append('Animation',select)
    const loopRow=document.createElement('label')
    loopRow.className='prop'
    const loop=document.createElement('input')
    loop.type='checkbox'
    loop.id='animLoop'
    loop.checked=entry.loop!==false
    loop.disabled=!entry.animation
    loop.onchange=()=>{checkpoint();entry.loop=loop.checked;rebuild()}
    loopRow.append('Loop',loop)
    color.closest('label')!.after(row,loopRow)
  }
  color.onchange=()=>{checkpoint();entry.color=color.value;rebuild()}
  const look=()=>{const group=world.live[selected]?.object;if(group)applyLook(group,entry)}
  const surface=shownMaterial(entry)
  const slider=(id:string,value:number,assign:(next:number)=>void,digits=2)=>{
    const input=get<HTMLInputElement>(id),out=get(id+'Out')
    input.value=String(value);out.textContent=value.toFixed(digits)
    input.oninput=()=>{assign(input.valueAsNumber);out.textContent=input.valueAsNumber.toFixed(digits);look();if(lit)aimLight()}
    input.onchange=()=>{checkpoint();rebuild()}
  }
  slider('metalness',surface.metalness,value=>{entry.metalness=value})
  slider('roughness',surface.roughness,value=>{entry.roughness=value})
  slider('glow',surface.emissiveIntensity,value=>{
    entry.emissiveIntensity=value
    if(value>0&&(entry.emissive===undefined||entry.emissive.toLowerCase()==='#000000'))entry.emissive=entry.color
  })
  const emissive=get<HTMLInputElement>('emissive');emissive.value=surface.emissive
  emissive.oninput=()=>{entry.emissive=emissive.value;look()}
  emissive.onchange=()=>{checkpoint();entry.emissive=emissive.value;rebuild()}
  get('mapNote').textContent=entry.map?'Stored in the scene as a data URL':'PNG, JPEG, WebP or GIF, up to 1.2 MiB'
  get('pickMap').onclick=()=>get<HTMLInputElement>('mapFile').click()
  get('clearMap').onclick=()=>{if(!entry.map)return;checkpoint();delete entry.map;rebuild()}
  get<HTMLInputElement>('mapFile').onchange=()=>{
    const file=get<HTMLInputElement>('mapFile').files?.[0]
    get<HTMLInputElement>('mapFile').value=''
    if(!file)return
    if(file.size>1_200_000){get('status').textContent='Texture exceeds 1.2 MiB';return}
    const reader=new FileReader()
    reader.onload=()=>{
      const url=String(reader.result??'')
      if(!/^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(url)){get('status').textContent='Use a PNG, JPEG, WebP or GIF';return}
      checkpoint();entry.map=url;rebuild();get('status').textContent='Texture stored in the scene'
    }
    reader.readAsDataURL(file)
  }
  function aimLight(){
    const settings=lightSettings(entry)
    world.live[selected]?.object.traverse(object=>{
      if(!(object instanceof THREE.DirectionalLight||object instanceof THREE.PointLight||object instanceof THREE.SpotLight)||!object.userData.actor)return
      object.intensity=settings.intensity
      object.color.set(entry.color)
      if(object instanceof THREE.SpotLight)object.angle=THREE.MathUtils.degToRad(settings.angle)
    })
  }
  if(lit){
    const settings=lightSettings(entry)
    slider('intensity',settings.intensity,value=>{entry.intensity=value},1)
    if(entry.kind==='Spot')slider('angle',settings.angle,value=>{entry.angle=value},0)
    const shadows=get<HTMLInputElement>('shadows');shadows.checked=settings.shadows
    shadows.onchange=()=>{checkpoint();entry.shadows=shadows.checked;rebuild()}
  }
  const visible=get<HTMLInputElement>('visible');visible.checked=entry.visible
  visible.onchange=()=>{checkpoint();entry.visible=visible.checked;rebuild()}
  if(entry.kind==='PlayerStart'){
    const picker=get<HTMLSelectElement>('pawn')
    picker.value=entry.pawn==='third'?'third':'first'
    picker.onchange=()=>{checkpoint();entry.pawn=picker.value==='third'?'third':'first';rebuild()}
  }
  if(entry.kind==='Emitter'){
    const velocity=entry.emitVelocity??=[0,3,0]
    slider('emitRate',entry.emitRate??24,value=>{entry.emitRate=value},0)
    slider('emitLife',entry.emitLife??1.6,value=>{entry.emitLife=value},1)
    slider('emitSize',entry.emitSize??.16,value=>{entry.emitSize=value})
    for(const index of [0,1,2]){
      const input=get<HTMLInputElement>('emitV'+index)
      input.value=String(velocity[index])
      input.oninput=()=>{if(Number.isFinite(input.valueAsNumber))velocity[index]=Math.min(40,Math.max(-40,input.valueAsNumber))}
      input.onchange=()=>{checkpoint();if(Number.isFinite(input.valueAsNumber))velocity[index]=Math.min(40,Math.max(-40,input.valueAsNumber));rebuild()}
    }
  }
  if(!['Spawn','PlayerStart','Emitter','Coin','Directional','Point','Spot','Enemy','Waypoint'].includes(entry.kind)&&!tags.includes('Collectible')&&!tags.includes('Hazard')){
    const body=entry.body??defaultBody
    const dynamic=body.mode==='dynamic'
    fields.insertAdjacentHTML('beforeend',`<h3>Physics</h3><label class="prop">Body <select id="bodyMode"><option value="static">Static</option><option value="dynamic">Dynamic</option><option value="none">No collision</option></select></label>${dynamic?range('mass','Mass (kg)',.1,100,.1):''}${body.mode!=='none'?range('friction','Friction',0,1,.01)+range('bounce','Bounce',0,1,.01):''}${dynamic?'<p class="note">Gravity drives this actor instead of Spin or Bob. Play and Simulate both step the physics world. In first person, click a dynamic body to shove it.</p>':''}`)
    const picker=get<HTMLSelectElement>('bodyMode');picker.value=body.mode
    picker.onchange=()=>{checkpoint();entry.body={...body,mode:picker.value as BodySettings['mode']};rebuild()}
    for(const key of ['mass','friction','bounce'] as const){
      const input=get<HTMLInputElement>(key)
      if(!input)continue
      input.value=String(body[key]);get(key+'Out').textContent=input.value
      input.oninput=()=>get(key+'Out').textContent=input.value
      input.onchange=()=>{checkpoint();entry.body={...body,[key]:+input.value};rebuild()}
    }
  }
  fields.querySelectorAll<HTMLInputElement>('.chip input').forEach(input=>input.onchange=()=>{
    checkpoint();entry.behaviors=behaviors.filter(tag=>tag===input.value?input.checked:tags.includes(tag as Behavior));rebuild()
  })
  fields.querySelector('.actions')!.insertAdjacentHTML('beforeend',button('ground','arrow-up-from-line','Place on terrain (End)'))
  get('ground').onclick=()=>groundActors([selected])
  get('delete').onclick=remove
  get('duplicate').onclick=duplicate
  transforms.forEach(key=>entry[key].forEach((value,num)=>{
    const input=get<HTMLInputElement>(key+num)
    input.value=String(+(key==='rotation'?THREE.MathUtils.radToDeg(value):value).toFixed(3))
    input.onchange=()=>{
      const next=input.valueAsNumber
      if(Number.isFinite(next)&&Math.abs(next)<=10000){checkpoint();entry[key][num]=key==='rotation'?THREE.MathUtils.degToRad(next):next}
      rebuild()
    }
  }))
  const parentActor=entry.parent?doc.actors.find(item=>item.id===entry.parent):undefined
  const parentRow=document.createElement('label')
  parentRow.className='prop'
  const parentName=document.createElement('span')
  parentName.textContent=parentActor?.name??'World'
  parentRow.append('Parent ',parentName)
  if(parentActor){
    const clearParent=document.createElement('button')
    clearParent.type='button'
    clearParent.textContent='Unparent'
    clearParent.onclick=()=>{
      const count=reparent(doc.actors,[selected],-1)
      if(!count)return
      checkpoint();rebuild();get('status').textContent=`Unparented ${entry.name}`
    }
    parentRow.append(clearParent)
  }
  const parentNote=document.createElement('p')
  parentNote.className='note'
  parentNote.textContent=parentActor?'Drag in the outliner to reparent. These numbers are local to the parent.':'Drag this actor onto another row to parent it. Children inherit that transform.'
  const parentHeading=[...fields.querySelectorAll('h3')].find(heading=>heading.textContent?.includes('Appearance'))
  parentHeading?.before(parentRow,parentNote)
  mountEnemyPanel(fields,doc,selected,{transact(change){checkpoint();change();rebuild()},icon})
  mountAudio(entry,fields)
  mountBlueprint(entry,fields)
  const block=document.createElement('div')
  const heading=document.createElement('h3')
  heading.innerHTML=`${icon('code')}Script`
  const area=document.createElement('textarea')
  area.id='script'
  area.rows=8
  area.spellcheck=false
  area.maxLength=maxScriptLength
  area.placeholder='function onStart() {\n}\n\nfunction onUpdate(dt) {\n  rotation.y += dt\n}'
  area.value=entry.script??''
  const note=document.createElement('p')
  const help='Runs in Play beside this actor\'s blueprint. onStart() once, onUpdate(dt) each frame. position, rotation (radians), scale, keys.down("w"), time (seconds). vars.get("Score") and vars.set("Score", 1) use this level\'s variables.'
  const showNote=()=>{
    const problem=scriptError(area.value)
    if(problem)note.dataset.error='true'
    else delete note.dataset.error
    note.className='note'
    note.textContent=(problem||help).slice(0,280)
  }
  area.oninput=()=>{entry.script=area.value;showNote();get('dirty').textContent=' •'}
  area.onchange=()=>{
    if(snapshot().json===stable.json)return
    checkpoint()
    stable=snapshot()
    get('dirty').textContent=JSON.stringify(doc)===saved?'':' •'
    get<HTMLButtonElement>('undo').disabled=!past.length
    get<HTMLButtonElement>('redo').disabled=!future.length
    drawList()
  }
  showNote()
  block.append(heading,area,note)
  fields.append(block)
  refresh()
}
function sameValue(values:number[]){return values.every(value=>Math.abs(value-values[0])<1e-4)}
function fillMulti(){
  const entries=selection.map(index=>doc.actors[index]).filter(Boolean)
  const fields=get('fields')
  get('panelTitle').textContent='Inspector'
  const kindsSame=entries.every(entry=>entry.kind===entries[0].kind)
  fields.innerHTML=`<div class="title">${icon('layers')}<span>${entries.length} actors</span></div><div class="actions">${button('duplicate','copy','Duplicate (Ctrl+D)','Duplicate')}${button('delete','trash-2','Delete actors (Del)','Delete')}${button('saveSelection','package','Save as prefab','Prefab')}</div><p class="note">${kindsSame?entries[0].kind:'Mixed kinds'}. Typing in a blank field sets that value on every selected actor. Drag the gizmo to move them together.</p><h3>${icon('chevron-down')}Transform</h3>${transforms.map(key=>`<fieldset><legend>${key}${key==='rotation'?' (°)':''}</legend>${['X','Y','Z'].map((axis,num)=>`<label>${axis}<input aria-label="${key} ${axis}" type="number" step="${key==='rotation'?5:.1}" id="${key}${num}" placeholder="—"></label>`).join('')}</fieldset>`).join('')}<h3>${icon('chevron-down')}Appearance</h3><label class="prop">Base color <input type="color" id="color"></label><label class="prop">Visible <input type="checkbox" id="visible"></label><h3>${icon('chevron-down')}Behaviors</h3><div class="chips">${behaviors.map(tag=>`<label class="chip" title="${behaviorHelp[tag]}"><input type="checkbox" value="${tag}">${tag}</label>`).join('')}</div><p class="note">Checked behaviors are on every actor. A dash means only some of them. Select one actor to edit its script or blueprint.</p>`
  transforms.forEach(key=>{
    entries[0][key].forEach((_,num)=>{
      const input=get<HTMLInputElement>(key+num)
      const values=entries.map(entry=>key==='rotation'?THREE.MathUtils.radToDeg(entry[key][num]):entry[key][num])
      if(sameValue(values))input.value=String(+values[0].toFixed(3))
      input.onchange=()=>{
        const next=input.valueAsNumber
        if(!Number.isFinite(next)||Math.abs(next)>10000){showSelection();return}
        checkpoint()
        const stored=key==='rotation'?THREE.MathUtils.degToRad(next):next
        for(const entry of entries)entry[key][num]=stored
        rebuild()
      }
    })
  })
  const color=get<HTMLInputElement>('color')
  if(entries.every(entry=>entry.color===entries[0].color))color.value=entries[0].color
  color.onchange=()=>{checkpoint();for(const entry of entries)entry.color=color.value;rebuild()}
  const visible=get<HTMLInputElement>('visible')
  visible.checked=entries.every(entry=>entry.visible)
  visible.indeterminate=entries.some(entry=>entry.visible)&&!visible.checked
  visible.onchange=()=>{checkpoint();for(const entry of entries)entry.visible=visible.checked;rebuild()}
  fields.querySelectorAll<HTMLInputElement>('.chip input').forEach(input=>{
    const count=entries.filter(entry=>entry.behaviors?.includes(input.value as Behavior)).length
    input.checked=count===entries.length
    input.indeterminate=count>0&&count<entries.length
    input.onchange=()=>{
      checkpoint()
      for(const entry of entries){
        const tags=new Set(entry.behaviors??[])
        if(input.checked)tags.add(input.value as Behavior)
        else tags.delete(input.value as Behavior)
        entry.behaviors=behaviors.filter(tag=>tags.has(tag))
      }
      rebuild()
    }
  })
  get('duplicate').onclick=duplicate
  get('delete').onclick=remove
  get('saveSelection').onclick=()=>savePrefab()
  fields.querySelector('.actions')!.insertAdjacentHTML('beforeend',button('ground','arrow-up-from-line','Place on terrain (End)'))
  get('ground').onclick=()=>groundActors(selection)
  refresh()
}
function groundActors(indices:number[]){
  const tops=topmost(doc.actors,indices.filter(index=>!!doc.actors[index]))
  const plans:{index:number,matrix:THREE.Matrix4}[]=[]
  for(const index of tops){
    const matrix=worldMatrix(doc.actors,index)
    const position=new THREE.Vector3().setFromMatrixPosition(matrix)
    const height=world.terrain.height(position.x,position.z)
    const minY=world.live[index]?.bounds.min.y
    if(height===-100||minY===undefined||!Number.isFinite(minY))continue
    position.y+=height-minY
    matrix.setPosition(position)
    plans.push({index,matrix})
  }
  if(!plans.length){get('status').textContent='No terrain beneath selection';return}
  checkpoint()
  for(const plan of plans){
    const parent=parentIndex(doc.actors,plan.index)
    const basis=parent>=0?worldMatrix(doc.actors,parent):new THREE.Matrix4()
    writeLocal(doc.actors[plan.index],basis.clone().invert().multiply(plan.matrix))
  }
  rebuild()
  get('status').textContent=plans.length===1?'Placed on terrain':`Placed ${plans.length} actors on terrain`
}
function placePivot(indices:number[],tops:number[]){
  const center=new THREE.Vector3()
  for(const index of tops)center.add(world.live[index].object.getWorldPosition(new THREE.Vector3()))
  center.multiplyScalar(1/tops.length)
  pivot.position.copy(center)
  pivot.scale.set(1,1,1)
  if(gizmoSpace==='local'){
    const primary=indices.includes(selected)?selected:tops[0]
    world.live[primary].object.getWorldQuaternion(pivot.quaternion)
  }else pivot.quaternion.identity()
  scene.add(pivot)
  pivot.updateMatrixWorld(true)
}
function grabGroup(){
  if(held.length||driven.length<2)return
  pivot.updateMatrixWorld(true)
  for(const index of driven){
    const object=world.live[index]?.object
    if(!object)continue
    held.push({object,parent:object.parent??objects})
    pivot.attach(object)
  }
}
function attachGizmo(){
  gizmo.detach()
  releasePivot()
  driven=[]
  if(playing||brush.active||mode==='select')return
  const indices=selection.filter(index=>doc.actors[index]?.visible&&world.live[index]?.object)
  if(!indices.length)return
  const tops=topmost(doc.actors,indices).filter(index=>indices.includes(index))
  if(!tops.length)return
  driven=tops
  if(tops.length===1){gizmo.attach(world.live[tops[0]].object);return}
  placePivot(indices,tops)
  gizmo.attach(pivot)
}
function rebuild(){
  releasePivot()
  selection=selection.filter(index=>!!doc.actors[index])
  if(!selection.includes(selected))selected=selection.at(-1)??-1
  world.setTerrain(doc.terrain)
  gizmo.detach()
  if(doc.settings.ibl?.includes('valley_sky'))world.ensureValleyWorld()
  world.load(doc.actors,playing,spectator);world.apply({...doc.settings,time:displayTime});showSelection()
  get('dirty').textContent=JSON.stringify(doc)===saved?'':' •'
  get<HTMLButtonElement>('undo').disabled=!past.length
  get<HTMLButtonElement>('redo').disabled=!future.length
  stable=snapshot()
  if(!preparing)pruneModels()
  syncHud()
  drawContent()
  if(frameOnRebuild&&!playing){frameOnRebuild=false;frameActors()}
  syncTerrainProbe()
  autoQuality=!(doc.name.includes('Stress')||doc.actors.length>1500)
  syncGltfStatus(doc)
}
function place(entry:Actor,point?:THREE.Vector3){
  if(brush.active)sculpt(false)
  if(point){
    entry.position=point.toArray()
    if(snapping)for(const axis of [0,2])entry.position[axis]=Math.round(entry.position[axis]*2)/2
  }
  const [x,,z]=entry.position
  const height=point?.y??world.terrain.height(x,z)
  if(height!==-100){
    const bottom=new THREE.Box3().setFromObject(model(entry)).min.y
    entry.position[1]+=height-bottom+(entry.kind==='Coin'?.6:0)
  }
  insert(entry)
}
function insert(entry:Actor){
  if(entry.asset&&doc.actors.reduce((size,item)=>size+assetStorageWeight(item.asset??''),assetStorageWeight(entry.asset))>maxSceneBytes-1024*1024){get('status').textContent=sceneLimit;return}
  if(doc.actors.length>=500){get('status').textContent='Scene limit: 500 actors';return}
  checkpoint();search.value='';selected=doc.actors.push(entry)-1;selection=[selected];anchor=selected;rebuild()
  get('list').scrollTop=get('list').scrollHeight
  get('status').textContent=`Added ${entry.name}`
}
function remove(){
  const indices=selection.filter(index=>!!doc.actors[index])
  if(!indices.length){get('status').textContent='Select an actor to delete';return}
  const label=indices.length===1?doc.actors[indices[0]].name:`${indices.length} actors`
  checkpoint()
  releaseRemoved(doc.actors,new Set(indices))
  doc.actors=doc.actors.filter((_,index)=>!indices.includes(index))
  selection=[];selected=-1;anchor=-1
  rebuild()
  get('status').textContent=`Deleted ${label}`
}
let clipboard:Actor[]|null=null
let pasteCount=0
function cloneContained(indices:number[]){
  ensureActors(doc.actors)
  const tops=topmost(doc.actors,indices)
  const ordered=subtree(doc.actors,tops)
  const idMap=new Map<string,string>()
  for(const index of ordered)idMap.set(doc.actors[index].id!,makeId())
  return ordered.map(index=>{
    const copy=structuredClone(doc.actors[index])
    copy.id=idMap.get(copy.id!)!
    const internal=!!copy.parent&&ordered.some(item=>doc.actors[item].id===copy.parent)
    if(internal&&copy.parent)copy.parent=idMap.get(copy.parent)
    else{
      delete copy.parent
      if(tops.includes(index))writeLocal(copy,worldMatrix(doc.actors,index))
    }
    if(copy.patrol)copy.patrol=copy.patrol.map(id=>idMap.get(id)??id)
    return copy
  })
}
function insertMany(entries:Actor[],message:string){
  if(!entries.length)return
  const extra=entries.reduce((size,entry)=>size+assetStorageWeight(entry.asset??''),0)
  const used=doc.actors.reduce((size,item)=>size+assetStorageWeight(item.asset??''),0)
  if(extra&&used+extra>maxSceneBytes-1024*1024){get('status').textContent=sceneLimit;return}
  if(doc.actors.length+entries.length>500){get('status').textContent='Scene limit: 500 actors';return}
  checkpoint()
  ensureActors(entries)
  const start=doc.actors.length
  doc.actors.push(...entries)
  selection=entries.map((_,index)=>start+index)
  selected=start
  anchor=start
  search.value=''
  rebuild()
  get('list').scrollTop=get('list').scrollHeight
  get('status').textContent=message
}
function pasteCopies(source:Actor[],message:string,repeat=1){
  const clones=structuredClone(source)
  const idMap=new Map<string,string>()
  for(const entry of clones){const next=makeId();idMap.set(entry.id!,next);entry.id=next}
  const offset=(snapping?1:2)*repeat
  for(const entry of clones){
    if(entry.parent&&idMap.has(entry.parent))entry.parent=idMap.get(entry.parent)
    else{
      delete entry.parent
      entry.position[0]+=offset
      entry.name=`${entry.name.replace(/ copy$/,'')} copy`.slice(0,100)
    }
  }
  insertMany(clones,message)
}
function duplicate(){
  const indices=selection.filter(index=>!!doc.actors[index])
  if(!indices.length){get('status').textContent='Select an actor to duplicate';return}
  const copies=cloneContained(indices)
  pasteCopies(copies,`Duplicated ${copies.length} actor${copies.length===1?'':'s'}`)
}
function copySelection(){
  const indices=selection.filter(index=>!!doc.actors[index])
  if(!indices.length){get('status').textContent='Select actors to copy';return}
  clipboard=cloneContained(indices)
  pasteCount=0
  get('status').textContent=`Copied ${clipboard.length} actor${clipboard.length===1?'':'s'}`
}
function paste(){
  if(!clipboard?.length){get('status').textContent='Nothing to paste';return}
  pasteCount++
  pasteCopies(clipboard,`Pasted ${clipboard.length} actor${clipboard.length===1?'':'s'}`,pasteCount)
}
function savePrefab(){
  const indices=selection.filter(index=>!!doc.actors[index])
  if(!indices.length){get('status').textContent='Select actors to save as a prefab';showAssetTab('content');return}
  if((doc.prefabs?.length??0)>=80){get('status').textContent='Prefab limit: 80';return}
  const actors=cloneContained(indices)
  const roots=actors.filter(entry=>!entry.parent)
  if(!roots.length)return
  const pivot=roots[0].position.slice()
  for(const root of roots){
    root.position[0]=+(root.position[0]-pivot[0]).toFixed(4)
    root.position[1]=+(root.position[1]-pivot[1]).toFixed(4)
    root.position[2]=+(root.position[2]-pivot[2]).toFixed(4)
  }
  const fallback=(roots.length===1?roots[0].name:`${doc.actors[indices[0]].name} set`).replace(/ copy$/,'').slice(0,60)
  const named=prompt('Prefab name',fallback)
  if(named===null)return
  const name=named.trim().slice(0,60)
  if(!name)return
  checkpoint()
  const id=makeId(new Set((doc.prefabs??[]).map(item=>item.id)))
  doc.prefabs=[...(doc.prefabs??[]),{id,name,actors}]
  showAssetTab('content')
  rebuild()
  get('status').textContent=`Saved prefab ${name}`
}
function instancePrefab(prefab:Prefab,point?:THREE.Vector3){
  const clones=structuredClone(prefab.actors)
  ensureActors(clones)
  const idMap=new Map<string,string>()
  for(const entry of clones){const next=makeId();idMap.set(entry.id!,next);entry.id=next}
  for(const entry of clones){
    if(entry.parent&&idMap.has(entry.parent))entry.parent=idMap.get(entry.parent)
    else delete entry.parent
  }
  const roots=clones.filter(entry=>!entry.parent)
  const drop=point?.clone()??new THREE.Vector3(+(orbit.target.x+2).toFixed(1),0,+(orbit.target.z+2).toFixed(1))
  if(!point){const height=world.terrain.height(drop.x,drop.z);if(height!==-100)drop.y=height}
  if(snapping){drop.x=Math.round(drop.x*2)/2;drop.z=Math.round(drop.z*2)/2}
  for(const root of roots){root.position[0]+=drop.x;root.position[1]+=drop.y;root.position[2]+=drop.z}
  let groups:THREE.Group[]
  try{groups=clones.map(entry=>model(entry))}
  catch{get('status').textContent='Could not instance this prefab';return}
  linkObjects(clones,groups)
  const bounds=new THREE.Box3()
  for(const root of roots){const object=groups[clones.indexOf(root)];if(object)bounds.expandByObject(object)}
  if(!bounds.isEmpty()&&Number.isFinite(bounds.min.y)){const lift=drop.y-bounds.min.y;for(const root of roots)root.position[1]+=lift}
  for(const group of groups)group.traverse(object=>{
    if(!(object instanceof THREE.Mesh))return
    for(const material of [object.material].flat())if(material?.userData?.owned)material.dispose()
  })
  insertMany(clones,`Instanced ${prefab.name}`)
  showAssetTab('content')
}
function saveBookmark(slot:number){
  const marks=(doc.bookmarks??Array.from({length:9},()=>null)).slice(0,9)
  while(marks.length<9)marks.push(null)
  marks[slot]={position:camera.position.toArray().map(value=>+value.toFixed(3)),target:orbit.target.toArray().map(value=>+value.toFixed(3))}
  checkpoint()
  doc.bookmarks=marks
  stable=snapshot()
  get('dirty').textContent=JSON.stringify(doc)===saved?'':' •'
  get<HTMLButtonElement>('undo').disabled=!past.length
  get<HTMLButtonElement>('redo').disabled=!future.length
  get('status').textContent=`Saved camera bookmark ${slot+1}`
}
function recallBookmark(slot:number){
  const mark=doc.bookmarks?.[slot]
  if(!mark){get('status').textContent=`Camera bookmark ${slot+1} is empty`;return}
  camera.position.fromArray(mark.position)
  orbit.target.fromArray(mark.target)
  orbit.update()
  get('status').textContent=`Camera bookmark ${slot+1}`
}
async function primeSceneActors(actors:Actor[],settings?:Settings){
  await preparePackagedAssets()
  if(settings?.ibl)await prepareValleyPbr()
  await prepareModels(actors)
}
function load(next:Scene,message:string,frame=false){
  if(playing)setPlaying(false)
  if(playing)return
  frameOnRebuild=frame
  void primeSceneActors(next.actors,next.settings).then(()=>{
    if(playing)return
    checkpoint();doc=next;selected=-1;selection=[];anchor=-1;search.value='';displayTime=doc.settings.time;rebuild();get('status').textContent=message
  }).catch(()=>{get('status').textContent='Scene assets failed to load'})
}
let beforeDrag=stable
gizmo.addEventListener('dragging-changed',event=>{
  orbit.enabled=!event.value
  if(event.value){beforeDrag=stable;grabGroup();return}
  const indices=driven.slice()
  releasePivot()
  if(!indices.length)return
  for(const index of indices){
    const object=world.live[index]?.object,entry=doc.actors[index]
    if(!object||!entry)continue
    entry.position=object.position.toArray().map(value=>+value.toFixed(4))
    entry.rotation=[+object.rotation.x.toFixed(5),+object.rotation.y.toFixed(5),+object.rotation.z.toFixed(5)]
    entry.scale=object.scale.toArray().map(value=>+value.toFixed(4))
  }
  if(snapshot().json!==beforeDrag.json)checkpoint(beforeDrag)
  rebuild()
})
function commitTerrain(data:Terrain){
  const before=snapshot()
  doc.terrain=data.slice()
  if(snapshot().json===before.json)return
  past.push(before)
  if(past.length>100)past.shift()
  future.length=0
  rebuild()
  get('status').textContent='Sculpted terrain'
  syncTerrainProbe()
}
function syncTerrainProbe(){
  const heights=world.terrain.read()
  get('view').dataset.terrain=world.terrain.height(0,0).toFixed(4)
  get('view').dataset.terrainPeak=Math.max(...heights).toFixed(6)
}
const brush=terrainBrush(world,commitTerrain)
function editHint(){return brush.active?'Drag to sculpt · Right drag to pan · T to exit':mode==='select'?'Drag a box to select · Shift adds · Right-drag orbits · Ctrl+C/V copy':'W move · E rotate · R scale · X local · Shift-drag box · F frame'}
function sculpt(enabled:boolean){
  brush.toggle(enabled);get('sculpt').classList.toggle('active',enabled)
  get('hint').textContent=editHint()
  syncNavigation()
  if(enabled)choose(-1)
  else showSelection()
}
get('sculpt').onclick=()=>sculpt(!brush.active)
brush.done.onclick=()=>sculpt(false)
for(const tool of ['select','translate','rotate','scale'] as const){
  get(tool).onclick=()=>{
    if(brush.active)sculpt(false)
    get(mode).classList.remove('active');mode=tool;get(mode).classList.add('active')
    if(tool!=='select')gizmo.setMode(tool)
    syncNavigation()
    if(!playing)get('hint').textContent=editHint()
    showSelection()
  }
}
syncNavigation()
get('space').onclick=()=>{
  gizmoSpace=gizmoSpace==='world'?'local':'world'
  gizmo.setSpace(gizmoSpace)
  get('space').classList.toggle('active',gizmoSpace==='local')
  get('status').textContent=gizmoSpace==='local'?'Local gizmo':'World gizmo'
  if(!playing&&!brush.active)attachGizmo()
}
get(mode).classList.add('active')
get('snap').onclick=()=>{
  snapping=!snapping;get('snap').classList.toggle('active',snapping)
  gizmo.setTranslationSnap(snapping?.5:null);gizmo.setRotationSnap(snapping?THREE.MathUtils.degToRad(15):null);gizmo.setScaleSnap(snapping?.25:null)
  get('status').textContent=snapping?'Snapping on: 0.5 m · 15° · 0.25×':'Snapping off'
}
get('focus').onclick=()=>{
  const indices=selection.filter(index=>world.live[index]?.object)
  if(!indices.length){get('status').textContent='Select an actor to frame';return}
  const bounds=new THREE.Box3()
  for(const index of indices)bounds.expandByObject(world.live[index].object)
  if(bounds.isEmpty()||!Number.isFinite(bounds.min.x)){get('status').textContent='Nothing to frame on this actor';return}
  const offset=camera.position.clone().sub(orbit.target)
  if(offset.lengthSq()<1e-6)offset.set(1,.6,1)
  offset.normalize().multiplyScalar(Math.max(4,bounds.getSize(new THREE.Vector3()).length()*1.6))
  bounds.getCenter(orbit.target);camera.position.copy(orbit.target).add(offset);orbit.update()
  get('status').textContent=indices.length===1?`Framed ${doc.actors[indices[0]].name}`:`Framed ${indices.length} actors`
}
function frameActors(){
  const bounds=new THREE.Box3()
  for(const child of objects.children)if(child.visible)bounds.expandByObject(child)
  if(bounds.isEmpty())return
  const center=bounds.getCenter(new THREE.Vector3())
  const span=bounds.getSize(new THREE.Vector3()).length()
  orbit.target.copy(center)
  camera.position.copy(center).add(new THREE.Vector3(.85,.62,1).normalize().multiplyScalar(Math.max(12,span*.8)))
  orbit.update()
}
get('world').onclick=()=>{if(!skipRowClick)choose(-1)}
get('world').ondragover=event=>{event.preventDefault();get('world').classList.add('drop');if(event.dataTransfer)event.dataTransfer.dropEffect='move'}
get('world').ondragleave=()=>get('world').classList.remove('drop')
get('world').ondrop=event=>{
  event.preventDefault();get('world').classList.remove('drop')
  const indices=readActorDrag(event)
  if(!indices.length)return
  skipRowClick=true
  window.setTimeout(()=>{skipRowClick=false},0)
  const count=reparent(doc.actors,indices,-1)
  if(!count){get('status').textContent='Already at the world root';return}
  checkpoint();rebuild();get('status').textContent=count===1?'Unparented 1 actor':`Unparented ${count} actors`
}
get('savePrefab').onclick=()=>savePrefab()
get('grid').onclick=()=>get('grid').classList.toggle('active',grid.visible=!grid.visible)
get('expand').onclick=()=>document.body.classList.toggle('wide')
get('drawer').onclick=()=>document.body.classList.toggle('collapsed')
get('add').onclick=()=>showAssetTab('prefabs')
get('undo').onclick=()=>restore(past,future)
get('redo').onclick=()=>restore(future,past)
get('save').onclick=()=>{
  try{const raw=JSON.stringify(doc);localStorage.setItem(storageKey,raw);saved=raw;get('dirty').textContent='';get('status').textContent='Saved locally'}catch{get('status').textContent='Save failed: export JSON instead'}
}
get('export').onclick=()=>{
  const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([JSON.stringify(doc,null,2)],{type:'application/json'}));link.download=doc.name.toLowerCase().replace(/[^a-z0-9]+/g,'-')+'.strata.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}
get('exportHtml').onclick=async()=>{
  if(preparing)return
  get('status').textContent='Exporting standalone HTML…'
  try{
    const html=await standaloneHtml(doc)
    const link=document.createElement('a')
    link.href=URL.createObjectURL(new Blob([html],{type:'text/html'}))
    link.download=(doc.name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'scene')+'.html'
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),1000)
    get('status').textContent='Exported standalone HTML'
  }catch(error){get('status').textContent=error instanceof Error?error.message:'HTML export failed'}
}
const template=get<HTMLSelectElement>('template')
template.onchange=()=>{
  const make=templates[template.value];template.value=''
  if(!make||preparing)return
  if(JSON.stringify(doc)!==saved&&!confirm('Replace the current scene? You can undo this.'))return
  const next=make();load(next,`Loaded ${next.name}`,true)
}
const file=get<HTMLInputElement>('file')
file.accept='.json,.glb'
get('importGlb').onclick=()=>{file.accept='.glb';file.click()}
async function prepareScene(task:()=>Promise<void>,fallback:string){
  if(preparing||playing)return
  preparing=true;document.body.inert=true
  get('status').textContent='Loading…'
  try{await task()}catch(error){
    get('status').textContent=error instanceof Error&&error.constructor===Error?error.message:fallback
  }finally{
    preparing=false;document.body.inert=false;pruneModels()
  }
}
get('open').onclick=()=>{file.accept='.json,.glb';file.click()}
const imageName=(name:string,type:string)=>/^image\//.test(type)||/\.(png|jpe?g|webp|gif)$/i.test(name)
const audioName=(name:string,type:string)=>/^audio\//.test(type)||/\.(mp3|wav|ogg|webm|m4a)$/i.test(name)
async function openFile(source:File,point?:THREE.Vector3,actorIndex=-1){
  if(imageName(source.name,source.type)){
    readData(source,1_200_000,1_700_000,/^data:image\/(?:png|jpe?g|webp|gif);base64,/i,'Use a PNG, JPEG, WebP, or GIF under 1.2 MiB',url=>storeImage(url,point,actorIndex))
    return
  }
  if(audioName(source.name,source.type)){
    readData(source,1_500_000,2_100_000,/^data:audio\/[-+.\w]+;base64,/i,'Use an MP3, WAV, OGG, or WebM file under 1.5 MiB',url=>storeAudio(url,source.name,point,actorIndex))
    return
  }
  await prepareScene(async()=>{
    if(/\.glb$/i.test(source.name)){
      const data=await importModel(source)
      const name=source.name.slice(0,-4).trim().slice(0,100)||'Model'
      place({...actor('Model',orbit.target.x+2,orbit.target.z+2),color:'#ffffff',name,...data},point)
      showAssetTab('content')
    }else{
      if(source.size>maxSceneBytes)throw Error(sceneLimit)
      load(await decode(await source.text()),'Scene opened')
    }
  },'Invalid scene or GLB file')
}
file.onchange=()=>{
  const source=file.files?.[0];file.value=''
  if(source)void openFile(source)
}
const media=get<HTMLInputElement>('media')
get('importMap').onclick=()=>{media.accept='image/png,image/jpeg,image/webp,image/gif,.png,.jpg,.jpeg,.webp,.gif';media.dataset.kind='image';media.click()}
get('importAudio').onclick=()=>{media.accept='audio/*,.mp3,.wav,.ogg,.webm,.m4a';media.dataset.kind='audio';media.click()}
media.onchange=()=>{
  const source=media.files?.[0],kind=media.dataset.kind
  media.value=''
  if(!source)return
  if(kind==='audio')readData(source,1_500_000,2_100_000,/^data:audio\/[-+.\w]+;base64,/i,'Use an MP3, WAV, OGG, or WebM file under 1.5 MiB',url=>storeAudio(url,source.name))
  else readData(source,1_200_000,1_700_000,/^data:image\/(?:png|jpe?g|webp|gif);base64,/i,'Use a PNG, JPEG, WebP, or GIF under 1.2 MiB',url=>storeImage(url))
}
const prefabType='application/x-strata-prefab'
const assetType='application/x-strata-asset'
type ContentItem={kind:'model'|'texture'|'audio'|'prefab',name:string,asset?:string,animation?:string,loop?:boolean,map?:string,audio?:string,prefabId?:string}
let catalog:ContentItem[]=[]
let contentDragged=false
function showAssetTab(tab:'prefabs'|'content'){
  document.body.classList.remove('collapsed')
  const content=tab==='content'
  get('cards').hidden=content
  get('content').hidden=!content
  get('tabPrefabs').classList.toggle('active',!content)
  get('tabContent').classList.toggle('active',content)
  get('assetHint').textContent=content?'Prefabs, models, textures, and audio in this scene. Drag one into the viewport.':'Drag a prefab into the viewport or click to add'
}
function drawContent(){
  catalog=[]
  const seen=new Set<string>()
  for(const prefab of doc.prefabs??[])catalog.push({kind:'prefab',name:prefab.name,prefabId:prefab.id})
  for(const entry of doc.actors){
    if(entry.kind==='Model'&&entry.asset&&!seen.has('m'+entry.asset)){seen.add('m'+entry.asset);catalog.push({kind:'model',name:entry.name,asset:entry.asset,animation:entry.animation,loop:entry.loop})}
    if(entry.map&&!seen.has('t'+entry.map)){seen.add('t'+entry.map);catalog.push({kind:'texture',name:entry.name,map:entry.map})}
    if(entry.audio&&!seen.has('a'+entry.audio)){seen.add('a'+entry.audio);catalog.push({kind:'audio',name:entry.name,audio:entry.audio})}
  }
  const host=get('content')
  host.replaceChildren()
  if(!catalog.length){
    const emptyNote=document.createElement('p')
    emptyNote.className='empty note'
    emptyNote.textContent='No prefabs, models, textures, or audio yet. Select actors and press Prefab, or import a GLB, image, or sound.'
    host.append(emptyNote)
    return
  }
  catalog.forEach((item,index)=>{
    const card=document.createElement('button')
    card.type='button'
    card.className='content-card'
    card.draggable=true
    const prefab=item.kind==='prefab'?doc.prefabs?.find(entry=>entry.id===item.prefabId):undefined
    card.title=prefab?`Prefab · ${prefab.actors.length} actor${prefab.actors.length===1?'':'s'}. Drag into the viewport`:`Drag ${item.name} into the viewport`
    if(item.kind==='texture'&&item.map){
      const img=document.createElement('img')
      img.alt=''
      img.draggable=false
      img.src=item.map
      card.append(img)
    }else{
      const modelEntry=item.kind==='model'?{...actor('Model',0,0),asset:item.asset,name:item.name}:undefined
      const thumb=item.kind==='prefab'||item.kind==='model'?thumbForContent({kind:item.kind,prefab,model:modelEntry}):undefined
      if(thumb){
        const img=document.createElement('img')
        img.alt=''
        img.draggable=false
        img.dataset.thumb='1'
        img.src=thumb
        card.append(img)
      }else{
        const mark=document.createElement('span')
        mark.className='mark'
        const mime=/^data:([^;,]+)/i.exec(item.audio??'')?.[1]??''
        mark.textContent=/mpeg|mp3/i.test(mime)?'MP3':/wav/i.test(mime)?'WAV':/ogg/i.test(mime)?'OGG':/webm/i.test(mime)?'WebM':'Audio'
        card.append(mark)
      }
    }
    if(item.kind==='prefab'){
      const removePrefab=document.createElement('span')
      removePrefab.className='mini'
      removePrefab.title='Delete prefab'
      removePrefab.textContent='×'
      removePrefab.onclick=event=>{
        event.stopPropagation()
        checkpoint()
        doc.prefabs=(doc.prefabs??[]).filter(entry=>entry.id!==item.prefabId)
        if(!doc.prefabs.length)delete doc.prefabs
        rebuild()
        get('status').textContent=`Deleted prefab ${item.name}`
      }
      card.append(removePrefab)
    }
    const label=document.createElement('span')
    label.className='label'
    label.textContent=item.name
    card.append(label)
    card.ondragstart=event=>{
      contentDragged=true
      event.dataTransfer?.setData(assetType,String(index))
      event.dataTransfer?.setData('text/plain',`strata:${index}`)
      if(event.dataTransfer)event.dataTransfer.effectAllowed='copy'
    }
    card.ondragend=()=>window.setTimeout(()=>{contentDragged=false},0)
    card.onclick=()=>{if(contentDragged)return;useContent(item)}
    host.append(card)
  })
}
function readData(file:File,fileLimit:number,urlLimit:number,pattern:RegExp,message:string,accept:(url:string)=>void){
  if(file.size>fileLimit){get('status').textContent=message;return}
  const reader=new FileReader()
  reader.onload=()=>{
    const url=String(reader.result??'')
    if(!pattern.test(url)||url.length>urlLimit){get('status').textContent=message;return}
    accept(url)
  }
  reader.readAsDataURL(file)
}
function storeImage(url:string,point?:THREE.Vector3,actorIndex=-1){
  if(playing||preparing)return
  const entry=doc.actors[actorIndex]
  if(entry){
    checkpoint();entry.map=url;selected=actorIndex;rebuild()
    get('status').textContent=`Texture on ${entry.name}`
    showAssetTab('content')
    return
  }
  place({...actor('Platform',+(orbit.target.x+2).toFixed(1),+(orbit.target.z+2).toFixed(1)),color:'#ffffff',name:'Textured surface',map:url,roughness:.85},point)
  showAssetTab('content')
}
function storeAudio(url:string,name:string,point?:THREE.Vector3,actorIndex=-1){
  if(playing||preparing)return
  const entry=doc.actors[actorIndex]
  if(entry){
    checkpoint();entry.audio=url;entry.audioPlayOnStart=true;selected=actorIndex;rebuild()
    get('status').textContent=`Audio on ${entry.name}`
    showAssetTab('content')
    return
  }
  const label=name.replace(/\.[^.]+$/,'').trim().slice(0,80)||'Speaker'
  place({...actor('Sphere',+(orbit.target.x+2).toFixed(1),+(orbit.target.z+2).toFixed(1)),color:'#9fd7ff',name:label,audio:url,audioPlayOnStart:true},point)
  showAssetTab('content')
}
function useContent(item:ContentItem,point?:THREE.Vector3,actorIndex=-1){
  if(playing||preparing)return
  if(item.kind==='prefab'){
    const prefab=doc.prefabs?.find(entry=>entry.id===item.prefabId)
    if(prefab)instancePrefab(prefab,point)
    return
  }
  if(item.kind==='texture'&&item.map){storeImage(item.map,point,actorIndex);return}
  if(item.kind==='audio'&&item.audio){storeAudio(item.audio,item.name,point,actorIndex);return}
  if(!item.asset)return
  const entry:Actor={...actor('Model',+(orbit.target.x+2).toFixed(1),+(orbit.target.z+2).toFixed(1)),color:'#ffffff',name:item.name.slice(0,100)||'Model',asset:item.asset}
  if(item.animation)entry.animation=item.animation
  if(item.loop===false)entry.loop=false
  place(entry,point)
  showAssetTab('content')
}
function viewHit(clientX:number,clientY:number){
  const rect=canvas.getBoundingClientRect(),ray=new THREE.Raycaster()
  ray.setFromCamera(new THREE.Vector2((clientX-rect.left)*2/rect.width-1,1-(clientY-rect.top)*2/rect.height),camera)
  const hit=ray.intersectObjects([world.terrain.mesh,...world.live.filter(item=>item.object.visible).map(item=>item.object)],true)[0]
  if(!hit)return
  let node:THREE.Object3D|null=hit.object,actorIndex=-1
  while(node){
    const index=world.live.findIndex(item=>item.object===node)
    if(index>=0){actorIndex=index;break}
    node=node.parent
  }
  return {point:hit.point.clone(),actorIndex}
}
get('tabPrefabs').onclick=()=>showAssetTab('prefabs')
get('tabContent').onclick=()=>showAssetTab('content')
canvas.ondragover=event=>{
  const types=[...event.dataTransfer?.types??[]]
  const has=(name:string)=>types.some(type=>type.toLowerCase()===name)
  if(has(prefabType)||has(assetType)||has('files')||has('text/plain')){
    event.preventDefault()
    if(event.dataTransfer)event.dataTransfer.dropEffect='copy'
  }
}
canvas.ondrop=event=>{
  event.preventDefault()
  if(playing||preparing||!event.dataTransfer)return
  const hit=viewHit(event.clientX,event.clientY)
  if(!hit){get('status').textContent='Drop onto the ground or an actor';return}
  const source=event.dataTransfer.files[0]
  if(source){void openFile(source,hit.point,hit.actorIndex);return}
  const plain=event.dataTransfer.getData('text/plain')
  const asset=event.dataTransfer.getData(assetType)||(plain.startsWith('strata:')?plain.slice(7):'')
  if(asset!==''&&Number.isInteger(Number(asset))){
    const item=catalog[Number(asset)]
    if(item)useContent(item,hit.point,item.kind==='model'?-1:hit.actorIndex)
    return
  }
  const dropped=event.dataTransfer.getData(prefabType)||(plain.startsWith('prefab:')?plain.slice(7):plain.startsWith('art:')?plain.slice(4):'')
  if(dropped.startsWith('art:')||plain.startsWith('art:')){
    const id=(dropped.startsWith('art:')?dropped:plain).slice(4)
    const art=builtinPrefabs.find(entry=>entry.id===id)
    if(art)place(builtinActor(art),hit.point)
    return
  }
  const kind=dropped as Kind
  if(kinds.includes(kind)&&kind!=='Model')place(actor(kind),hit.point)
}
const sharePanel=get('sharePanel')
get('share').onclick=async()=>{
  let code:string
  try{code=await pack(JSON.stringify(doc))}catch{get('status').textContent='Cannot share this scene. Export JSON instead';return}
  const base=location.origin+location.pathname
  get<HTMLInputElement>('editLink').value=`${base}#scene=${code}`
  get<HTMLInputElement>('playLink').value=`${base}#play&scene=${code}`
  sharePanel.hidden=false
}
get('closeShare').onclick=()=>sharePanel.hidden=true
sharePanel.onclick=event=>{if(event.target===sharePanel)sharePanel.hidden=true}
for(const [id,field] of [['copyEdit','editLink'],['copyPlay','playLink']]){
  get(id).onclick=async()=>{
    const input=get<HTMLInputElement>(field)
    try{await navigator.clipboard.writeText(input.value);get('status').textContent='Link copied'}catch{input.select();get('status').textContent='Press Ctrl+C to copy'}
  }
}
function cards(){
  const host=get('cards')
  host.replaceChildren()
  kinds.forEach((kind:Kind)=>{
    if(kind==='Model')return
    const label=kind==='PlayerStart'?'Player Start':kind
    const src=renderKindThumb(kind,kinds)
    const card=document.createElement('button');card.title=`Add ${label} (primitive)`;card.innerHTML=`<img alt="" draggable="false" data-thumb="1" src="${src}"><span>${label}</span>`
    card.draggable=true
    card.ondragstart=event=>{event.dataTransfer?.setData(prefabType,kind);event.dataTransfer?.setData('text/plain',`prefab:${kind}`)}
    card.onclick=()=>place(actor(kind,+(orbit.target.x+2).toFixed(1),+(orbit.target.z+2).toFixed(1)))
    host.append(card)
  })
  for(const prefab of builtinPrefabs){
    const entry=builtinActor(prefab)
    const thumb=renderModelThumb({...entry,kind:'Model'})??renderKindThumb(prefab.kind,kinds)
    const card=document.createElement('button')
    card.title=`Add ${prefab.label} · CC0 mesh`
    card.innerHTML=`<img alt="" draggable="false" data-thumb="1" src="${thumb}"><span>${prefab.label}</span>`
    card.draggable=true
    card.className='cc0'
    const placeArt=()=>place(builtinActor(prefab,+(orbit.target.x+2).toFixed(1),+(orbit.target.z+2).toFixed(1)))
    card.ondragstart=event=>{event.dataTransfer?.setData(prefabType,`art:${prefab.id}`);event.dataTransfer?.setData('text/plain',`art:${prefab.id}`)}
    card.onclick=placeArt
    host.append(card)
  }
}

const keys=new Set<string>()
let yaw=0,pitch=0,oldGrid=false,started=0,finished=0,banner=0
const showBanner=(html:string,ms=2200)=>{const element=get('banner');element.innerHTML=html;element.hidden=false;refresh();clearTimeout(banner);if(ms)banner=window.setTimeout(()=>element.hidden=true,ms)}
function playActors(){return playing&&runtimeLevel?runtimeLevel.actors:doc.actors}
function canShoot(){return world.pawnKind==='first'&&playActors().some(entry=>entry.visible&&((entry.behaviors??[]).includes('Target')||entry.body?.mode==='dynamic'))}
function playHint(){
  const person=world.pawnKind==='third'?'Third person':'First person'
  return `${person} · WASD move · Space jump · Shift run · Mouse look${canShoot()?' · Click to shoot':''} · R restart · Esc stop`
}
function syncCrosshair(){get('crosshair').classList.toggle('on',playing&&!spectator&&canShoot())}
function refreshEmbedHint(){
  const anchor=playerAnchor(doc.actors)
  const shoot=anchor.pawn!=='third'&&doc.actors.some(entry=>entry.visible&&((entry.behaviors??[]).includes('Target')||entry.body?.mode==='dynamic'))
  const query=params.has('scene')?`scene=${params.get('scene')}`:`template=${params.get('template')??''}`
  get('hint').innerHTML=`${anchor.pawn==='third'?'Third person':'First person'} · WASD · Space · Mouse${shoot?' · Click shoots':''} · R restart · <a href="${location.pathname}#${query}" target="_top">Open in Strata editor ↗</a>`
}
function resetPlayer(){yaw=world.placePlayer(playActors());pitch=0;world.present(yaw,pitch)}
function score(){get('score').textContent=`${world.collected} / ${world.total}`}
world.onEvent=event=>{
  score()
  if(event==='collect')get('hud').classList.add('pulse'),setTimeout(()=>get('hud').classList.remove('pulse'),250)
  if(event==='respawn'){yaw=world.spawnYaw;pitch=0;world.present(yaw,pitch)}
  if(event==='finish'){finished=performance.now();showBanner(`${icon('trophy')}<div><b>Level complete</b><span>${((finished-started)/1000).toFixed(2)}s · press R to run it again</span></div>`,0)}
}
let playBook:Level[]=[]
let runtimeLevel:Level|null=null
let booting=false
function snapshotOpen():Level{
  return cloneLevel({id:openLevelId(doc),name:openLevelName(doc),settings:doc.settings,actors:doc.actors,terrain:doc.terrain,variables:doc.variables,hud:doc.hud})
}
function applyOpen(level:Level){
  const fresh=cloneLevel(level)
  doc.levelId=fresh.id
  doc.levelName=fresh.name
  doc.settings=fresh.settings
  doc.actors=fresh.actors
  if(fresh.terrain)doc.terrain=fresh.terrain
  else delete doc.terrain
  if(fresh.variables)doc.variables=fresh.variables
  else delete doc.variables
  if(fresh.hud)doc.hud=fresh.hud
  else delete doc.hud
  displayTime=doc.settings.time
  selected=-1
  selection=[]
  anchor=-1
  hudFocus=''
}
function levelNameFree(base:string){
  const names=new Set(levelCatalog(doc).map(level=>level.name))
  const trimmed=base.slice(0,60)
  if(!names.has(trimmed))return trimmed
  for(let index=2;index<100;index++){
    const name=`${base} ${index}`.slice(0,60)
    if(!names.has(name))return name
  }
  return `${base}`.slice(0,60)
}
function addLevel(mode:'empty'|'copy'){
  if(playing||levelCatalog(doc).length>=maxLevels){get('status').textContent=playing?'Stop play before editing levels':`Level limit: ${maxLevels}`;return}
  checkpoint()
  const current=snapshotOpen()
  const next=mode==='copy'?cloneLevel(current):cloneLevel({id:'level',name:'Level',settings:defaultSettings(),actors:[{...actor('PlayerStart',0,4,1),name:'Player Start',pawn:'first'}]})
  next.id=makeId(usedLevelIds(doc))
  next.name=levelNameFree(mode==='copy'?`${current.name} copy`:'Level')
  doc.levels=[...(doc.levels??[]).filter(level=>level.id!==current.id),current]
  applyOpen(next)
  rebuild()
  get('status').textContent=`Opened ${next.name}`
}
function openLevel(id:string){
  if(playing||id===openLevelId(doc))return
  const target=doc.levels?.find(level=>level.id===id)
  if(!target)return
  checkpoint()
  const current=snapshotOpen()
  doc.levels=[...(doc.levels??[]).filter(level=>level.id!==id),current]
  applyOpen(target)
  rebuild()
  get('status').textContent=`Opened ${openLevelName(doc)}`
}
function deleteLevel(id:string){
  if(playing||levelCatalog(doc).length<2)return
  checkpoint()
  if(id===openLevelId(doc)){
    const bank=doc.levels
    const fallback=bank?.[0]
    if(!bank||!fallback)return
    doc.levels=bank.slice(1)
    if(!doc.levels.length)delete doc.levels
    applyOpen(fallback)
  }else{
    doc.levels=doc.levels?.filter(level=>level.id!==id)
    if(!doc.levels?.length)delete doc.levels
  }
  rebuild()
  get('status').textContent='Deleted level'
}
async function bootLevel(level:Level,announce=false){
  const generation=++simGeneration
  elapsed=accumulator=0
  started=0
  runtimeLevel=level
  booting=true
  try{
    try{await preparePackagedAssets();await prepareModels(level.actors)}catch{if(generation===simGeneration)get('status').textContent='A model in this level failed to load'}
    if(generation!==simGeneration||!playing)return
    world.useBook(playBook,level.id)
    world.setTerrain(level.terrain)
    world.apply(level.settings)
    displayTime=level.settings.time
    world.load(level.actors,true,spectator)
    world.setQuality(+quality.value)
    if(+quality.value<2)autoQuality=false
    playPerfAt=performance.now()
    world.mountAi()
    get('hud').hidden=spectator||!world.total
    syncHud()
    if(announce&&!spectator&&world.total){
      const targets=level.actors.some(entry=>entry.visible&&entry.behaviors?.includes('Target'))
      showBanner(`${icon('coins')}<div><b>Clear all ${world.total}</b><span>${targets?'Click targets. ':''}Click the view to capture the mouse</span></div>`)
    }
    if(!spectator)resetPlayer()
    else world.showSpectatorPawn(playActors())
    if(generation===simGeneration)syncGltfStatus(level)
    syncCrosshair()
    get('status').textContent='Loading physics…'
    try{
      const simulation=await world.createSimulation(!spectator)
      if(generation!==simGeneration||!playing){simulation.dispose();return}
      world.simulation?.dispose()
      world.simulation=simulation
      if(!spectator)resetPlayer()
      syncCrosshair()
      const errors=world.startScripts(keys,!spectator)
      if(generation!==simGeneration||!playing)return
      if(!spectator&&!embed)get('hint').textContent=playHint()
      if(embed)refreshEmbedHint()
      if(errors.length)get('status').textContent=errors[0]
      else get('status').textContent=spectator?'Simulating':`Playing ${level.name}`
      started=performance.now();finished=0;score();syncHud()
    }catch{
      if(generation!==simGeneration)return
      get('status').textContent='Physics failed to load. Reload to play.'
      setPlaying(false)
    }
  }finally{if(generation===simGeneration)booting=false}
}
async function resetSimulation(announce=false){
  const level=runtimeLevel??playBook.find(item=>item.id===openLevelId(doc))??playBook[0]
  if(level)await bootLevel(level,announce)
}
function pause(value:boolean){
  paused=value;get('pause').textContent=paused?'Resume':'Pause';get<HTMLButtonElement>('step').disabled=!paused
}
const touchProbe=new THREE.Vector3()
let touchMoveId:number|null=null, touchLookId:number|null=null
const touchMoveCenter={x:0,y:0}
function touchControlsActive(){return playing&&!spectator&&(matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>0)}
function syncTouchUi(){
  const on=touchControlsActive()
  const layer=get('touch')
  layer.hidden=!on
  layer.setAttribute('aria-hidden',on?'false':'true')
}
function steerMoveStick(dx:number,dy:number){
  for(const key of ['w','a','s','d'] as const)keys.delete(key)
  if(Math.hypot(dx,dy)<.18)return
  if(dy<-.22)keys.add('w')
  if(dy>.22)keys.add('s')
  if(dx<-.22)keys.add('a')
  if(dx>.22)keys.add('d')
}
function setPlaying(next:boolean,simulate=false){
  if(gizmo.dragging||next===playing||preparing)return
  if(blueprintOpen())closeBlueprint()
  if(brush.active)sculpt(false)
  if(!next){simGeneration++;booting=false}
  spectator=next&&simulate;pause(false);get('transport').hidden=!spectator
  playing=next;document.body.classList.toggle('playing',playing);keys.clear();orbit.enabled=!playing||spectator
  get('play').innerHTML=playing?`${icon('square')}Stop`:`${icon('play')}Play`
  if(!embed)get('hint').textContent=playing?'Starting play…':editHint()
  get('banner').hidden=true
  if(playing){
    get('crosshair').classList.remove('on','hit')
    primeAudio()
    releasePivot();orbit.saveState();gizmo.detach();gizmo.getHelper().visible=false;world.outline.selectedObjects=[];oldGrid=grid.visible;grid.visible=false
    if(spectator)get('hint').textContent='Simulation · Orbit to inspect · R restart · Esc discard'
    else{camera.fov=70;camera.updateProjectionMatrix()}
    playBook=projectLevels(doc)
    runtimeLevel=playBook.find(item=>item.id===openLevelId(doc))??playBook[0]??null
    if(runtimeLevel)world.useBook(playBook,runtimeLevel.id)
    syncHud()
    void resetSimulation(true)
    syncTouchUi()
  }else{
    world.setHeroStill(false)
    world.setValleyStillCapture(false)
    const heroDome=scene.getObjectByName('heroSkyDome')
    if(heroDome)heroDome.visible=false
    if(world.look?.water){
      delete world.look.water.userData.strataCapture
      world.look.water.visible=true
    }
    gizmo.getHelper().visible=true
    gizmo.getHelper().layers.set(0)
    playBook=[]
    runtimeLevel=null
    e2eKeys=null
    delete get('view').dataset.play
    delete get('view').dataset.enemy
    delete get('view').dataset.gltfAssets
    delete get('view').dataset.gltfReady
  touchMoveId=touchLookId=null
  for(const key of ['w','a','s','d'] as const)keys.delete(key)
    clearPrint()
    if(document.pointerLockElement)document.exitPointerLock()
    camera.fov=48;camera.updateProjectionMatrix();grid.visible=oldGrid;orbit.reset();rebuild();syncCrosshair()
  }
  syncNavigation()
  syncTouchUi()
  refresh()
}
get('play').onclick=()=>setPlaying(!playing)
const touchMove=get('touchMove'), touchLook=get('touchLook')
touchMove.onpointerdown=event=>{
  if(!touchControlsActive())return
  event.preventDefault()
  touchMoveId=event.pointerId
  touchMove.setPointerCapture(event.pointerId)
  const rect=touchMove.getBoundingClientRect()
  touchMoveCenter.x=rect.left+rect.width/2
  touchMoveCenter.y=rect.top+rect.height/2
  steerMoveStick(event.clientX-touchMoveCenter.x,event.clientY-touchMoveCenter.y)
}
touchMove.onpointermove=event=>{
  if(touchMoveId!==event.pointerId)return
  steerMoveStick(event.clientX-touchMoveCenter.x,event.clientY-touchMoveCenter.y)
}
const finishMoveStick=(event:PointerEvent)=>{
  if(touchMoveId!==event.pointerId)return
  touchMoveId=null
  try{touchMove.releasePointerCapture(event.pointerId)}catch{/* cancelled */}
  steerMoveStick(0,0)
}
touchMove.onpointerup=finishMoveStick
touchMove.onpointercancel=finishMoveStick
touchLook.onpointerdown=event=>{
  if(!touchControlsActive())return
  event.preventDefault()
  touchLookId=event.pointerId
  touchLook.setPointerCapture(event.pointerId)
}
touchLook.onpointermove=event=>{
  if(touchLookId!==event.pointerId||!event.buttons)return
  yaw-=event.movementX*.0032
  pitch=THREE.MathUtils.clamp(pitch-event.movementY*.0032,-1.5,1.5)
}
const finishLook=(event:PointerEvent)=>{
  if(touchLookId!==event.pointerId)return
  touchLookId=null
  try{touchLook.releasePointerCapture(event.pointerId)}catch{/* cancelled */}
}
touchLook.onpointerup=finishLook
touchLook.onpointercancel=finishLook
get('simulate').onclick=()=>setPlaying(true,true)
get('pause').onclick=()=>pause(!paused)
get('step').onclick=()=>{if(spectator&&paused)tick()}
get('bake').onclick=()=>{
  if(!spectator)return
  const bodies=world.live.filter(actor=>world.simulation?.bodies.get(actor)?.isDynamic()&&actor.object.position.y> -10)
  if(bodies.length&&runtimeLevel&&runtimeLevel.id===openLevelId(doc)){
    checkpoint()
    const byId=new Map(doc.actors.flatMap(entry=>entry.id?[[entry.id,entry] as const]:[]))
    for(const {entry,object} of bodies){
      const target=entry.id?byId.get(entry.id):undefined
      if(!target)continue
      target.position=object.position.toArray();target.rotation=[object.rotation.x,object.rotation.y,object.rotation.z]
    }
  }
  setPlaying(false);get('status').textContent=`Kept ${bodies.length} simulated transforms`
}
let start:THREE.Vector2|null=null
let marquee:{x:number,y:number,additive:boolean}|null=null
function hideMarquee(){get('marquee').hidden=true;marquee=null}
function paintMarquee(x0:number,y0:number,x1:number,y1:number){
  const host=get('view').getBoundingClientRect(),box=get('marquee')
  box.hidden=false
  box.style.left=`${Math.min(x0,x1)-host.left}px`
  box.style.top=`${Math.min(y0,y1)-host.top}px`
  box.style.width=`${Math.abs(x1-x0)}px`
  box.style.height=`${Math.abs(y1-y0)}px`
}
function actorsInRect(x0:number,y0:number,x1:number,y1:number){
  const host=canvas.getBoundingClientRect()
  const left=Math.min(x0,x1),right=Math.max(x0,x1),top=Math.min(y0,y1),bottom=Math.max(y0,y1)
  const found:number[]=[],bounds=new THREE.Box3(),corner=new THREE.Vector3()
  for(let index=0;index<doc.actors.length;index++){
    const object=world.live[index]?.object
    if(!object?.visible||!doc.actors[index].visible)continue
    bounds.setFromObject(object)
    if(bounds.isEmpty())continue
    let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity,seen=0
    const project=(x:number,y:number,z:number)=>{
      corner.set(x,y,z).project(camera)
      if(corner.z<-1||corner.z>1)return
      const sx=(corner.x*.5+.5)*host.width+host.left,sy=(-corner.y*.5+.5)*host.height+host.top
      minX=Math.min(minX,sx);maxX=Math.max(maxX,sx);minY=Math.min(minY,sy);maxY=Math.max(maxY,sy);seen++
    }
    for(const x of [bounds.min.x,bounds.max.x])for(const y of [bounds.min.y,bounds.max.y])for(const z of [bounds.min.z,bounds.max.z])project(x,y,z)
    bounds.getCenter(corner);project(corner.x,corner.y,corner.z)
    if(!seen||maxX<left||minX>right||maxY<top||minY>bottom)continue
    found.push(index)
  }
  return found
}
function pickActor(clientX:number,clientY:number){
  const rect=canvas.getBoundingClientRect(),ray=new THREE.Raycaster()
  ray.setFromCamera(new THREE.Vector2((clientX-rect.left)/rect.width*2-1,1-(clientY-rect.top)/rect.height*2),camera)
  let node:THREE.Object3D|null=ray.intersectObjects(world.live.filter(item=>item.object.visible).map(item=>item.object),true)[0]?.object??null
  while(node){
    const index=world.live.findIndex(item=>item.object===node)
    if(index>=0)return index
    node=node.parent
  }
  return -1
}
function capturePointer(event:PointerEvent){
  try{canvas.setPointerCapture(event.pointerId)}catch{/* pointer lock and lost pointers reject capture */}
}
canvas.onpointerdown=event=>{
  if(brush.active)return
  if(playing){
    if(spectator)return
    const locked=document.pointerLockElement===canvas
    if(event.button===0&&locked){
      const shot=world.shoot()
      if(shot.result!=='miss'){
        const mark=get('crosshair')
        mark.classList.add('hit')
        window.setTimeout(()=>mark.classList.remove('hit'),140)
        get('status').textContent=shot.result==='target'?`Hit ${shot.name}`:`Pushed ${shot.name}`
      }
    }else if(!locked)canvas.requestPointerLock?.()?.catch(()=>{})
    capturePointer(event)
    return
  }
  start=gizmo.axis||event.button!==0?null:new THREE.Vector2(event.clientX,event.clientY)
  if(start&&mode!=='select'&&(event.shiftKey||event.altKey))orbit.enabled=false
}
canvas.onpointermove=event=>{
  if(playing&&!spectator&&document.pointerLockElement===canvas){yaw-=event.movementX*.0032;pitch=THREE.MathUtils.clamp(pitch-event.movementY*.0032,-1.5,1.5);return}
  if(!start||playing||brush.active||gizmo.dragging)return
  if(start.distanceTo(new THREE.Vector2(event.clientX,event.clientY))<6)return
  if(mode!=='select'&&!event.shiftKey&&!event.altKey)return
  if(!marquee){
    marquee={x:start.x,y:start.y,additive:event.shiftKey||event.ctrlKey||event.metaKey||event.altKey}
    capturePointer(event)
  }
  paintMarquee(start.x,start.y,event.clientX,event.clientY)
}
canvas.onpointerup=event=>{
  const origin=start,box=marquee
  start=null
  hideMarquee()
  if(!gizmo.dragging&&(!playing||spectator))orbit.enabled=!playing||spectator
  if(playing||brush.active||!origin)return
  if(box){
    const hits=actorsInRect(origin.x,origin.y,event.clientX,event.clientY)
    if(box.additive){selection=[...new Set([...selection,...hits])];selected=hits.at(-1)??selected}
    else{selection=hits;selected=hits.at(-1)??-1}
    anchor=selected
    showSelection()
    get('status').textContent=hits.length?`Selected ${hits.length} actor${hits.length===1?'':'s'}`:'Selection cleared'
    return
  }
  if(origin.distanceTo(new THREE.Vector2(event.clientX,event.clientY))>4)return
  const index=pickActor(event.clientX,event.clientY)
  if(event.shiftKey&&(event.ctrlKey||event.metaKey)&&index>=0)choose(index,'add-range')
  else if(event.shiftKey&&index>=0)choose(index,'range')
  else if((event.ctrlKey||event.metaKey)&&index>=0)choose(index,'toggle')
  else choose(index)
}
canvas.ondblclick=()=>{if(!playing&&selection.length)get('focus').click()}
window.onkeydown=event=>{
  if(preparing||brush.drawing)return
  if(blueprintOpen()){
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='s'){event.preventDefault();get('save').click()}
    return
  }
  if(event.target instanceof HTMLInputElement||event.target instanceof HTMLTextAreaElement||event.target instanceof HTMLSelectElement||gizmo.dragging)return
  const key=event.key.toLowerCase()
  if(!playing&&key==='end'&&!event.repeat){event.preventDefault();get('ground')?.click();return}
  if(playing){
    if(key===' '||key.startsWith('arrow'))event.preventDefault()
    keys.add(key)
    if(!event.repeat&&key==='r'){void resetSimulation();get('banner').hidden=true}
    if(!event.repeat&&!embed&&(key==='escape'||key==='p'))setPlaying(false)
    return
  }
  if(!event.altKey&&!event.repeat&&/^Digit[1-9]$/.test(event.code)){
    const slot=Number(event.code.slice(5))-1
    if((event.ctrlKey||event.metaKey)&&!event.shiftKey){event.preventDefault();saveBookmark(slot);return}
    if(!event.ctrlKey&&!event.metaKey&&!event.shiftKey){event.preventDefault();recallBookmark(slot);return}
  }
  if(event.ctrlKey||event.metaKey){
    const command:Record<string,()=>void>={
      s:()=>get('save').click(),
      z:()=>get(event.shiftKey?'redo':'undo').click(),
      y:()=>get('redo').click(),
      d:()=>duplicate(),
      c:()=>copySelection(),
      v:()=>paste(),
    }
    const action=command[key]
    if(!action)return
    event.preventDefault()
    if(!event.repeat)action()
    return
  }
  if(key==='delete'||key==='backspace'){
    event.preventDefault()
    if(!event.repeat)remove()
    return
  }
  const shortcuts:Record<string,string>={q:'select',w:'translate',e:'rotate',r:'scale',x:'space',f:'focus',g:'snap',t:'sculpt',p:'play',tab:'expand',escape:brush.active?'sculpt':'world'}
  if(shortcuts[key]){event.preventDefault();if(!event.repeat)get(shortcuts[key])?.click()}
}
window.onkeyup=event=>{
  const key=event.key.toLowerCase()
  if(e2eKeys?.includes(key))return
  keys.delete(key)
}
window.onblur=()=>{
  if(e2eKeys){
    keys.clear()
    for(const key of e2eKeys)keys.add(key)
    return
  }
  keys.clear()
}

if(embed){
  document.body.classList.add('embed')
  get('start').hidden=false
  get('start').onclick=()=>{get('start').hidden=true;setPlaying(true);canvas.requestPointerLock?.()?.catch?.(()=>{})}
  refreshEmbedHint()
}
const quality=get<HTMLSelectElement>('quality')
let autoQuality=true
quality.onchange=()=>{autoQuality=false;world.setQuality(+quality.value);get('status').textContent=`Render quality: ${quality.selectedOptions[0].text}`}
if(world.software){world.setQuality(0);quality.value='0';get('status').textContent='Software GPU detected: Low quality'}
function commandActions():CommandAction[]{
  const actions:CommandAction[]=[
    {id:'play',title:'Play / Stop',group:'Editor',run:()=>get('play').click()},
    {id:'save',title:'Save scene',group:'Editor',run:()=>get('save').click()},
    {id:'undo',title:'Undo',group:'Editor',run:()=>get('undo').click()},
    {id:'redo',title:'Redo',group:'Editor',run:()=>get('redo').click()},
    {id:'frame',title:'Frame selection',group:'View',run:()=>get('focus').click()},
    {id:'wireframe',title:'Viewport: Wireframe',group:'View',run:()=>{const select=get<HTMLSelectElement>('viewShading');select.value='wireframe';select.dispatchEvent(new Event('change'))}},
    {id:'palette-assets',title:'Show asset browser',group:'Panels',run:()=>{document.body.classList.remove('collapsed');showAssetTab('prefabs')}},
  ]
  doc.actors.forEach((entry,index)=>{
    actions.push({id:`actor-${index}`,title:`Select ${entry.name}`,group:'Actors',run:()=>{selected=index;selection=[index];anchor=index;showSelection()}})
  })
  kinds.forEach(kind=>{
    if(kind==='Model')return
    const label=kind==='PlayerStart'?'Player Start':kind
    actions.push({id:`spawn-${kind}`,title:`Add ${label}`,group:'Actors',run:()=>place(actor(kind,+(orbit.target.x+2).toFixed(1),+(orbit.target.z+2).toFixed(1)))})
  })
  return actions
}
const chrome=embed?null:mountEditorChrome({
  main:get('canvas').closest('main')!,
  view:get('view'),
  orbit,
  perspective:camera,
  ortho:orthoCam,
  scene,
  setPassCamera:cam=>world.setPassCamera(cam),
  getCommands:commandActions,
})
const shared=params.get('scene')
void prepareScene(async()=>{
  const raw=shared?await unpack(shared):params.has('template')?null:localStorage.getItem(storageKey)
  if(raw){
    doc=await decode(raw);saved=shared?'':JSON.stringify(doc);displayTime=doc.settings.time
  }
  get('status').textContent=shared?'Shared scene loaded':world.software?'Software GPU detected: Low quality':'Ready'
},shared?'Could not read shared scene':'Local scene unavailable').then(async()=>{
  try{
    await preparePackagedAssets()
    if(doc.settings.ibl)await prepareValleyPbr()
    await prepareModels(doc.actors)
    syncGltfStatus(doc)
    cards()
    rebuild()
    if(embed)refreshEmbedHint()
    get('status').textContent=shared?'Shared scene loaded':world.software?'Software GPU detected: Low quality':'Ready'
    if(doc.name!=='Stress Grid (2000)'){
      const warmCatalog=()=>void prepareCatalogAssets().then(()=>cards()).catch(()=>{})
      if(typeof requestIdleCallback==='function')requestIdleCallback(warmCatalog,{timeout:8000})
      else setTimeout(warmCatalog,1200)
    }
  }catch{get('status').textContent='CC0 assets failed to load'}
})
let last=performance.now(),sample=last,frames=0,slow=0,lastFrameMs=0
const forward=new THREE.Vector3(),up=new THREE.Vector3(0,1,0)
function publishPlayProbes(){
  if(spectator||!playing)return
  const eye=world.eye
  const view=get('view')
  view.dataset.play=`${eye.x.toFixed(3)},${eye.y.toFixed(3)},${eye.z.toFixed(3)},${yaw.toFixed(4)},${pitch.toFixed(4)}`
  if(world.envKeyPublic)view.dataset.env=world.envKeyPublic
  if(world.settings.dof)view.dataset.dof=world.dofFocusPublic.toFixed(3)
  const enemy=world.live.find(actor=>actor.entry.kind==='Enemy'&&!actor.destroyed&&actor.entry.visible)
  if(enemy){
    enemy.object.getWorldPosition(touchProbe)
    view.dataset.enemy=`${touchProbe.x.toFixed(3)},${touchProbe.y.toFixed(3)},${touchProbe.z.toFixed(3)}`
  }else delete view.dataset.enemy
  const pawnState=world.pawnAnimState()
  if(pawnState)view.dataset.pawnAnim=pawnState
  else delete view.dataset.pawnAnim
}
/** Deterministic play steps for e2e (fixed 1/60 s per call). */
function advancePlayFrames(count:number){
  if(!playing||booting||!world.simulation)return 0
  let ran=0
  for(let index=0;index<count;index++){
    const swap=tick()
    if(swap){void bootLevel(swap);break}
    ran++
  }
  if(!spectator)world.present(yaw,pitch)
  publishPlayProbes()
  return ran
}
let e2eKeys:string[]|null=null
function tick(){
  if(booting||!world.simulation)return
  if(e2eKeys){
    keys.clear()
    for(const key of e2eKeys)keys.add(key)
  }
  elapsed+=1/60
  const speed=keys.has('shift')?1.7:1
  const moving=keys.has('w')||keys.has('a')||keys.has('s')||keys.has('d')||keys.has('arrowup')||keys.has('arrowdown')||keys.has('arrowleft')||keys.has('arrowright')
  const horizSpeed=moving?5.2*speed:0
  forward.set(+(keys.has('d')||keys.has('arrowright'))-+(keys.has('a')||keys.has('arrowleft')),0,+(keys.has('s')||keys.has('arrowdown'))-+(keys.has('w')||keys.has('arrowup'))).normalize().multiplyScalar(5.2*speed/60)
  world.animate(elapsed,1/60)
  world.updatePawnMotion(1/60,horizSpeed,keys.has('shift'))
  const problem=world.runScripts(elapsed,1/60)
  if(problem)get('status').textContent=problem
  world.step(forward.applyAxisAngle(up,yaw),keys.has(' '),spectator)
  world.tickAi(1/60,spectator?null:{x:world.eye.x,y:world.eye.y-.9,z:world.eye.z})
  world.pulseCaught(1/60)
  hudLayer.values(name=>world.vars.get(name))
  return world.pullLevel()
}
renderer.setAnimationLoop(now=>{
  const seconds=paused?0:THREE.MathUtils.clamp((now-last)/1000,0,.1)
  if(brush.drawing)brush.paint(seconds)
  const sky=playing&&runtimeLevel?runtimeLevel.settings:doc.settings
  if(sky.cycle&&seconds>0&&!(document.activeElement instanceof HTMLInputElement&&document.activeElement.id==='time')){
    displayTime=(displayTime+seconds*.25)%24
    sky.time=displayTime
    if(!playing||(runtimeLevel&&openLevelId(doc)===runtimeLevel.id))doc.settings.time=displayTime
    world.apply({...sky,time:displayTime})
    if(!playing&&selected<0){
      const input=document.getElementById('time') as HTMLInputElement|null
      const out=document.getElementById('timeOut')
      if(input)input.value=String(displayTime)
      if(out){
        const hours=Math.floor(displayTime)%24, minutes=Math.floor(displayTime%1*60)
        out.textContent=`${String(hours).padStart(2,'0')}:${String(minutes).padStart(2,'0')}`
      }
    }
    if(!playing)get('dirty').textContent=' •'
  }
  if(playing){
    accumulator+=seconds
    let next:Level|undefined
    while(accumulator>=1/60&&!next){next=tick();accumulator-=1/60}
    if(next)void bootLevel(next)
    if(spectator)orbit.update()
    else world.present(yaw,pitch)
    if(!spectator)publishPlayProbes()
    if(world.total&&started&&!finished)get('clock').textContent=((now-started)/1000).toFixed(1)+'s'
    score()
  }else orbit.update()
  lastFrameMs=seconds*1000
  last=now;frames++
  chrome?.beforeRender()
  world.render(now/1000)
  if(world.envKeyPublic)get('view').dataset.env=world.envKeyPublic
  if(doc.settings.ibl?.includes('valley_sky')){
    get('view').dataset.valleySkyR=String(world.skySample.r)
    get('view').dataset.valleySkyG=String(world.skySample.g)
    get('view').dataset.valleySkyB=String(world.skySample.b)
  }
  chrome?.updateStats({ms:lastFrameMs||16,draws:renderer.info.render.calls,tris:renderer.info.render.triangles})
  if(now-sample>700){
    const rate=frames*1000/(now-sample)
    get('fps').textContent=Math.round(rate)+' FPS';frames=0;sample=now
    const view=get('view')
    view.dataset.perfFps=String(Math.round(rate))
    view.dataset.perfInst=String(world.perf.instances)
    view.dataset.perfCull=String(world.perf.frustumCulled)
    view.dataset.perfDraws=String(renderer.info.render.calls)
    view.dataset.perfTris=String(renderer.info.render.triangles)
    view.dataset.perfTex=String(renderer.info.memory.textures)
    view.dataset.perfGeom=String(renderer.info.memory.geometries)
    view.dataset.perfPrograms=String((renderer.info as {programs?:{length:number}}).programs?.length ?? 0)
    view.dataset.perfMs=String(lastFrameMs.toFixed(1))
    view.dataset.perfQuality=String(world.quality)
    view.dataset.perfAt=String(Math.round(now))
    slow=rate<28?slow+1:0
    if(autoQuality&&slow>=3&&now>playPerfAt+12000&&now>4000&&world.quality>0&&document.visibilityState==='visible'){slow=0;world.setQuality(world.quality-1);quality.value=String(world.quality);get('status').textContent='Lowered render quality to keep the frame rate up'}
    get('stats').textContent=`${lastFrameMs.toFixed(1)} ms · ${renderer.info.render.calls} draws · ${(renderer.info.render.triangles/1000).toFixed(0)}k tris`
  }
})

function stageValleyMarketingShot(shot:ValleyShotConfig){
  autoQuality=false
  gizmo.detach()
  gizmo.getHelper().visible=false
  gizmo.getHelper().layers.set(31)
  world.setHeroStill(false)
  world.setValleyStillCapture(false)
  const heroDome=scene.getObjectByName('heroSkyDome')
  if(heroDome)heroDome.visible=false
  world.look?.setPlayLean(false)
  if(world.look?.water){
    if(shot.showWater){
      delete world.look.water.userData.strataCapture
      world.look.water.visible=true
    }else{
      world.look.water.userData.strataCapture=true
      world.look.water.visible=false
    }
  }
  world.setQuality(2)
  quality.value='2'
  for(const live of world.live)live.object.userData.captureHidden=false
  const pier=world.live.find(actor=>actor.entry.name.startsWith('Pier deck'))
  const deckTop=pier?new THREE.Box3().setFromObject(pier.object).max.y:2.45
  const {pawnX,pawnZ,pawnYaw}=shot
  if(!world.pawn)world.stageMarketingPawn(doc.actors,pawnX,deckTop,pawnZ,pawnYaw)
  if(world.pawn){
    world.pawn.visible=true
    world.pawn.rotation.set(0,pawnYaw,0)
    const gaze=new THREE.Vector3(shot.target[0],deckTop+(shot.targetDeckY??.86),shot.target[2])
    posePawnIdle(world.pawn,PAWN_MARKETING_IDLE_TIME,gaze)
    world.pawn.userData.marketingPose={time:PAWN_MARKETING_IDLE_TIME,gaze:gaze.clone()}
    const shadow=world.pawn.getObjectByName('pawnContactShadow')
    if(shadow)shadow.visible=false
    world.pawn.position.set(pawnX,deckTop,pawnZ)
    world.pawn.updateMatrixWorld(true)
    const posed=new THREE.Box3().setFromObject(world.pawn)
    world.pawn.position.y+=deckTop-posed.min.y
    if(shadow)shadow.visible=true
  }
  camera.fov=shot.fov
  camera.near=.08
  camera.far=2400
  camera.updateProjectionMatrix()
  if(shot.worldSpaceCamera){
    camera.position.set(shot.camera[0],shot.camera[1],shot.camera[2])
    orbit.target.set(shot.target[0],shot.target[1],shot.target[2])
  }else{
    camera.position.set(shot.camera[0],deckTop+(shot.cameraDeckY??1.28),shot.camera[2])
    orbit.target.set(shot.target[0],deckTop+(shot.targetDeckY??.86),shot.target[2])
  }
  orbit.enableDamping=false
  orbit.update()
  const focus=new THREE.Vector3(pawnX,deckTop,pawnZ)
  world.setHeroLights(focus,true,shot.showWater?{rim:.92,fill:.18}:{rim:.62,fill:.12})
  world.stars.visible=false
  const base=playing&&runtimeLevel?runtimeLevel.settings:doc.settings
  const heroSettings=normalizeSettings({
    ...base,
    time:shot.time??17.34,
    fog:shot.fog??base.fog,
    bloom:shot.bloom??.12,
    ssao:false,
    exposure:shot.exposure??.95,
    shadows:shot.shadows??3,
    grade:shot.grade??true,
    temperature:shot.temperature??base.temperature,
    saturation:shot.saturation??base.saturation,
    contrast:shot.contrast??base.contrast,
    vignette:true,
  })
  world.apply(heroSettings)
  world.setValleyStillCapture(true)
  world.orientGoldenHourSun(camera,orbit.target)
  world.rebuildEnvironment()
  if(world.pawn){
    const gaze=new THREE.Vector3(shot.target[0],deckTop+(shot.targetDeckY??.86),shot.target[2])
    posePawnIdle(world.pawn,PAWN_MARKETING_IDLE_TIME,gaze)
  }
  for(const actor of world.live){
    if(actor.entry.kind==='Lamp'||actor.entry.kind==='Coin'||actor.entry.kind==='Emitter'||actor.entry.kind==='Pad'||actor.entry.kind==='PlayerStart'||actor.entry.kind==='Waypoint'||actor.entry.kind==='Enemy'||actor.entry.kind==='Sphere'){
      actor.object.userData.captureHidden=true
      actor.object.visible=false
    }
  }
}

;(window as Window & {
  __strataTerrainHit?:()=>{x:number,y:number}|null
  __strataE2e?:{
    playReady:()=>boolean
    restartPlay:()=>Promise<boolean>
    advancePlay:(frames:number)=>number
    setPlayKeys:(keys:string[])=>void
    setPlayLook:(nextYaw:number|null,nextPitch:number)=>void
    playTicks:()=>number
    playDebug:()=>{eye:[number,number,number],pawn:[number,number,number]|null,pawnYaw:number|null,yaw:number,pitch:number,contacts:unknown}
    poseSpectatorPawn:(x:number,y:number,z:number,yaw:number)=>void
    pawnMaterialReport:()=>{mesh:string,name:string,color:string,map:string|null,w:number,h:number,metalness?:number,roughness?:number,ymin?:number,ymax?:number}[]
    stageValleyHero:()=>void
    stageValleyWide:()=>void
    lockQuality:()=>void
    prepareValleyCapture:()=>void
    hideCaptureMarkers:()=>void
    hidePlayChrome:()=>void
    heroDebug:()=>{camera:[number,number,number],target:[number,number,number],fov:number,pawn:[number,number,number]|null,deck:number,pawnSize:[number,number,number]|null}
    valleyBackdropReport:()=>{ok:boolean,meshes:number,tris:number,sky:boolean,hit:boolean,hitDist:number}
    valleySceneDiag:()=>Record<string,unknown>
    valleyMeshAudit:()=>Record<string,unknown>
    valleySkySample:()=>{r:number,g:number,b:number}
    valleyMountainFrustum:()=>{rings:number,islands:number,inFrustum:number}
    valleyTopRay:()=>{name:string,dist:number,material:string}|null
  }
}).__strataE2e={
  playReady:()=>playing&&!booting&&!!world.simulation,
  restartPlay:async()=>{
    paused=true
    await resetSimulation(false)
    paused=false
    return playing&&!booting&&!!world.simulation
  },
  advancePlay:advancePlayFrames,
  setPlayKeys:list=>{
    e2eKeys=list.length?list.map(key=>key.toLowerCase()):null
    keys.clear()
    for(const key of e2eKeys??[])keys.add(key)
  },
  setPlayLook:(nextYaw,nextPitch)=>{
    if(nextYaw!==null)yaw=nextYaw
    pitch=nextPitch
    world.present(yaw,pitch)
    publishPlayProbes()
  },
  playTicks:()=>Math.floor(elapsed*60),
  playDebug:()=>{
    const sim=world.simulation as {contactReport?:()=>unknown}|undefined
    return {
      eye:[world.eye.x,world.eye.y,world.eye.z],
      pawn:world.pawn?[world.pawn.position.x,world.pawn.position.y,world.pawn.position.z]:null,
      pawnYaw:world.pawn?world.pawn.rotation.y:null,
      yaw,pitch,
      contacts:sim?.contactReport?.()??null,
    }
  },
  poseSpectatorPawn:(x,y,z,yaw)=>{
    if(!world.pawn)return
    world.pawn.position.set(x,y,z)
    world.pawn.rotation.set(0,yaw,0)
  },
  pawnMaterialReport:()=>{
    const rows:{mesh:string,name:string,color:string,map:string|null,w:number,h:number,metalness?:number,roughness?:number,ymin?:number,ymax?:number}[]=[]
  if(!world.pawn)return rows
  world.pawn.traverse(node=>{
    if(!(node instanceof THREE.Mesh))return
    const mats=Array.isArray(node.material)?node.material:[node.material]
    for(const mat of mats){
      if(!(mat instanceof THREE.MeshStandardMaterial))continue
      const map=mat.map
      const image=map?.image as HTMLImageElement|{width:number;height:number}|undefined
      const w=image&&'naturalWidth' in image?image.naturalWidth:image?.width??0
      const h=image&&'naturalHeight' in image?image.naturalHeight:image?.height??0
      const box=new THREE.Box3().setFromObject(node)
      rows.push({mesh:node.name||node.type,name:mat.name,color:mat.color.getHexString(),map:map?.name||map?.uuid||null,w,h,metalness:mat.metalness,roughness:mat.roughness,ymin:box.min.y,ymax:box.max.y})
    }
  })
    return rows
  },
  stageValleyHero:()=>stageValleyMarketingShot(valleyHeroShot),
  stageValleyWide:()=>stageValleyMarketingShot(valleyWideShot),
  lockQuality:()=>{
    autoQuality=false
    world.setQuality(2)
    quality.value='2'
  },
  prepareValleyCapture:()=>{
    autoQuality=false
    world.look?.setPlayLean(true)
    world.setQuality(2)
    quality.value='2'
  },
  hidePlayChrome:()=>{
    gizmo.detach()
    gizmo.getHelper().visible=false
    document.querySelector('#hint')?.setAttribute('hidden','')
    document.querySelector('#fps')?.setAttribute('hidden','')
    document.querySelector('#hud')?.setAttribute('hidden','')
    const hud=document.querySelector('#gameHud') as HTMLElement|null
    if(hud)hud.style.visibility='hidden'
  },
  hideCaptureMarkers:()=>{
    for(const actor of world.live){
      if(actor.entry.kind==='PlayerStart'||actor.entry.kind==='Waypoint'||actor.entry.kind==='Spawn'||actor.entry.kind==='Enemy'||actor.entry.kind==='Lamp'||actor.entry.kind==='Coin'||actor.entry.kind==='Emitter'||actor.entry.kind==='Pad'||actor.entry.kind==='Sphere'){
        actor.object.userData.captureHidden=true
        actor.object.visible=false
      }
    }
    if(world.pawn)world.pawn.visible=true
  },
  valleySkySample:()=>({...world.skySample}),
  valleyTopRay:()=>{
    const ndc=new THREE.Vector2(0,0.92)
    const ray=new THREE.Raycaster()
    ray.setFromCamera(ndc,camera)
    ray.layers.enable(1)
    ray.layers.enable(2)
    const hits=ray.intersectObjects(scene.children,true).filter(hit=>hit.object!==world.sky&&hit.object!==world.stars)
    const hit=hits[0]
    if(!hit)return null
    const mesh=hit.object as THREE.Mesh
    const raw=mesh.material
    const mat=Array.isArray(raw)?raw[0]:raw
    return {name:hit.object.name||hit.object.type,dist:hit.distance,material:mat?.type??'unknown'}
  },
  valleyMountainFrustum:()=>{
    const group=scene.getObjectByName('valleyBackdrop')
    if(!group)return {rings:0,islands:0,inFrustum:0}
    const frustum=new THREE.Frustum()
    const proj=new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    frustum.setFromProjectionMatrix(proj)
    const box=new THREE.Box3(), world=new THREE.Box3()
    let rings=0,islands=0,inFrustum=0
    group.traverse(node=>{
      if(!(node instanceof THREE.Mesh))return
      world.setFromObject(node)
      const far=world.max.distanceTo(camera.position)
      if(far<70)islands++
      else rings++
      if(frustum.intersectsBox(world))inFrustum++
    })
    return {rings,islands,inFrustum}
  },
  valleyMeshAudit:()=>{
    const frustum=new THREE.Frustum()
    const proj=new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    frustum.setFromProjectionMatrix(proj)
    const rows:Record<string,unknown>[]=[]
    scene.traverse(node=>{
      if(!(node instanceof THREE.Mesh))return
      const worldBox=new THREE.Box3().setFromObject(node)
      const mat=Array.isArray(node.material)?node.material[0]:node.material
      rows.push({
        name:node.name||node.parent?.name||node.type,
        material:mat?.type??'unknown',
        visible:node.visible,
        layer:node.layers.mask,
        inFrustum:frustum.intersectsBox(worldBox),
        box:{min:worldBox.min.toArray(),max:worldBox.max.toArray()},
      })
    })
    const fog=scene.fog
    return {
      meshes:rows,
      scene:{
        background:scene.background?((scene.background as THREE.Texture).isTexture?'texture':'color'):null,
        backgroundIntensity:scene.backgroundIntensity,
        environment:!!scene.environment,
      },
      sky:{visible:world.sky.visible,heroStill:world.heroStill},
      fog:fog instanceof THREE.FogExp2?{type:'exp2',color:'#'+fog.color.getHexString(),density:fog.density}:null,
      camera:{near:camera.near,far:camera.far,exposure:renderer.toneMappingExposure},
    }
  },
  valleySceneDiag:()=>{
    const frustum=new THREE.Frustum()
    const proj=new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    frustum.setFromProjectionMatrix(proj)
    const meshes:Record<string,unknown>[]=[]
    scene.traverse(node=>{
      if(!(node instanceof THREE.Mesh))return
      const world=new THREE.Box3().setFromObject(node)
      const mat=Array.isArray(node.material)?node.material[0]:node.material
      const type=mat?.type??'unknown'
      meshes.push({
        name:node.name||node.parent?.name||node.type,
        material:type,
        visible:node.visible,
        layer:node.layers.mask,
        inFrustum:frustum.intersectsBox(world),
        box:{min:world.min.toArray(),max:world.max.toArray()},
        parent:node.parent?.name,
      })
    })
    const fog=scene.fog
    const bg=scene.background
    return {
      meshCount:meshes.length,
      meshes:meshes.filter(m=>{
        const box=m.box as {min:number[],max:number[]}
        const cy=(box.min[1]+box.max[1])/2
        return cy<8&&cy>-3
      }).slice(0,40),
      scene:{
        background:bg?((bg as THREE.Texture).isTexture?'texture':'color'):null,
        backgroundIntensity:scene.backgroundIntensity,
        environment:!!scene.environment,
        envKey:world.envKeyPublic,
        capture:world.captureBackdropDiag(),
      },
      sky:{visible:world.sky.visible,hdr:doc.settings.ibl},
      fog:fog instanceof THREE.FogExp2?{type:'exp2',color:'#'+fog.color.getHexString(),density:fog.density}:fog,
      camera:{near:camera.near,far:camera.far,pos:camera.position.toArray(),target:orbit.target.toArray(),exposure:renderer.toneMappingExposure},
    }
  },
  valleyBackdropReport:()=>{
    const group=scene.getObjectByName('valleyBackdrop')
    const settings=playing&&runtimeLevel?runtimeLevel.settings:doc.settings
    const hdrSky=!!(settings.ibl?.includes('valley_sky')&&(scene.background||world.sky.visible))
    const skyOk=world.sky.visible||!!scene.background||hdrSky||world.heroStill
    if(!group)return {ok:false,meshes:0,tris:0,sky:skyOk,hdrSky,skyVisible:world.sky.visible,hit:false,hitDist:0}
    let meshes=0,tris=0
    group.traverse(node=>{
      if(!(node instanceof THREE.Mesh))return
      meshes++
      const geometry=node.geometry
      tris+=geometry.index?geometry.index.count/3:geometry.attributes.position.count/3
    })
    const view=get('view')
    const dir=new THREE.Vector3().subVectors(orbit.target,camera.position).normalize()
    const ray=new THREE.Raycaster(camera.position,dir,12,2400)
    ray.layers.enable(2)
    let hits=ray.intersectObject(group,true)
    let hit=hits.length>0
    if(!hit){
      const ndcProbes=[
        new THREE.Vector2(0,.12),
        new THREE.Vector2(-.22,.08),
        new THREE.Vector2(.24,.08),
        new THREE.Vector2(0,.22),
        new THREE.Vector2(-.38,.04),
        new THREE.Vector2(.38,.04),
      ]
      for(const ndc of ndcProbes){
        ray.setFromCamera(ndc,camera)
        ray.far=2400
        ray.near=12
        hits=ray.intersectObject(group,true)
        if(hits.length){hit=true;break}
      }
    }
    if(!hit&&world.valleyStillCapture){
      const probes=[dir,new THREE.Vector3(-dir.x*.35-dir.z*.85,dir.y*.55,-dir.x*.85+dir.z*.35).normalize()]
      for(const probe of probes){
        ray.set(camera.position,probe)
        ray.near=12
        ray.far=2400
        hits=ray.intersectObject(group,true)
        if(hits.length){hit=true;break}
      }
    }
    const report={ok:meshes>=2&&skyOk,meshes,tris,sky:skyOk,hdrSky,skyVisible:world.sky.visible,hit,hitDist:hit?hits[0]!.distance:0}
    view.dataset.valleyBackdropMeshes=String(meshes)
    view.dataset.valleyBackdropHit=hit?'1':'0'
    view.dataset.valleyBackdropSky=skyOk?'1':'0'
    return report
  },
  heroDebug:()=>{
    const pier=world.live.find(actor=>actor.entry.name.startsWith('Pier deck'))
    const deck=pier?new THREE.Box3().setFromObject(pier.object).max.y:2.45
    const size=world.pawn?new THREE.Box3().setFromObject(world.pawn).getSize(new THREE.Vector3()).toArray() as [number,number,number]:null
    return {
      camera:camera.position.toArray() as [number,number,number],
      target:orbit.target.toArray() as [number,number,number],
      fov:camera.fov,
      pawn:world.pawn?world.pawn.position.toArray() as [number,number,number]:null,
      deck,
      pawnSize:size,
      shadow:(()=>{
        const node=world.pawn?.getObjectByName('pawnContactShadow')
        if(!node)return null
        const pos=new THREE.Vector3()
        node.getWorldPosition(pos)
        return {visible:node.visible,pos:pos.toArray(),scale:node.scale.toArray(),parentScale:world.pawn!.scale.toArray()}
      })(),
    }
  },
}
;(window as Window & {__strataTerrainHit?:()=>{x:number,y:number}|null}).__strataTerrainHit=()=>{
  const rect=canvas.getBoundingClientRect(), ray=new THREE.Raycaster()
  for(let row=.32;row<=.82;row+=.04){
    for(let col=.22;col<=.78;col+=.08){
      const sx=rect.left+rect.width*col, sy=rect.top+rect.height*row
      ray.setFromCamera(new THREE.Vector2((sx-rect.left)/rect.width*2-1,1-(sy-rect.top)/rect.height*2),camera)
      if(ray.intersectObject(world.terrain.mesh)[0])return{x:sx,y:sy}
    }
  }
  return null
}
