import './style.css'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js'
import { createIcons, Save, Play, Square, Undo2, Redo2, Download, FolderOpen, Move, RotateCw, Scaling, Focus, Box, Boxes, Eye, EyeOff, Copy, Trash2, Plus, Search, ChevronDown, Settings2, Layers, Grid3X3, Mountain, Trees, Package, Lightbulb, Flag, Circle, Castle, PanelBottom, Maximize, MousePointer2, Coins, ArrowUpFromLine, Landmark, Magnet, Share2, Globe, Puzzle, Trophy, Timer, Link, Github, X } from 'lucide'
import { World, actor, beacon, course, empty, kinds, behaviors, behaviorHelp, model, defaultSettings, type Actor, type Kind, type Scene, type Behavior } from './runtime'

const icons = { Save, Play, Square, Undo2, Redo2, Download, FolderOpen, Move, RotateCw, Scaling, Focus, Box, Boxes, Eye, EyeOff, Copy, Trash2, Plus, Search, ChevronDown, Settings2, Layers, Grid3X3, Mountain, Trees, Package, Lightbulb, Flag, Circle, Castle, PanelBottom, Maximize, MousePointer2, Coins, ArrowUpFromLine, Landmark, Magnet, Share2, Globe, Puzzle, Trophy, Timer, Link, Github, X }
const refresh = () => createIcons({icons})
const get = <ElementType extends HTMLElement = HTMLElement>(id:string) => document.getElementById(id) as ElementType
const icon = (name:string) => `<i data-lucide="${name}"></i>`
const button = (id:string, symbol:string, title:string, label='') => `<button id="${id}" title="${title}" aria-label="${title}">${icon(symbol)}${label}</button>`
const symbols = ['castle','trees','mountain','package','box','circle','lightbulb','flag','coins','arrow-up-from-line','landmark']
const symbolOf = (kind:Kind) => symbols[kinds.indexOf(kind)]
const templates:Record<string,()=>Scene> = {beacon,course,empty}
const repo = 'https://github.com/arjunkshah12345-hash/strata-engine'
document.body.innerHTML = `
<header><a class="brand" href="../" title="Strata home"><svg width="27" height="27" viewBox="0 0 30 30" fill="currentColor"><path d="M1 11 15 3 29 11 15 19ZM1 16l3-1.8 11 6.2 11-6.2 3 1.8-14 8ZM1 21l3-1.8 11 6.2 11-6.2 3 1.8-14 8Z"/></svg><span>STRATA</span></a><span class="divider"></span><span class="project">${icon('box')}<span id="project"></span><span id="dirty"></span></span>
<nav><select id="template" aria-label="New scene from template"><option value="">New from template…</option><option value="beacon">Beacon Island</option><option value="course">Sky Course</option><option value="empty">Empty island</option></select>${button('open','folder-open','Open scene file')}${button('save','save','Save locally (Ctrl+S)')}${button('export','download','Export JSON')}${button('share','share-2','Share link')}<span class="divider"></span>${button('undo','undo-2','Undo (Ctrl+Z)')}${button('redo','redo-2','Redo (Ctrl+Shift+Z)')}</nav>
<div class="spacer"></div><a class="repo" href="${repo}" target="_blank" rel="noopener" title="Source on GitHub">${icon('github')}</a>${button('play','play','Play or stop (P)','Play')}<input id="file" type="file" accept=".json" hidden></header>
<main><aside id="outliner"><h2>${icon('layers')}Outliner <small id="count"></small><span class="spacer"></span>${button('add','plus','Show assets')}</h2><label class="search">${icon('search')}<input id="search" placeholder="Search actors"></label><button class="root" id="world">${icon('chevron-down')}${icon('globe')}<span id="rootName"></span></button><div id="list"></div></aside>
<section id="view"><div id="canvas"></div><div id="tools"><div class="cluster">${button('select','mouse-pointer-2','Select (Q)')}${button('translate','move','Move (W)')}${button('rotate','rotate-cw','Rotate (E)')}${button('scale','scaling','Scale (R)')}<span class="divider"></span>${button('snap','magnet','Snap to grid (G)')}</div><div class="cluster">${button('focus','focus','Frame selection (F)')}${button('grid','grid-3-x-3','Toggle grid')}${button('expand','maximize','Toggle viewport (Tab)')}</div></div>
<div id="hud"><span>${icon('coins')}<b id="score">0 / 0</b></span><span>${icon('timer')}<b id="clock">0.0s</b></span></div><div id="banner" hidden></div><button id="start" hidden>${icon('play')}Click to play</button>
<div id="hint">Perspective</div><div id="fps"></div></section>
<aside id="details"><h2>${icon('settings-2')}<span id="panelTitle">Inspector</span></h2><div id="fields"></div></aside>
<section id="assets"><h2>${icon('boxes')}Asset Browser <span class="crumb">/ &nbsp; Prefabs</span><span class="spacer"></span><small>Click to add at the camera target</small></h2><div id="cards"></div></section></main>
<footer>${button('drawer','panel-bottom','Toggle asset browser','Assets')}<span id="status" role="status">Ready</span><span class="spacer"></span><span id="stats"></span><select id="quality" aria-label="Render quality"><option value="2">Epic</option><option value="1">High</option><option value="0">Low</option></select><span>Strata Engine 0.2 · MIT</span></footer>
<div id="sharePanel" hidden><div class="sheet"><h2>${icon('link')}Share this scene<span class="spacer"></span>${button('closeShare','x','Close')}</h2><p>The whole scene is packed into the link, so nothing is uploaded anywhere.</p><label>Editor link<span><input id="editLink" readonly>${button('copyEdit','copy','Copy editor link')}</span></label><label>Play-only link (embeddable)<span><input id="playLink" readonly>${button('copyPlay','copy','Copy play link')}</span></label></div></div>`

