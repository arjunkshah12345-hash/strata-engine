import './style.css'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js'
import { createIcons, Save, Play, Square, Undo2, Redo2, Download, FolderOpen, Move, RotateCw, Scaling, Focus, Box, Boxes, Eye, EyeOff, Copy, Trash2, Plus, Search, ChevronDown, Settings2, Layers, Grid3X3, Mountain, Trees, Package, Lightbulb, Flag, Circle, Castle, PanelBottom, Maximize, MousePointer2 } from 'lucide'
import { World, actor, starter, kinds, model, type Actor, type Kind } from './runtime'

const icons = { Save, Play, Square, Undo2, Redo2, Download, FolderOpen, Move, RotateCw, Scaling, Focus, Box, Boxes, Eye, EyeOff, Copy, Trash2, Plus, Search, ChevronDown, Settings2, Layers, Grid3X3, Mountain, Trees, Package, Lightbulb, Flag, Circle, Castle, PanelBottom, Maximize, MousePointer2 }
const refresh = () => createIcons({icons})
const get = <ElementType extends HTMLElement = HTMLElement>(id:string) => document.getElementById(id) as ElementType
const icon = (name:string) => `<i data-lucide="${name}"></i>`
const button = (id:string, symbol:string, title:string, label='') => `<button id="${id}" title="${title}" aria-label="${title}">${icon(symbol)}${label}</button>`
const symbols = ['castle','trees','mountain','package','box','circle','lightbulb','flag']
document.body.innerHTML = `
<header><strong><svg width="27" height="27" viewBox="0 0 30 30" fill="currentColor"><path d="M1 11 15 3 29 11 15 19ZM1 16l3-1.8 11 6.2 11-6.2 3 1.8-14 8ZM1 21l3-1.8 11 6.2 11-6.2 3 1.8-14 8Z"/></svg>STRATA</strong><span class="divider"></span><span class="project">${icon('box')}Beacon Island<span id="dirty"></span></span>
<nav>${button('open','folder-open','Open scene')}${button('save','save','Save locally (Ctrl+S)')}${button('export','download','Export JSON')}<span class="divider"></span>${button('undo','undo-2','Undo')}${button('redo','redo-2','Redo')}</nav>
<div class="spacer"></div>${button('play','play','Play or stop (P)','Play')}<input id="file" type="file" accept=".json" hidden></header>
<main><aside id="outliner"><h2>${icon('layers')}Outliner <small id="count"></small><span class="spacer"></span>${button('add','plus','Show assets')}</h2><label class="search">${icon('search')}<input id="search" placeholder="Search actors"></label><div class="root">${icon('chevron-down')}${icon('boxes')}Beacon Island</div><div id="list"></div></aside>
<section id="view"><div id="canvas"></div><div id="tools"><div class="cluster">${button('select','mouse-pointer-2','Select (Q)')}${button('translate','move','Move (W)')}${button('rotate','rotate-cw','Rotate (E)')}${button('scale','scaling','Scale (R)')}</div><div class="cluster">${button('focus','focus','Frame selection (F)')}${button('grid','grid-3-x-3','Toggle grid')}${button('expand','maximize','Toggle viewport (Tab)')}</div></div><div id="hint">Perspective</div><div id="fps"></div></section>
<aside id="details"><h2>${icon('settings-2')}Inspector</h2><div id="fields"></div></aside>
<section id="assets"><h2>${icon('boxes')}Asset Browser <span class="crumb">/ &nbsp; Prefabs</span><span class="spacer"></span><small>Click to add</small></h2><div id="cards"></div></section></main>
<footer>${button('drawer','panel-bottom','Toggle asset browser','Assets')}<span id="status" role="status">Ready</span><span class="spacer"></span><span>Strata Engine &nbsp; 0.1</span></footer>`
const world = new World(get('canvas'))
const {renderer,camera,scene,objects} = world
const canvas = renderer.domElement
camera.position.set(11,9,19)
const orbit = new OrbitControls(camera,canvas)
orbit.target.set(0,4,0)
orbit.update()
const gizmo = new TransformControls(camera,canvas)
gizmo.setSize(.77)
scene.add(gizmo.getHelper())
const grid = new THREE.GridHelper(40,40,0x86cfff,0xe8f4ff)
grid.position.y=.05
grid.material.transparent=true
grid.material.opacity=.35
grid.visible=false
scene.add(grid)
const storageKey='strata.scene.v1'
function decode(raw:string):Actor[]{
  const entries=JSON.parse(raw)
  if(!Array.isArray(entries)||entries.length>500||!entries.every(entry=>entry&&kinds.includes(entry.kind)&&typeof entry.name==='string'&&entry.name.length<=100&&typeof entry.visible==='boolean'&&typeof entry.color==='string'&&/^#[\da-f]{6}$/i.test(entry.color)&&[entry.position,entry.rotation,entry.scale].every(values=>Array.isArray(values)&&values.length===3&&values.every(value=>Number.isFinite(value)&&Math.abs(value)<=10000)))) throw Error('Invalid scene')
  return entries
}
let entries=starter(), selected=0, playing=false, saved='', mode='translate'
try {const raw=localStorage.getItem(storageKey); if(raw) entries=decode(raw)} catch {get('status').textContent='Local scene unavailable'}
saved=JSON.stringify(entries)
const past:string[]=[], future:string[]=[]
const snapshot=()=>JSON.stringify({entries,selected})
function checkpoint(before=snapshot()){
  past.push(before)
  if(past.length>80) past.shift()
  future.length=0
}
function restore(source:string[],target:string[]){
  if(!source.length)return
  target.push(snapshot())
  const state=JSON.parse(source.pop()!)
  entries=state.entries; selected=state.selected; rebuild()
}
const search=get<HTMLInputElement>('search')
function drawList(){
  get('count').textContent=String(entries.length)
  const list=get('list'); list.replaceChildren()
  entries.forEach((entry,index)=>{
    if(!entry.name.toLowerCase().includes(search.value.toLowerCase()))return
    const row=document.createElement('div')
    row.className=`row ${index===selected?'chosen':''} ${entry.visible?'':'hidden'}`
    row.innerHTML=`<button>${icon(symbols[kinds.indexOf(entry.kind)])}<span></span></button>${button('visibility'+index,entry.visible?'eye':'eye-off','Toggle visibility')}`
    row.querySelector('span')!.textContent=entry.name
    row.querySelector('button')!.onclick=()=>choose(index)
    row.lastElementChild!.addEventListener('click',()=>{checkpoint();entry.visible=!entry.visible;rebuild()})
    list.append(row)
  })
  refresh()
}
search.oninput=drawList
const transforms=['position','rotation','scale'] as const
function choose(index:number){
  selected=index; gizmo.detach(); drawList()
  const entry=entries[index], fields=get('fields')
  if(!entry){fields.innerHTML='<p>Select an actor to inspect it.</p>';return}
  if(entry.visible&&mode!=='select')gizmo.attach(objects.children[index])
  fields.innerHTML=`<div class="title">${icon(symbols[kinds.indexOf(entry.kind)])}<input id="name" maxlength="100" aria-label="Actor name"></div><div class="actions">${button('duplicate','copy','Duplicate (Ctrl+D)','Duplicate')}${button('delete','trash-2','Delete actor')}</div><h3>${icon('chevron-down')}Transform</h3>${transforms.map(key=>`<fieldset><legend>${key}${key==='rotation'?' (°)':''}</legend>${['X','Y','Z'].map((axis,num)=>`<label>${axis}<input aria-label="${key} ${axis}" type="number" step="${key==='rotation'?5:.1}" id="${key}${num}"></label>`).join('')}</fieldset>`).join('')}<h3>${icon('chevron-down')}Appearance</h3><label class="prop">Base color <input type="color" id="color"></label><label class="prop">Visible <input type="checkbox" id="visible"></label>`
  const name=get<HTMLInputElement>('name'); name.value=entry.name
  name.onchange=()=>{checkpoint();entry.name=name.value.trim()||entry.kind;rebuild()}
  const color=get<HTMLInputElement>('color'); color.value=entry.color
  color.onchange=()=>{checkpoint();entry.color=color.value;rebuild()}
  const visible=get<HTMLInputElement>('visible');visible.checked=entry.visible
  visible.onchange=()=>{checkpoint();entry.visible=visible.checked;rebuild()}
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
  gizmo.detach();world.load(entries);choose(selected)
  get('dirty').textContent=JSON.stringify(entries)===saved?'':' •'
  get<HTMLButtonElement>('undo').disabled=!past.length
  get<HTMLButtonElement>('redo').disabled=!future.length
}
function insert(entry:Actor){
  if(entries.length>=500){get('status').textContent='Scene limit: 500 actors';return}
  checkpoint();search.value='';selected=entries.push(entry)-1;rebuild()
  get('list').scrollTop=get('list').scrollHeight
}
function remove(){if(entries[selected]){checkpoint();entries.splice(selected,1);selected=-1;rebuild()}}
function duplicate(){if(entries[selected]){const copy=structuredClone(entries[selected]);copy.name=copy.name.slice(0,95)+' copy';copy.position[0]+=2;insert(copy)}}
let beforeDrag=''
gizmo.addEventListener('dragging-changed',event=>{
  orbit.enabled=!event.value
  if(event.value){beforeDrag=snapshot();return}
  const object=gizmo.object,entry=entries[selected]
  if(!object||!entry)return
  entry.position=object.position.toArray();entry.rotation=object.rotation.toArray().slice(0,3) as number[];entry.scale=object.scale.toArray()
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
get('focus').onclick=()=>{
  if(!entries[selected])return
  const bounds=new THREE.Box3().setFromObject(objects.children[selected])
  const offset=camera.position.clone().sub(orbit.target).normalize().multiplyScalar(Math.max(4,bounds.getSize(new THREE.Vector3()).length()*1.6))
  bounds.getCenter(orbit.target);camera.position.copy(orbit.target).add(offset);orbit.update()
}
get('grid').onclick=()=>get('grid').classList.toggle('active',grid.visible=!grid.visible)
get('expand').onclick=()=>document.body.classList.toggle('wide')
get('drawer').onclick=()=>document.body.classList.toggle('collapsed')
get('add').onclick=()=>document.body.classList.remove('collapsed')
get('undo').onclick=()=>restore(past,future)
get('redo').onclick=()=>restore(future,past)
get('save').onclick=()=>{
  try{const raw=JSON.stringify(entries);localStorage.setItem(storageKey,raw);saved=raw;get('dirty').textContent='';get('status').textContent='Saved locally'}catch{get('status').textContent='Save failed — export JSON instead'}
}
get('export').onclick=()=>{
  const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([JSON.stringify(entries,null,2)],{type:'application/json'}));link.download='island.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}
const file=get<HTMLInputElement>('file')
get('open').onclick=()=>file.click()
file.onchange=async()=>{
  try{const imported=decode(await file.files![0].text());if(!playing){checkpoint();entries=imported;selected=-1;search.value='';rebuild();get('status').textContent='Scene opened'}}catch{get('status').textContent='Invalid scene file'}
  file.value=''
}
function cards(){
  const preview=new THREE.WebGLRenderer({alpha:true,antialias:true})
  preview.setSize(180,120)
  const stage=new THREE.Scene(),sun=new THREE.DirectionalLight(0xfff3de,2.4)
  sun.position.set(3,5,2);stage.add(sun,new THREE.HemisphereLight(0xffffff,0x8888aa,1.8))
  const lens=new THREE.PerspectiveCamera(35,1.5,.01,200)
  kinds.forEach((kind:Kind)=>{
    const object=model(actor(kind));stage.add(object)
    const sphere=new THREE.Box3().setFromObject(object).getBoundingSphere(new THREE.Sphere())
    lens.position.copy(sphere.center).addScaledVector(new THREE.Vector3(1,.65,1.5).normalize(),sphere.radius*3.6);lens.lookAt(sphere.center)
    preview.render(stage,lens);stage.remove(object)
    const card=document.createElement('button');card.innerHTML=`<img alt="" src="${preview.domElement.toDataURL()}"><span>${kind}</span>`
    card.onclick=()=>insert(actor(kind,orbit.target.x+3,orbit.target.z+3));get('cards').append(card)
  })
  preview.dispose()
}
const keys=new Set<string>()
let yaw=0,pitch=0,oldGrid=false
get('play').onclick=()=>{
  if(gizmo.dragging)return
  playing=!playing;document.body.classList.toggle('playing',playing);keys.clear();orbit.enabled=!playing
  get('play').innerHTML=playing?`${icon('square')}Stop`:`${icon('play')}Play`
  get('hint').textContent=playing?'WASD · Space to jump · Drag to look · Esc to stop':'Perspective'
  if(playing){
    orbit.saveState();gizmo.detach();oldGrid=grid.visible;grid.visible=false;world.load(entries,true)
    const spawn=entries.find(entry=>entry.visible&&entry.kind==='Spawn')
    camera.position.fromArray(spawn?.position??[0,0,8]);camera.position.y+=1.7;world.velocity=0;yaw=spawn?.rotation[1]??0;pitch=0
  }else{grid.visible=oldGrid;orbit.reset();rebuild()}
  refresh()
}
let start:THREE.Vector2|null=null
canvas.onpointerdown=event=>{
  if(playing)canvas.setPointerCapture(event.pointerId)
  start=gizmo.axis||event.button!==0?null:new THREE.Vector2(event.clientX,event.clientY)
}
canvas.onpointermove=event=>{if(playing&&event.buttons){yaw-=event.movementX*.005;pitch=THREE.MathUtils.clamp(pitch-event.movementY*.005,-1.5,1.5)}}
canvas.onpointerup=event=>{
  if(playing||!start||start.distanceTo(new THREE.Vector2(event.clientX,event.clientY))>4)return
  const rect=canvas.getBoundingClientRect(),ray=new THREE.Raycaster()
  ray.setFromCamera(new THREE.Vector2((event.clientX-rect.left)/rect.width*2-1,1-(event.clientY-rect.top)/rect.height*2),camera)
  let hit=ray.intersectObjects(objects.children.filter(object=>object.visible))[0]?.object
  while(hit&&hit.parent!==objects)hit=hit.parent!
  choose(hit?objects.children.indexOf(hit):-1)
}
window.onkeydown=event=>{
  if(event.target instanceof HTMLInputElement||gizmo.dragging)return
  const key=event.key.toLowerCase()
  if(playing){if(key===' ')event.preventDefault();keys.add(key);if(!event.repeat&&(key==='escape'||key==='p'))get('play').click();return}
  const shortcuts:Record<string,string>=event.ctrlKey||event.metaKey?{s:'save',z:event.shiftKey?'redo':'undo',y:'redo',d:'duplicate'}:{q:'select',w:'translate',e:'rotate',r:'scale',f:'focus',p:'play',delete:'delete',backspace:'delete',tab:'expand'}
  if(shortcuts[key]){event.preventDefault();if(!event.repeat)get(shortcuts[key])?.click()}
}
window.onkeyup=event=>keys.delete(event.key.toLowerCase())
window.onblur=()=>keys.clear()
rebuild();cards()
let last=performance.now(),sample=last,frames=0
renderer.setAnimationLoop(now=>{
  if(playing){
    camera.rotation.set(pitch,yaw,0,'YXZ')
    const delta=new THREE.Vector3(+keys.has('d')-+keys.has('a'),0,+keys.has('s')-+keys.has('w')).normalize().multiplyScalar(Math.min(50,now-last)*.005)
    world.step(delta.applyAxisAngle(new THREE.Vector3(0,1,0),yaw),Math.min(50,now-last)/1000,keys.has(' '))
  }
  last=now;frames++
  if(now-sample>700){get('fps').textContent=Math.round(frames*1000/(now-sample))+' FPS';frames=0;sample=now}
  renderer.render(scene,camera)
})
