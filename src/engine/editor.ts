import { terrainBrush } from './brush'
import { defaultBody, validBody, type BodySettings } from './body'
import { validTerrain, type Terrain } from './terrain'
import { animationNames, importModel, prepareModels, releaseModelsExcept } from './models'
import * as THREE from 'three'
import { createIcons, Save, Play, Square, Undo2, Redo2, Download, FolderOpen, Move, RotateCw, Scaling, Focus, Box, Boxes, Eye, EyeOff, Copy, Trash2, Plus, Search, ChevronDown, Settings2, Layers, Grid3X3, Mountain, Trees, Package, Lightbulb, Flag, Circle, Castle, PanelBottom, Maximize, MousePointer2, Coins, ArrowUpFromLine, Landmark, Magnet, Share2, Globe, Puzzle, Trophy, Timer, Link, Github, X, Code, FileCode, Sun, Flashlight, Lamp, Workflow, PersonStanding, Sparkles, Volume2, Image } from 'lucide'
import { World, actor, beacon, course, empty, laboratory, arena, platformer, playground, kinds, behaviors, behaviorHelp, model, defaultSettings, applyLook, isLight, lightSettings, playerAnchor, type Actor, type Kind, type Scene, type Behavior } from './runtime'

const [{OrbitControls},{TransformControls}]=await Promise.all([
  import('three/examples/jsm/controls/OrbitControls.js'),
  import('three/examples/jsm/controls/TransformControls.js'),
])
import { maxScriptLength, scriptError } from './scripting'
import { standaloneHtml } from './export-html'
import { hasBlueprint, validBlueprint } from './blueprint/graph'
import { blueprintOpen, closeBlueprint, openBlueprint } from './blueprint/canvas'
import { clearPrint, primeAudio } from './blueprint/effects'