const world = new World(get('canvas'))
const {renderer,camera,scene,objects} = world
renderer.info.autoReset = false
const canvas = renderer.domElement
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
const validActor=(entry:Actor)=>entry&&kinds.includes(entry.kind)&&typeof entry.name==='string'&&entry.name.length<=100&&typeof entry.visible==='boolean'&&typeof entry.color==='string'&&/^#[\da-f]{6}$/i.test(entry.color)&&[entry.position,entry.rotation,entry.scale].every(values=>Array.isArray(values)&&values.length===3&&values.every(value=>Number.isFinite(value)&&Math.abs(value)<=10000))&&(entry.behaviors===undefined||Array.isArray(entry.behaviors)&&entry.behaviors.every(tag=>behaviors.includes(tag)))
function decode(raw:string):Scene{
  const data=JSON.parse(raw)
  const source:Scene=Array.isArray(data)?{version:2,name:'Imported scene',settings:defaultSettings(),actors:data}:data
  const settings={...defaultSettings(),...source.settings}
  if(!source||!Array.isArray(source.actors)||source.actors.length>500||!source.actors.every(validActor)||typeof source.name!=='string'||!Object.values(settings).every(value=>typeof value==='boolean'||Number.isFinite(value)))throw Error('Invalid scene')
  settings.time=THREE.MathUtils.clamp(settings.time,0,24);settings.fog=THREE.MathUtils.clamp(settings.fog,0,.06);settings.bloom=THREE.MathUtils.clamp(settings.bloom,0,3);settings.exposure=THREE.MathUtils.clamp(settings.exposure,.2,3)
  return {version:2,name:source.name.slice(0,60)||'Untitled',settings,actors:source.actors.map(entry=>({...entry,behaviors:entry.behaviors??[]}))}
}
async function pack(text:string){
  const bytes=new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer())
  let binary='';bytes.forEach(byte=>binary+=String.fromCharCode(byte))
  return btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')
}
async function unpack(code:string){
  const bytes=Uint8Array.from(atob(code.replace(/-/g,'+').replace(/_/g,'/')),char=>char.charCodeAt(0))
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text()
}

