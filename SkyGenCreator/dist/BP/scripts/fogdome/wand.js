import{ItemStack as e,system as o,world as n}from"@minecraft/server"
import{onInteractBefore as t,onItemUseBefore as r,PRIORITY as i}from"../core/events.js"
import{isAdmin as a,requireAdmin as c}from"../core/perm.js"
import{confirm as s,err as m,flow as d,menu as u,modal as l,ok as p}from"../core/ui.js"
import{COLORS as f,DEFAULT_COLOR as y,DEFAULT_RADIUS as k,MAX_RADIUS as g,MIN_RADIUS as D,colorIndex as b,colorOf as h}from"./palette.js"
import{createDome as $,domeInView as x,getDome as v,listDomes as w,removeDome as W,updateDome as I}from"./store.js"
export const WAND_ID="sg:fog_dome_wand"
export const WAND_ICON="textures/items/fog_dome_wand"
const _=new Map,C=new Map,z=e=>({x:e.location.x,y:e.location.y,z:e.location.z}),F=e=>h(e.c).short
function N(e,o){return()=>c(e)?o():void 0}export function giveWand(o){const n=o.getComponent("minecraft:inventory")?.container,t=new e(WAND_ID,1),r=n?n.addItem(t):t
r&&o.dimension.spawnItem(r,o.location)}export function openDomeMenu(e,o={}){if(!a(e))return m(e,"Only admins can use the Fog Dome Wand.")
const n=x(e),t=w().length,r=n?`§7Looking at: §fdome #${n.id}\n§7Size: §f${n.r} blocks  §7Colour: §f${h(n.c).name}`:"§7Look at a dome to change it, or make a new one.\n§7A dome is a ball of the Demon King's fog: only its shell, nothing inside."
return u(e,{title:"Fog Domes",body:`${r}\n§7Domes in this world: §f${t}`,buttons:[{text:"§aCreate a dome\n§8pick size and colour",icon:WAND_ICON,run:N(e,()=>async function(e,o,n){const t=o??function(e){try{const o=e.getBlockFromViewDirection({maxDistance:64})
return o?.block?z(o.block):void 0}catch{return}}(e),r=["Where I stand"]
t&&r.push(`Block I look at (${t.x} ${t.y} ${t.z})`)
const i=await l(e,{title:"New Fog Dome",fields:[t&&{key:"centre",type:"dropdown",label:"Centre",options:r,value:o?1:0},{key:"radius",type:"slider",label:"Size (radius in blocks)",min:D,max:g,step:1,value:k},{key:"color",type:"dropdown",label:"Colour",options:f.map(e=>e.name),value:b(y)}],submit:"Create"})
if(!i)return n()
if(!c(e))return
const a=t&&1===i.centre?{x:t.x+.5,y:t.y+.5,z:t.z+.5}:e.location,s=$({dimId:e.dimension.id,location:a,radius:i.radius,color:f[i.color]?.key})
return s.ok?p(e,`Fog dome #${s.dome.id} made: ${s.dome.r} blocks, ${h(s.dome.c).name}.`):m(e,s.error)}(e,o.block,()=>openDomeMenu(e,o)))},...n?A(e,n.id):[],t>0&&{text:"All domes\n§8pick one to change",icon:"textures/ui/icon_map",run:N(e,()=>openDomeList(e,()=>openDomeMenu(e,o)))},o.giveWand&&{text:"Get the wand\n§8Fog Dome Wand",icon:WAND_ICON,run:N(e,()=>(giveWand(e),p(e,"Gave you the Fog Dome Wand.")))}],back:o.back,closeText:o.back?void 0:"Close"})}function A(e,o){const n=v(o)
return n?[{text:`Change colour\n§8now ${F(n)}`,icon:"textures/ui/text_color_paintbrush",run:N(e,()=>async function(e,o){const n=v(o)
if(!n)return m(e,"That fog dome is gone.")
const t=await l(e,{title:`Dome #${o} Colour`,fields:[{key:"color",type:"dropdown",label:"Colour",options:f.map(e=>e.name),value:b(n.c)}],submit:"Save"})
if(!t||!c(e))return
const r=I(o,{color:f[t.color]?.key})
return r.ok?p(e,`Dome #${o} is now ${h(r.dome.c).name}.`):m(e,r.error)}(e,o))},{text:`Change size\n§8now ${n.r} blocks`,icon:"textures/ui/icon_expand",run:N(e,()=>async function(e,o){const n=v(o)
if(!n)return m(e,"That fog dome is gone.")
const t=await l(e,{title:`Dome #${o} Size`,fields:[{key:"radius",type:"slider",label:"Size (radius in blocks)",min:D,max:g,step:1,value:n.r}],submit:"Save"})
if(!t||!c(e))return
const r=I(o,{radius:t.radius})
return r.ok?p(e,`Dome #${o} now has a ${r.dome.r}-block radius.`):m(e,r.error)}(e,o))},{text:"Move here\n§8to where you stand",icon:"textures/ui/move",run:N(e,()=>function(e,o){const n=I(o,{dimId:e.dimension.id,location:e.location})
return n.ok?p(e,`Dome #${o} moved to where you stand.`):m(e,n.error)}(e,o))},{text:`§cRemove\n§8dome #${o}`,icon:"textures/ui/trash_default",run:N(e,()=>async function(e,o){const n=v(o)
if(!n)return m(e,"That fog dome is gone.")
if(!await s(e,"Remove Fog Dome",`Remove dome #${o} (${n.r} blocks, ${h(n.c).name})?`,"Remove","Keep it")||!c(e))return
const t=W(o)
return t.ok?p(e,`Dome #${o} removed.`):m(e,t.error)}(e,o))}]:[]}function M(e,o){return o.dim!==e.dimension.id?o.dim.replace("minecraft:","").replace("the_",""):`${Math.round(Math.hypot(o.x-e.location.x,o.y-e.location.y,o.z-e.location.z))} away`}export function openDomeList(e,o){const n=w(),t=()=>openDomeList(e,o)
return u(e,{title:"All Fog Domes",body:n.length?"§7Pick a dome to change it.":"§7There are no fog domes yet.",buttons:n.map(o=>({text:`Dome #${o.id} - ${F(o)}\n§8${o.r} blocks, ${M(e,o)}`,run:N(e,()=>openDomeScreen(e,o.id,t))})),back:o})}export function openDomeScreen(e,o,n){const t=v(o)
return t?u(e,{title:`Fog Dome #${o}`,body:`§7Centre: §f${Math.floor(t.x)} ${Math.floor(t.y)} ${Math.floor(t.z)} §7(${t.dim.replace("minecraft:","")})\n§7Size: §f${t.r} blocks  §7Colour: §f${h(t.c).name}`,buttons:A(e,o),back:n}):m(e,"That fog dome is gone.")}function S(e,n){const t=o.currentTick
t-(_.get(e.id)??-100)<8||(_.set(e.id,t),o.run(()=>{e.isValid&&d(e,e=>openDomeMenu(e,{block:n}))}))}function T(e){const n=o.currentTick
n-(C.get(e.id)??-1e3)<60||(C.set(e.id,n),o.run(()=>{e.isValid&&m(e,"Only admins can use the Fog Dome Wand.")}))}export function initWand(){r(i.WAND,e=>e.itemStack?.typeId===WAND_ID&&(a(e.source)?S(e.source):T(e.source),!0),"fogdome.wand.itemUse"),t(i.WAND,e=>e.itemStack?.typeId===WAND_ID&&(a(e.player)?(e.cancel=!0,e.isFirstEvent&&S(e.player,z(e.block)),!0):(e.isFirstEvent&&T(e.player),!1)),"fogdome.wand.interact"),n.afterEvents.playerLeave.subscribe(e=>{_.delete(e.playerId),C.delete(e.playerId)})}