const icons = { Save, Play, Square, Undo2, Redo2, Download, FolderOpen, Move, RotateCw, Scaling, Focus, Box, Boxes, Eye, EyeOff, Copy, Trash2, Plus, Search, ChevronDown, Settings2, Layers, Grid3X3, Mountain, Trees, Package, Lightbulb, Flag, Circle, Castle, PanelBottom, Maximize, MousePointer2, Coins, ArrowUpFromLine, Landmark, Magnet, Share2, Globe, Puzzle, Trophy, Timer, Link, Github, X, Code, FileCode, Sun, Flashlight, Lamp, Workflow, PersonStanding, Sparkles, Volume2, Image }
const refresh = () => createIcons({icons})
const get = <ElementType extends HTMLElement = HTMLElement>(id:string) => document.getElementById(id) as ElementType
const icon = (name:string) => `<i data-lucide="${name}"></i>`
const button = (id:string, symbol:string, title:string, label='') => `<button id="${id}" title="${title}" aria-label="${title}">${icon(symbol)}${label}</button>`
const symbols = ['castle','trees','mountain','package','box','circle','lightbulb','flag','coins','arrow-up-from-line','landmark','sun','lamp','flashlight']
const extraSymbols:Partial<Record<Kind,string>> = {Model:'box',PlayerStart:'person-standing',Emitter:'sparkles'}
const symbolOf = (kind:Kind) => extraSymbols[kind]??symbols[kinds.indexOf(kind)]
const templates:Record<string,()=>Scene> = {empty,arena,platformer,playground,beacon,course,laboratory}
const repo = 'https://github.com/arjunkshah12345-hash/strata-engine'
document.body.innerHTML = `
<header><a class="brand" href="../" title="Strata home"><svg width="27" height="27" viewBox="0 0 30 30" fill="currentColor"><path d="M1 11 15 3 29 11 15 19ZM1 16l3-1.8 11 6.2 11-6.2 3 1.8-14 8ZM1 21l3-1.8 11 6.2 11-6.2 3 1.8-14 8Z"/></svg><span>STRATA</span></a><span class="divider"></span><span class="project">${icon('box')}<span id="project"></span><span id="dirty"></span></span>
<nav><select id="template" aria-label="New project"><option value="">New project…</option><optgroup label="Projects"><option value="empty">Empty</option><option value="arena">First Person Shooter arena</option><option value="platformer">Third Person platformer</option><option value="playground">Physics playground</option></optgroup><optgroup label="Samples"><option value="beacon">Beacon Island</option><option value="course">Sky Course</option><option value="laboratory">Physics Lab</option></optgroup></select>${button('open','folder-open','Open scene file')}${button('save','save','Save locally (Ctrl+S)')}${button('export','download','Export JSON')}${button('exportHtml','file-code','Export standalone HTML','HTML')}${button('share','share-2','Share link')}<span class="divider"></span>${button('undo','undo-2','Undo (Ctrl+Z)')}${button('redo','redo-2','Redo (Ctrl+Y)')}</nav>
<div class="spacer"></div><a class="repo" href="${repo}" target="_blank" rel="noopener" title="Source on GitHub">${icon('github')}</a>${button('play','play','Play or stop (P)','Play')}<input id="file" type="file" accept=".json" hidden></header>
<main><aside id="outliner"><h2>${icon('layers')}Outliner <small id="count"></small><span class="spacer"></span>${button('add','plus','Show assets')}</h2><label class="search">${icon('search')}<input id="search" placeholder="Search actors"></label><button class="root" id="world">${icon('chevron-down')}${icon('globe')}<span id="rootName"></span></button><div id="list"></div></aside>
<section id="view"><div id="canvas"></div><div id="tools"><div class="cluster">${button('select','mouse-pointer-2','Select (Q)')}${button('translate','move','Move (W)')}${button('rotate','rotate-cw','Rotate (E)')}${button('scale','scaling','Scale (R)')}<span class="divider"></span>${button('snap','magnet','Snap to grid (G)')}</div><div class="cluster">${button('focus','focus','Frame selection (F)')}${button('grid','grid-3-x-3','Toggle grid')}${button('expand','maximize','Toggle viewport (Tab)')}</div></div>
<div id="crosshair" aria-hidden="true"></div><div id="hud"><span>${icon('coins')}<b id="score">0 / 0</b></span><span>${icon('timer')}<b id="clock">0.0s</b></span></div><div id="banner" hidden></div><button id="start" hidden>${icon('play')}Click to play</button>
<div id="hint">W move · E rotate · R scale · F frame · Del delete</div><div id="fps"></div></section>
<aside id="details"><h2>${icon('settings-2')}<span id="panelTitle">Inspector</span></h2><div id="fields"></div></aside>
<section id="assets"><h2>${icon('boxes')}Browser<span class="tabs"><button type="button" id="tabPrefabs" class="active">Prefabs</button><button type="button" id="tabContent">Content</button></span><span class="spacer"></span><span id="assetActions">${button('importGlb','box','Import a self-contained GLB, up to 8 MiB','GLB')}${button('importMap','image','Import a texture, up to 1.2 MiB','Image')}${button('importAudio','volume-2','Import audio, up to 1.5 MiB','Audio')}</span><small id="assetHint">Drag into the viewport or click to add</small></h2><div id="cards"></div><div id="content" hidden></div></section></main>
<footer>${button('drawer','panel-bottom','Toggle asset browser','Assets')}<span id="status" role="status">Ready</span><span class="spacer"></span><span id="stats"></span><select id="quality" aria-label="Render quality"><option value="2">Epic</option><option value="1">High</option><option value="0">Low</option></select><span>Strata Engine 0.3 · MIT</span></footer>
<input id="media" type="file" hidden>
<div id="sharePanel" hidden><div class="sheet"><h2>${icon('link')}Share this scene<span class="spacer"></span>${button('closeShare','x','Close')}</h2><p>The whole scene is packed into the link, so nothing is uploaded anywhere.</p><label>Editor link<span><input id="editLink" readonly>${button('copyEdit','copy','Copy editor link')}</span></label><label>Play-only link (embeddable)<span><input id="playLink" readonly>${button('copyPlay','copy','Copy play link')}</span></label></div></div>`