const params=new URLSearchParams(location.hash.slice(1)||location.search.slice(1))
const embed=params.has('play')
let doc:Scene=beacon(), selected=-1, playing=false, saved='', mode='translate', snapping=false, displayTime=doc.settings.time
try {const raw=localStorage.getItem(storageKey); if(raw&&!params.has('scene')&&!params.has('template'))doc=decode(raw)} catch {get('status').textContent='Local scene unavailable'}
if(params.get('template')&&templates[params.get('template')!])doc=templates[params.get('template')!]()
saved=JSON.stringify(doc)
const past:string[]=[], future:string[]=[]
const snapshot=()=>JSON.stringify({doc,selected})
let stable=snapshot()
function checkpoint(before=stable){
  past.push(before)
  if(past.length>100)past.shift()
  future.length=0
}
function restore(source:string[],target:string[]){
  if(!source.length||playing)return
  target.push(snapshot())
  const state=JSON.parse(source.pop()!)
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
    row.innerHTML=`<button>${icon(symbolOf(entry.kind))}<span></span>${entry.behaviors?.length?`<em title="${entry.behaviors.join(', ')}">${icon('puzzle')}</em>`:''}</button>${button('visibility'+index,entry.visible?'eye':'eye-off','Toggle visibility')}`
    row.querySelector('span')!.textContent=entry.name
    row.querySelector('button')!.onclick=()=>choose(index)
    row.lastElementChild!.addEventListener('click',()=>{checkpoint();entry.visible=!entry.visible;rebuild()})
    list.append(row)
  })
  refresh()
}
search.oninput=drawList
const transforms=['position','rotation','scale'] as const
const range=(id:string,label:string,min:number,max:number,step:number)=>`<label class="slider"><span>${label}<output id="${id}Out"></output></span><input type="range" id="${id}" min="${min}" max="${max}" step="${step}"></label>`
function worldPanel(){
  get('panelTitle').textContent='World Settings'
  const fields=get('fields'), settings=doc.settings
  fields.innerHTML=`<div class="title">${icon('globe')}<input id="sceneName" maxlength="60" aria-label="Scene name"></div><h3>${icon('chevron-down')}Sky &amp; Light</h3>${range('time','Time of day',0,24,.05)}<label class="prop">Day/night cycle <input type="checkbox" id="cycle"></label>${range('exposure','Exposure',.2,2.5,.05)}<h3>${icon('chevron-down')}Atmosphere &amp; Post</h3>${range('fog','Fog density',0,.05,.001)}${range('bloom','Bloom',0,2.5,.05)}<h3>${icon('chevron-down')}Game Rules</h3><p class="note">Give actors the <b>Collectible</b> behavior to make a course. Players win when every collectible is picked up. Hazards and falls send them back to the Spawn.</p><p class="note">${doc.actors.filter(entry=>entry.behaviors?.includes('Collectible')).length} collectibles · ${doc.actors.filter(entry=>entry.kind==='Spawn').length?'spawn set':'<b>no Spawn</b>: add one from the asset browser'}</p>`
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
function choose(index:number){
  selected=doc.actors[index]?index:-1;gizmo.detach();drawList()
  const entry=doc.actors[selected], fields=get('fields')
  world.outline.selectedObjects=entry&&!playing?[objects.children[selected]]:[]
  if(!entry){worldPanel();refresh();return}
  get('panelTitle').textContent='Inspector'
  if(entry.visible&&mode!=='select'&&!playing)gizmo.attach(objects.children[selected])
  const tags=entry.behaviors??=[]
  fields.innerHTML=`<div class="title">${icon(symbolOf(entry.kind))}<input id="name" maxlength="100" aria-label="Actor name"></div><div class="actions">${button('duplicate','copy','Duplicate (Ctrl+D)','Duplicate')}${button('delete','trash-2','Delete actor (Del)','Delete')}<span class="spacer"></span><small>${entry.kind}</small></div><h3>${icon('chevron-down')}Transform</h3>${transforms.map(key=>`<fieldset><legend>${key}${key==='rotation'?' (°)':''}</legend>${['X','Y','Z'].map((axis,num)=>`<label>${axis}<input aria-label="${key} ${axis}" type="number" step="${key==='rotation'?5:.1}" id="${key}${num}"></label>`).join('')}</fieldset>`).join('')}<h3>${icon('chevron-down')}Appearance</h3><label class="prop">Base color <input type="color" id="color"></label><label class="prop">Visible <input type="checkbox" id="visible"></label><h3>${icon('chevron-down')}Behaviors</h3><div class="chips">${behaviors.map(tag=>`<label class="chip" title="${behaviorHelp[tag]}"><input type="checkbox" value="${tag}" ${tags.includes(tag)?'checked':''}>${tag}</label>`).join('')}</div><p class="note">Behaviors run in Play mode. Hover one for details.</p>`
  const name=get<HTMLInputElement>('name');name.value=entry.name
  name.onchange=()=>{checkpoint();entry.name=name.value.trim()||entry.kind;rebuild()}
  const color=get<HTMLInputElement>('color');color.value=entry.color
  color.onchange=()=>{checkpoint();entry.color=color.value;rebuild()}
  const visible=get<HTMLInputElement>('visible');visible.checked=entry.visible
  visible.onchange=()=>{checkpoint();entry.visible=visible.checked;rebuild()}
  fields.querySelectorAll<HTMLInputElement>('.chip input').forEach(input=>input.onchange=()=>{
    checkpoint();entry.behaviors=behaviors.filter(tag=>tag===input.value?input.checked:tags.includes(tag as Behavior));rebuild()
  })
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
  refresh()
}
function rebuild(){
  gizmo.detach();world.load(doc.actors);world.apply({...doc.settings,time:displayTime});choose(selected)
  get('dirty').textContent=JSON.stringify(doc)===saved?'':' •'
  get<HTMLButtonElement>('undo').disabled=!past.length
  get<HTMLButtonElement>('redo').disabled=!future.length
  stable=snapshot()
}
function insert(entry:Actor){
  if(doc.actors.length>=500){get('status').textContent='Scene limit: 500 actors';return}
  checkpoint();search.value='';selected=doc.actors.push(entry)-1;rebuild()
  get('list').scrollTop=get('list').scrollHeight
  get('status').textContent=`Added ${entry.name}`
}
function remove(){if(doc.actors[selected]){checkpoint();get('status').textContent=`Deleted ${doc.actors[selected].name}`;doc.actors.splice(selected,1);selected=-1;rebuild()}}
function duplicate(){if(doc.actors[selected]){const copy=structuredClone(doc.actors[selected]);copy.name=copy.name.slice(0,95)+' copy';copy.position[0]+=snapping?1:2;insert(copy)}}
function load(next:Scene,message:string){
  if(playing)return
  checkpoint();doc=next;selected=-1;search.value='';displayTime=doc.settings.time;rebuild();get('status').textContent=message
}
let beforeDrag=''
gizmo.addEventListener('dragging-changed',event=>{
  orbit.enabled=!event.value
  if(event.value){beforeDrag=stable;return}
  const object=gizmo.object,entry=doc.actors[selected]
  if(!object||!entry)return
  entry.position=object.position.toArray().map(value=>+value.toFixed(4));entry.rotation=object.rotation.toArray().slice(0,3) as number[];entry.scale=object.scale.toArray()
  if(snapshot()!==beforeDrag)checkpoint(beforeDrag)
  rebuild()
})
for(const tool of ['select','translate','rotate','scale'] as const){
  get(tool).onclick=()=>{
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
  if(!doc.actors[selected])return
  const bounds=new THREE.Box3().setFromObject(objects.children[selected])
  const offset=camera.position.clone().sub(orbit.target).normalize().multiplyScalar(Math.max(4,bounds.getSize(new THREE.Vector3()).length()*1.6))
  bounds.getCenter(orbit.target);camera.position.copy(orbit.target).add(offset);orbit.update()
}
get('world').onclick=()=>choose(-1)
get('grid').onclick=()=>get('grid').classList.toggle('active',grid.visible=!grid.visible)
get('expand').onclick=()=>document.body.classList.toggle('wide')
get('drawer').onclick=()=>document.body.classList.toggle('collapsed')
get('add').onclick=()=>document.body.classList.remove('collapsed')
get('undo').onclick=()=>restore(past,future)
get('redo').onclick=()=>restore(future,past)
get('save').onclick=()=>{
  try{const raw=JSON.stringify(doc);localStorage.setItem(storageKey,raw);saved=raw;get('dirty').textContent='';get('status').textContent='Saved locally'}catch{get('status').textContent='Save failed: export JSON instead'}
}
get('export').onclick=()=>{
  const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([JSON.stringify(doc,null,2)],{type:'application/json'}));link.download=doc.name.toLowerCase().replace(/[^a-z0-9]+/g,'-')+'.strata.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}
const template=get<HTMLSelectElement>('template')
template.onchange=()=>{
  const make=templates[template.value];template.value=''
  if(!make)return
  if(JSON.stringify(doc)!==saved&&!confirm('Replace the current scene? You can undo this.'))return
  const next=make();load(next,`Loaded ${next.name}`)
  camera.position.set(14,10,22);orbit.target.set(0,3.5,0)
}
const file=get<HTMLInputElement>('file')
get('open').onclick=()=>file.click()
file.onchange=async()=>{
  try{load(decode(await file.files![0].text()),'Scene opened')}catch{get('status').textContent='Invalid scene file'}
  file.value=''
}
const sharePanel=get('sharePanel')
get('share').onclick=async()=>{
  const code=await pack(JSON.stringify(doc)), base=location.origin+location.pathname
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
    const object=model(actor(kind));stage.add(object)
    if(kind==='Coin')object.rotation.y=.6
    const sphere=new THREE.Box3().setFromObject(object).getBoundingSphere(new THREE.Sphere())
    lens.position.copy(sphere.center).addScaledVector(new THREE.Vector3(1,.65,1.5).normalize(),sphere.radius*3.4);lens.lookAt(sphere.center)
    preview.render(stage,lens);stage.remove(object)
    const card=document.createElement('button');card.title=`Add ${kind}`;card.innerHTML=`<img alt="" src="${preview.domElement.toDataURL()}"><span>${kind}</span>`
    card.onclick=()=>insert(actor(kind,+(orbit.target.x+2).toFixed(1),+(orbit.target.z+2).toFixed(1)))
    get('cards').append(card)
  })
  preview.dispose();preview.forceContextLoss()
}

const keys=new Set<string>()
let yaw=0,pitch=0,oldGrid=false,started=0,finished=0,banner=0
const showBanner=(html:string,ms=2200)=>{const element=get('banner');element.innerHTML=html;element.hidden=false;refresh();clearTimeout(banner);if(ms)banner=window.setTimeout(()=>element.hidden=true,ms)}
function resetPlayer(){
  const spawn=doc.actors.find(entry=>entry.visible&&entry.kind==='Spawn')
  world.spawn.fromArray(spawn?.position??[0,0,8]).add(new THREE.Vector3(0,1.7,0));world.respawn()
  yaw=spawn?.rotation[1]??0;pitch=0
}
function score(){get('score').textContent=`${world.collected} / ${world.total}`}
world.onEvent=event=>{
  score()
  if(event==='collect')get('hud').classList.add('pulse'),setTimeout(()=>get('hud').classList.remove('pulse'),250)
  if(event==='respawn'){const spawn=doc.actors.find(entry=>entry.visible&&entry.kind==='Spawn');yaw=spawn?.rotation[1]??0;pitch=0}
  if(event==='finish'){finished=performance.now();showBanner(`${icon('trophy')}<div><b>Course complete</b><span>${((finished-started)/1000).toFixed(2)}s · press R to run it again</span></div>`,0)}
}
function setPlaying(next:boolean){
  if(gizmo.dragging||next===playing)return
  playing=next;document.body.classList.toggle('playing',playing);keys.clear();orbit.enabled=!playing
  get('play').innerHTML=playing?`${icon('square')}Stop`:`${icon('play')}Play`
  if(!embed)get('hint').textContent=playing?'WASD move · Space jump · Shift run · Mouse look · R restart · Esc stop':'Perspective'
  get('banner').hidden=true
  if(playing){
    orbit.saveState();gizmo.detach();world.outline.selectedObjects=[];oldGrid=grid.visible;grid.visible=false;world.load(doc.actors,true)
    camera.fov=70;camera.updateProjectionMatrix();resetPlayer();started=performance.now();finished=0;score()
    get('hud').hidden=!world.total
    if(world.total)showBanner(`${icon('coins')}<div><b>Collect all ${world.total}</b><span>Click the view to capture the mouse</span></div>`)
  }else{
    if(document.pointerLockElement)document.exitPointerLock()
    camera.fov=48;camera.updateProjectionMatrix();grid.visible=oldGrid;orbit.reset();rebuild()
  }
  refresh()
}
get('play').onclick=()=>setPlaying(!playing)
let start:THREE.Vector2|null=null
canvas.onpointerdown=event=>{
  if(playing){if(!document.pointerLockElement)canvas.requestPointerLock?.()?.catch?.(()=>{});canvas.setPointerCapture(event.pointerId)}
  start=gizmo.axis||event.button!==0?null:new THREE.Vector2(event.clientX,event.clientY)
}
canvas.onpointermove=event=>{if(playing&&(event.buttons||document.pointerLockElement===canvas)){yaw-=event.movementX*.0032;pitch=THREE.MathUtils.clamp(pitch-event.movementY*.0032,-1.5,1.5)}}
canvas.onpointerup=event=>{
  if(playing||!start||start.distanceTo(new THREE.Vector2(event.clientX,event.clientY))>4)return
  const rect=canvas.getBoundingClientRect(),ray=new THREE.Raycaster()
  ray.setFromCamera(new THREE.Vector2((event.clientX-rect.left)/rect.width*2-1,1-(event.clientY-rect.top)/rect.height*2),camera)
  let hit=ray.intersectObjects(objects.children.filter(object=>object.visible))[0]?.object
  while(hit&&hit.parent!==objects)hit=hit.parent!
  choose(hit?objects.children.indexOf(hit):-1)
}
canvas.ondblclick=()=>{if(!playing&&doc.actors[selected])get('focus').click()}
window.onkeydown=event=>{
  if(event.target instanceof HTMLInputElement||event.target instanceof HTMLSelectElement||gizmo.dragging)return
  const key=event.key.toLowerCase()
  if(playing){
    if(key===' '||key.startsWith('arrow'))event.preventDefault()
    keys.add(key)
    if(!event.repeat&&key==='r'){world.load(doc.actors,true);resetPlayer();started=performance.now();finished=0;score();get('banner').hidden=true}
    if(!event.repeat&&!embed&&(key==='escape'||key==='p'))setPlaying(false)
    return
  }
  const shortcuts:Record<string,string>=event.ctrlKey||event.metaKey?{s:'save',z:event.shiftKey?'redo':'undo',y:'redo',d:'duplicate'}:{q:'select',w:'translate',e:'rotate',r:'scale',f:'focus',g:'snap',p:'play',delete:'delete',backspace:'delete',tab:'expand',escape:'world'}
  if(shortcuts[key]){event.preventDefault();if(!event.repeat)get(shortcuts[key])?.click()}
}
window.onkeyup=event=>keys.delete(event.key.toLowerCase())
window.onblur=()=>keys.clear()