const world = new World(get('canvas'))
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
const gizmo = new TransformControls(camera,canvas)
gizmo.setSize(.77)
scene.add(gizmo.getHelper())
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
  if(entry.kind!=='Model'&&entry.loop!==undefined)return false
  if(entry.kind!=='PlayerStart'&&entry.pawn!==undefined)return false
  if(entry.kind!=='Emitter'&&(entry.emitRate!==undefined||entry.emitLife!==undefined||entry.emitSize!==undefined||entry.emitVelocity!==undefined))return false
  return true
}
const validActor=(entry:Actor)=>entry&&kinds.includes(entry.kind)&&typeof entry.name==='string'&&entry.name.length<=100&&typeof entry.visible==='boolean'&&typeof entry.color==='string'&&hex.test(entry.color)&&[entry.position,entry.rotation,entry.scale].every(values=>Array.isArray(values)&&values.length===3&&values.every(value=>Number.isFinite(value)&&Math.abs(value)<=10000))&&(entry.behaviors===undefined||Array.isArray(entry.behaviors)&&entry.behaviors.every(tag=>behaviors.includes(tag)))&&(entry.script===undefined||typeof entry.script==='string'&&entry.script.length<=maxScriptLength)&&validExtras(entry)
async function decode(raw:string):Promise<Scene>{
  if(raw.length>maxSceneBytes)throw Error(sceneLimit)
  const data=JSON.parse(raw)
  const source:Scene=Array.isArray(data)?{version:2,name:'Imported scene',settings:defaultSettings(),actors:data}:data
  const settings={...defaultSettings(),...source.settings}
  if(!source||!Array.isArray(source.actors)||source.actors.length>500||!source.actors.every(validActor)||typeof source.name!=='string'||!Object.values(settings).every(value=>typeof value==='boolean'||Number.isFinite(value)))throw Error('Invalid scene')
  settings.time=THREE.MathUtils.clamp(settings.time,0,24);settings.fog=THREE.MathUtils.clamp(settings.fog,0,.06);settings.bloom=THREE.MathUtils.clamp(settings.bloom,0,3);settings.exposure=THREE.MathUtils.clamp(settings.exposure,.2,3)
  if(source.terrain!==undefined&&!validTerrain(source.terrain))throw Error('Invalid terrain')
  if(source.actors.some(entry=>entry.body!==undefined&&!validBody(entry.body)))throw Error('Invalid physics settings')
  if(source.actors.some(entry=>!validBlueprint(entry.blueprint,spawnable)))throw Error('Invalid blueprint')
  await prepareModels(source.actors)
  return {version:2,name:source.name.slice(0,60)||'Untitled',terrain:source.terrain,settings,actors:source.actors.map(entry=>({...entry,behaviors:entry.behaviors??[]}))}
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
let doc:Scene=beacon(), selected=-1, playing=false, saved='', mode='translate', snapping=false, displayTime=doc.settings.time
let frameOnRebuild=params.has('template')&&!params.get('scene')
if(params.get('template')&&templates[params.get('template')!])doc=templates[params.get('template')!]()
displayTime=doc.settings.time
saved=JSON.stringify(doc)
function snapshot(){
  const assets:string[]=[]
  const json=JSON.stringify({doc,selected},(key,value)=>(key==='asset'||key==='map'||key==='audio')&&typeof value==='string'?assets.push(value)-1:value)
  return {json,assets}
}
type Snapshot=ReturnType<typeof snapshot>
const past:Snapshot[]=[], future:Snapshot[]=[]
let preparing=false
function pruneModels(){
  const keep=new Set<string>()
  for(const entry of doc.actors)if(entry.asset)keep.add(entry.asset)
  for(const state of [...past,...future])for(const asset of state.assets)keep.add(asset)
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
  doc=state.doc;selected=state.selected;displayTime=doc.settings.time;rebuild()
}
const search=get<HTMLInputElement>('search')
function drawList(){
  get('count').textContent=String(doc.actors.length)
  get('rootName').textContent=doc.name;get('project').textContent=doc.name
  get('world').classList.toggle('chosen',selected<0)
  const list=get('list');list.replaceChildren()
  doc.actors.forEach((entry,index)=>{
    if(!entry.name.toLowerCase().includes(search.value.toLowerCase()))return
    const row=document.createElement('div')
    row.className=`row ${index===selected?'chosen':''} ${entry.visible?'':'hidden'}`
    row.innerHTML=`<button>${icon(symbolOf(entry.kind))}<span></span>${hasBlueprint(entry.blueprint)?`<em title="Blueprint">${icon('workflow')}</em>`:''}${entry.script?.trim()?`<em title="Script">${icon('code')}</em>`:''}${entry.behaviors?.length?`<em title="${entry.behaviors.join(', ')}">${icon('puzzle')}</em>`:''}</button>${button('visibility'+index,entry.visible?'eye':'eye-off','Toggle visibility')}`
    row.querySelector('span')!.textContent=entry.name
    row.querySelector('button')!.onclick=()=>choose(index)
    row.lastElementChild!.addEventListener('click',()=>{checkpoint();entry.visible=!entry.visible;rebuild()})
    list.append(row)
  })
  refresh()
}
search.oninput=drawList
function shownMaterial(entry:Actor){
  const group=objects.children[selected]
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
  fields.innerHTML=`<div class="title">${icon('globe')}<input id="sceneName" maxlength="60" aria-label="Scene name"></div><h3>${icon('chevron-down')}Sky &amp; Light</h3>${range('time','Time of day',0,24,.05)}<label class="prop">Day/night cycle <input type="checkbox" id="cycle"></label>${range('exposure','Exposure',.2,2.5,.05)}<h3>${icon('chevron-down')}Atmosphere &amp; Post</h3>${range('fog','Fog density',0,.05,.001)}${range('bloom','Bloom',0,2.5,.05)}<h3>${icon('chevron-down')}Game Rules</h3><p class="note">Collectibles are picked up by touch. Targets are cleared with a click in first person. Clear every one of them to finish. Hazards and falls return you to the Player Start, or to Spawn if the scene has no Player Start. Set a Player Start to Third person to show the pawn.</p><p class="note">${goals('Collectible')} collectibles · ${goals('Target')} targets · ${started?'player start set':'<b>no Player Start</b>: add one from the asset browser'}</p>`
  const name=get<HTMLInputElement>('sceneName');name.value=doc.name
  name.onchange=()=>{checkpoint();doc.name=name.value.trim()||'Untitled';rebuild()}
  const format=(id:string,value:number)=>id==='time'?`${String(Math.floor(value)%24).padStart(2,'0')}:${String(Math.floor(value%1*60)).padStart(2,'0')}`:id==='fog'?value.toFixed(3):value.toFixed(2)
  for(const id of ['time','exposure','fog','bloom'] as const){
    const input=get<HTMLInputElement>(id), out=get(id+'Out')
    input.value=String(settings[id]);out.textContent=format(id,settings[id])
    input.oninput=()=>{settings[id]=input.valueAsNumber;if(id==='time')displayTime=settings.time;out.textContent=format(id,settings[id]);world.apply({...settings,time:displayTime})}
    input.onchange=()=>{checkpoint();rebuild()}
  }
  const cycle=get<HTMLInputElement>('cycle');cycle.checked=settings.cycle
  cycle.onchange=()=>{checkpoint();settings.cycle=cycle.checked;displayTime=settings.time;rebuild()}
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
function choose(index:number){
  selected=doc.actors[index]?index:-1;gizmo.detach();drawList()
  const entry=doc.actors[selected], fields=get('fields')
  world.outline.selectedObjects=entry&&!playing?[objects.children[selected]]:[]
  if(!entry){worldPanel();refresh();return}
  get('panelTitle').textContent='Inspector'
  if(entry.visible&&mode!=='select'&&!playing&&!brush.active)gizmo.attach(objects.children[selected])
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
  const look=()=>{const group=objects.children[selected];if(group)applyLook(group,entry)}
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
    objects.children[selected]?.traverse(object=>{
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
  if(!['Spawn','PlayerStart','Emitter','Coin','Directional','Point','Spot'].includes(entry.kind)&&!tags.includes('Collectible')&&!tags.includes('Hazard')){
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
  get('ground').onclick=()=>{
    const [x,,z]=entry.position,height=world.terrain.height(x,z)
    if(height===-100){get('status').textContent='No terrain beneath selection';return}
    checkpoint();entry.position[1]+=height-world.live[selected].bounds.min.y;rebuild()
  }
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
  const help='Runs in Play beside this actor\'s blueprint. onStart() once, onUpdate(dt) each frame. position, rotation (radians), scale, keys.down("w"), time (seconds).'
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
function rebuild(){
  world.setTerrain(doc.terrain)
  gizmo.detach();world.load(doc.actors);world.apply({...doc.settings,time:displayTime});choose(selected)
  get('dirty').textContent=JSON.stringify(doc)===saved?'':' •'
  get<HTMLButtonElement>('undo').disabled=!past.length
  get<HTMLButtonElement>('redo').disabled=!future.length
  stable=snapshot()
  if(!preparing)pruneModels()
  drawContent()
  if(frameOnRebuild&&!playing){frameOnRebuild=false;frameActors()}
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
  if(entry.asset&&doc.actors.reduce((size,item)=>size+(item.asset?.length??0),entry.asset.length)>maxSceneBytes-1024*1024){get('status').textContent=sceneLimit;return}
  if(doc.actors.length>=500){get('status').textContent='Scene limit: 500 actors';return}
  checkpoint();search.value='';selected=doc.actors.push(entry)-1;rebuild()
  get('list').scrollTop=get('list').scrollHeight
  get('status').textContent=`Added ${entry.name}`
}
function remove(){if(doc.actors[selected]){checkpoint();get('status').textContent=`Deleted ${doc.actors[selected].name}`;doc.actors.splice(selected,1);selected=-1;rebuild()}}
function duplicate(){if(doc.actors[selected]){const copy=structuredClone(doc.actors[selected]);copy.name=copy.name.slice(0,95)+' copy';copy.position[0]+=snapping?1:2;insert(copy)}}
function load(next:Scene,message:string,frame=false){
  if(playing)setPlaying(false)
  if(playing)return
  frameOnRebuild=frame
  checkpoint();doc=next;selected=-1;search.value='';displayTime=doc.settings.time;rebuild();get('status').textContent=message
}
let beforeDrag=stable
gizmo.addEventListener('dragging-changed',event=>{
  orbit.enabled=!event.value
  if(event.value){beforeDrag=stable;return}
  const object=gizmo.object,entry=doc.actors[selected]
  if(!object||!entry)return
  entry.position=object.position.toArray().map(value=>+value.toFixed(4));entry.rotation=object.rotation.toArray().slice(0,3) as number[];entry.scale=object.scale.toArray()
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
}
const brush=terrainBrush(world,commitTerrain)
function editHint(){return brush.active?'Drag to sculpt · Right drag to pan · T to exit':'W move · E rotate · R scale · F frame · Del delete'}
function sculpt(enabled:boolean){
  brush.toggle(enabled);get('sculpt').classList.toggle('active',enabled)
  get('hint').textContent=editHint()
  choose(enabled?-1:selected)
}
get('sculpt').onclick=()=>sculpt(!brush.active)
brush.done.onclick=()=>sculpt(false)
for(const tool of ['select','translate','rotate','scale'] as const){
  get(tool).onclick=()=>{
    if(brush.active)sculpt(false)
    get(mode).classList.remove('active');mode=tool;get(mode).classList.add('active')
    if(tool!=='select')gizmo.setMode(tool)
    choose(selected)
  }
}
get(mode).classList.add('active')
get('snap').onclick=()=>{
  snapping=!snapping;get('snap').classList.toggle('active',snapping)
  gizmo.setTranslationSnap(snapping?.5:null);gizmo.setRotationSnap(snapping?THREE.MathUtils.degToRad(15):null);gizmo.setScaleSnap(snapping?.25:null)
  get('status').textContent=snapping?'Snapping on: 0.5 m · 15° · 0.25×':'Snapping off'
}
get('focus').onclick=()=>{
  const entry=doc.actors[selected], object=objects.children[selected]
  if(!entry||!object){get('status').textContent='Select an actor to frame';return}
  const bounds=new THREE.Box3().setFromObject(object)
  if(bounds.isEmpty()||!Number.isFinite(bounds.min.x)){get('status').textContent='Nothing to frame on this actor';return}
  const offset=camera.position.clone().sub(orbit.target)
  if(offset.lengthSq()<1e-6)offset.set(1,.6,1)
  offset.normalize().multiplyScalar(Math.max(4,bounds.getSize(new THREE.Vector3()).length()*1.6))
  bounds.getCenter(orbit.target);camera.position.copy(orbit.target).add(offset);orbit.update()
  get('status').textContent=`Framed ${entry.name}`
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
get('world').onclick=()=>choose(-1)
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
type ContentItem={kind:'model'|'texture'|'audio',name:string,asset?:string,animation?:string,loop?:boolean,map?:string,audio?:string}
let catalog:ContentItem[]=[]
let contentDragged=false
function showAssetTab(tab:'prefabs'|'content'){
  document.body.classList.remove('collapsed')
  const content=tab==='content'
  get('cards').hidden=content
  get('content').hidden=!content
  get('tabPrefabs').classList.toggle('active',!content)
  get('tabContent').classList.toggle('active',content)
  get('assetHint').textContent=content?'Models, textures, and audio in this scene. Drag one into the viewport.':'Drag a prefab into the viewport or click to add'
}
function drawContent(){
  catalog=[]
  const seen=new Set<string>()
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
    emptyNote.textContent='No models, textures, or audio in this scene. Import a GLB, image, or sound, then drag it into the viewport.'
    host.append(emptyNote)
    return
  }
  catalog.forEach((item,index)=>{
    const card=document.createElement('button')
    card.type='button'
    card.className='content-card'
    card.draggable=true
    card.title=`Drag ${item.name} into the viewport`
    if(item.kind==='texture'&&item.map){
      const img=document.createElement('img')
      img.alt=''
      img.draggable=false
      img.src=item.map
      card.append(img)
    }else{
      const mark=document.createElement('span')
      mark.className='mark'
      const mime=/^data:([^;,]+)/i.exec(item.audio??'')?.[1]??''
      mark.textContent=item.kind==='model'?'GLB':/mpeg|mp3/i.test(mime)?'MP3':/wav/i.test(mime)?'WAV':/ogg/i.test(mime)?'OGG':/webm/i.test(mime)?'WebM':'Audio'
      card.append(mark)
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
  const hit=ray.intersectObjects([world.terrain.mesh,...objects.children.filter(object=>object.visible)],true)[0]
  if(!hit)return
  let node:THREE.Object3D|null=hit.object,actorIndex=-1
  while(node){
    const index=objects.children.indexOf(node)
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
  const dropped=event.dataTransfer.getData(prefabType)
  const kind=(dropped||(plain.startsWith('prefab:')?plain.slice(7):'')) as Kind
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
  const preview=new THREE.WebGLRenderer({alpha:true,antialias:true})
  preview.setSize(180,120);preview.toneMapping=THREE.ACESFilmicToneMapping;preview.toneMappingExposure=.9
  const stage=new THREE.Scene(),sun=new THREE.DirectionalLight(0xfff3de,3)
  sun.position.set(3,5,2);stage.add(sun,new THREE.HemisphereLight(0xffffff,0x8888aa,2))
  const lens=new THREE.PerspectiveCamera(35,1.5,.01,200)
  kinds.forEach((kind:Kind)=>{
    if(kind==='Model')return
    const object=model(actor(kind));stage.add(object)
    if(kind==='Coin')object.rotation.y=.6
    const sphere=new THREE.Box3().setFromObject(object).getBoundingSphere(new THREE.Sphere())
    lens.position.copy(sphere.center).addScaledVector(new THREE.Vector3(1,.65,1.5).normalize(),sphere.radius*3.4);lens.lookAt(sphere.center)
    preview.render(stage,lens);stage.remove(object)
    const label=kind==='PlayerStart'?'Player Start':kind
    const card=document.createElement('button');card.title=`Add ${label}`;card.innerHTML=`<img alt="" src="${preview.domElement.toDataURL()}"><span>${label}</span>`
    card.draggable=true;card.querySelector('img')!.draggable=false
    card.ondragstart=event=>{event.dataTransfer?.setData(prefabType,kind);event.dataTransfer?.setData('text/plain',`prefab:${kind}`)}
    card.onclick=()=>place(actor(kind,+(orbit.target.x+2).toFixed(1),+(orbit.target.z+2).toFixed(1)))
    get('cards').append(card)
  })
  preview.dispose();preview.forceContextLoss()
}

const keys=new Set<string>()
let yaw=0,pitch=0,oldGrid=false,started=0,finished=0,banner=0
const showBanner=(html:string,ms=2200)=>{const element=get('banner');element.innerHTML=html;element.hidden=false;refresh();clearTimeout(banner);if(ms)banner=window.setTimeout(()=>element.hidden=true,ms)}
function canShoot(){return world.pawnKind==='first'&&doc.actors.some(entry=>entry.visible&&((entry.behaviors??[]).includes('Target')||entry.body?.mode==='dynamic'))}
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
function resetPlayer(){yaw=world.placePlayer(doc.actors);pitch=0;world.present(yaw,pitch)}
function score(){get('score').textContent=`${world.collected} / ${world.total}`}
world.onEvent=event=>{
  score()
  if(event==='collect')get('hud').classList.add('pulse'),setTimeout(()=>get('hud').classList.remove('pulse'),250)
  if(event==='respawn'){yaw=playerAnchor(doc.actors).yaw;pitch=0}
  if(event==='finish'){finished=performance.now();showBanner(`${icon('trophy')}<div><b>Level complete</b><span>${((finished-started)/1000).toFixed(2)}s · press R to run it again</span></div>`,0)}
}
async function resetSimulation(announce=false){
  const generation=++simGeneration
  elapsed=accumulator=0
  started=0
  world.load(doc.actors,true,spectator)
  get('hud').hidden=spectator||!world.total
  if(announce&&!spectator&&world.total){
    const targets=doc.actors.some(entry=>entry.visible&&entry.behaviors?.includes('Target'))
    showBanner(`${icon('coins')}<div><b>Clear all ${world.total}</b><span>${targets?'Click targets. ':''}Click the view to capture the mouse</span></div>`)
  }
  if(!spectator)resetPlayer()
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
    else get('status').textContent=spectator?'Simulating':'Playing'
    started=performance.now();finished=0;score()
  }catch{
    if(generation!==simGeneration)return
    get('status').textContent='Physics failed to load. Reload to play.'
    setPlaying(false)
  }
}
function pause(value:boolean){
  paused=value;get('pause').textContent=paused?'Resume':'Pause';get<HTMLButtonElement>('step').disabled=!paused
}
function setPlaying(next:boolean,simulate=false){
  if(gizmo.dragging||next===playing||preparing)return
  if(blueprintOpen())closeBlueprint()
  if(brush.active)sculpt(false)
  if(!next)simGeneration++
  spectator=next&&simulate;pause(false);get('transport').hidden=!spectator
  playing=next;document.body.classList.toggle('playing',playing);keys.clear();orbit.enabled=!playing||spectator
  get('play').innerHTML=playing?`${icon('square')}Stop`:`${icon('play')}Play`
  if(!embed)get('hint').textContent=playing?'Starting play…':editHint()
  get('banner').hidden=true
  if(playing){
    get('crosshair').classList.remove('on','hit')
    primeAudio()
    orbit.saveState();gizmo.detach();world.outline.selectedObjects=[];oldGrid=grid.visible;grid.visible=false
    if(spectator)get('hint').textContent='Simulation · Orbit to inspect · R restart · Esc discard'
    else{camera.fov=70;camera.updateProjectionMatrix()}
    void resetSimulation(true)
  }else{
    clearPrint()
    if(document.pointerLockElement)document.exitPointerLock()
    camera.fov=48;camera.updateProjectionMatrix();grid.visible=oldGrid;orbit.reset();rebuild();syncCrosshair()
  }
  refresh()
}
get('play').onclick=()=>setPlaying(!playing)
get('simulate').onclick=()=>setPlaying(true,true)
get('pause').onclick=()=>pause(!paused)
get('step').onclick=()=>{if(spectator&&paused)tick()}
get('bake').onclick=()=>{
  if(!spectator)return
  const bodies=world.live.filter(actor=>world.simulation?.bodies.get(actor)?.isDynamic()&&actor.object.position.y> -10)
  if(bodies.length){
    checkpoint()
    for(const {entry,object} of bodies){
      entry.position=object.position.toArray();entry.rotation=[object.rotation.x,object.rotation.y,object.rotation.z]
    }
  }
  setPlaying(false);get('status').textContent=`Kept ${bodies.length} simulated transforms`
}
let start:THREE.Vector2|null=null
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
    canvas.setPointerCapture(event.pointerId)
    return
  }
  start=gizmo.axis||event.button!==0?null:new THREE.Vector2(event.clientX,event.clientY)
}
canvas.onpointermove=event=>{if(playing&&!spectator&&(event.buttons||document.pointerLockElement===canvas)){yaw-=event.movementX*.0032;pitch=THREE.MathUtils.clamp(pitch-event.movementY*.0032,-1.5,1.5)}}
canvas.onpointerup=event=>{
  if(playing||brush.active||!start||start.distanceTo(new THREE.Vector2(event.clientX,event.clientY))>4)return
  const rect=canvas.getBoundingClientRect(),ray=new THREE.Raycaster()
  ray.setFromCamera(new THREE.Vector2((event.clientX-rect.left)/rect.width*2-1,1-(event.clientY-rect.top)/rect.height*2),camera)
  let hit=ray.intersectObjects(objects.children.filter(object=>object.visible))[0]?.object
  while(hit&&hit.parent!==objects)hit=hit.parent!
  choose(hit?objects.children.indexOf(hit):-1)
}
canvas.ondblclick=()=>{if(!playing&&doc.actors[selected])get('focus').click()}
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
  if(event.ctrlKey||event.metaKey){
    const command:Record<string,()=>void>={
      s:()=>get('save').click(),
      z:()=>get(event.shiftKey?'redo':'undo').click(),
      y:()=>get('redo').click(),
      d:()=>{if(doc.actors[selected])duplicate();else get('status').textContent='Select an actor to duplicate'},
    }
    const action=command[key]
    if(!action)return
    event.preventDefault()
    if(!event.repeat)action()
    return
  }
  if(key==='delete'||key==='backspace'){
    event.preventDefault()
    if(!event.repeat){
      if(doc.actors[selected])remove()
      else get('status').textContent='Select an actor to delete'
    }
    return
  }
  const shortcuts:Record<string,string>={q:'select',w:'translate',e:'rotate',r:'scale',f:'focus',g:'snap',t:'sculpt',p:'play',tab:'expand',escape:brush.active?'sculpt':'world'}
  if(shortcuts[key]){event.preventDefault();if(!event.repeat)get(shortcuts[key])?.click()}
}
window.onkeyup=event=>keys.delete(event.key.toLowerCase())
window.onblur=()=>keys.clear()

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
cards()
const shared=params.get('scene')
void prepareScene(async()=>{
  const raw=shared?await unpack(shared):params.has('template')?null:localStorage.getItem(storageKey)
  if(raw){
    doc=await decode(raw);saved=shared?'':JSON.stringify(doc);displayTime=doc.settings.time
  }
  get('status').textContent=shared?'Shared scene loaded':world.software?'Software GPU detected: Low quality':'Ready'
},shared?'Could not read shared scene':'Local scene unavailable').then(()=>{rebuild();if(embed)refreshEmbedHint()})
let last=performance.now(),sample=last,frames=0,slow=0
const forward=new THREE.Vector3(),up=new THREE.Vector3(0,1,0)
function tick(){
  if(!world.simulation)return
  elapsed+=1/60
  const speed=keys.has('shift')?1.7:1
  forward.set(+(keys.has('d')||keys.has('arrowright'))-+(keys.has('a')||keys.has('arrowleft')),0,+(keys.has('s')||keys.has('arrowdown'))-+(keys.has('w')||keys.has('arrowup'))).normalize().multiplyScalar(5.2*speed/60)
  world.animate(elapsed,1/60)
  const problem=world.runScripts(elapsed,1/60)
  if(problem)get('status').textContent=problem
  world.step(forward.applyAxisAngle(up,yaw),keys.has(' '),spectator)
}
renderer.setAnimationLoop(now=>{
  const seconds=paused?0:THREE.MathUtils.clamp((now-last)/1000,0,.1)
  if(brush.drawing)brush.paint(seconds)
  if(doc.settings.cycle&&seconds>0&&!(document.activeElement instanceof HTMLInputElement&&document.activeElement.id==='time')){
    displayTime=(displayTime+seconds*.25)%24
    doc.settings.time=displayTime
    world.apply({...doc.settings,time:displayTime})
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
    while(accumulator>=1/60){tick();accumulator-=1/60}
    if(spectator)orbit.update()
    else world.present(yaw,pitch)
    if(world.total&&started&&!finished)get('clock').textContent=((now-started)/1000).toFixed(1)+'s'
    score()
  }else orbit.update()
  last=now;frames++
  world.render(now/1000)
  if(now-sample>700){
    const rate=frames*1000/(now-sample)
    get('fps').textContent=Math.round(rate)+' FPS';frames=0;sample=now
    slow=rate<28?slow+1:0
    if(autoQuality&&slow>=3&&now>4000&&world.quality>0&&document.visibilityState==='visible'){slow=0;world.setQuality(world.quality-1);quality.value=String(world.quality);get('status').textContent='Lowered render quality to keep the frame rate up'}
    get('stats').textContent=`${renderer.info.render.calls} draws · ${(renderer.info.render.triangles/1000).toFixed(0)}k tris`
  }
})