if(embed){
  document.body.classList.add('embed')
  get('start').hidden=false
  get('start').onclick=()=>{get('start').hidden=true;setPlaying(true);canvas.requestPointerLock?.()?.catch?.(()=>{})}
  get('hint').innerHTML=`WASD · Space · Mouse · R restart · <a href="${location.pathname}#${params.has('scene')?'scene='+params.get('scene'):'template='+(params.get('template')??'')}" target="_top">Open in Strata editor ↗</a>`
}
const quality=get<HTMLSelectElement>('quality')
let autoQuality=true
quality.onchange=()=>{autoQuality=false;world.setQuality(+quality.value);get('status').textContent=`Render quality: ${quality.selectedOptions[0].text}`}
if(world.software){world.setQuality(0);quality.value='0';get('status').textContent='Software GPU detected: Low quality'}
rebuild();cards()
if(params.get('scene'))unpack(params.get('scene')!).then(text=>{doc=decode(text);saved='';displayTime=doc.settings.time;rebuild();get('status').textContent='Shared scene loaded'}).catch(()=>get('status').textContent='Could not read shared scene')
let last=performance.now(),sample=last,frames=0,slow=0
const forward=new THREE.Vector3(),up=new THREE.Vector3(0,1,0)
renderer.setAnimationLoop(now=>{
  const seconds=Math.min(.05,(now-last)/1000)
  if(doc.settings.cycle){displayTime=(displayTime+seconds*.25)%24;world.apply({...doc.settings,time:displayTime});if(!playing&&selected<0&&!(document.activeElement instanceof HTMLInputElement)){const input=document.getElementById('time') as HTMLInputElement|null;if(input)input.value=String(displayTime)}}
  if(playing){
    camera.rotation.set(pitch,yaw,0,'YXZ')
    const run=keys.has('shift')?1.7:1
    forward.set(+(keys.has('d')||keys.has('arrowright'))-+(keys.has('a')||keys.has('arrowleft')),0,+(keys.has('s')||keys.has('arrowdown'))-+(keys.has('w')||keys.has('arrowup'))).normalize().multiplyScalar(seconds*5.2*run)
    world.animate(now/1000,seconds)
    world.step(forward.applyAxisAngle(up,yaw),seconds,keys.has(' '))
    if(world.total&&!finished)get('clock').textContent=((now-started)/1000).toFixed(1)+'s'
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
