import{world as e}from"@minecraft/server"
import{command as t}from"../core/cmd.js"
import{warnThrottled as n}from"../core/events.js"
import{confirm as r,flow as i,info as o,menu as s,modal as a,ok as u,err as c}from"../core/ui.js"
import{clamp as m}from"../core/util.js"
import{getSelection as l}from"../we/selection.js"
import{parsePattern as d}from"../we/pattern.js"
import{regionFlag as p}from"../world/regions.js"
import{createZone as f,FRESH_RULES as y}from"../world/zones.js"
import*as h from"../world/zonewand.js"
import{cancelReset as x,forgetRuntime as M,isResetting as b,requestReset as w,startReset as g}from"./mines_reset.js"
import{removeHologram as v}from"./mines_hologram.js"
import{addMine as k,boxAroundPoint as $,cleanMineName as z,deleteMine as _,describeStoredPattern as j,getMine as P,listMines as S,nameTaken as A,saveMines as R,toStoredPattern as C}from"./mines_store.js"
import{broadcast as D,now as W}from"./util.js"
async function E(e,t){const n=[]
t||n.push({key:"name",type:"text",label:"Name",value:"",placeholder:"spawn_mine"}),n.push({key:"pattern",type:"text",label:'Blocks (a WorldEdit pattern - e.g. 70%stone,30%coal_ore, or "hand"/"hotbar")',value:t?j(t.pattern):"stone",placeholder:"70%stone,30%coal_ore"}),n.push({key:"resetMinutes",type:"slider",label:"Reset every (minutes, 0 = off)",min:0,max:180,step:5,value:t?.resetMinutes??30}),n.push({key:"resetPercent",type:"slider",label:"Also reset at % mined (0 = off)",min:0,max:100,step:5,value:t?.resetPercent??0})
const r=await a(e,{title:t?`Edit "${t.name}"`:"Create Mine - Settings",fields:n,submit:t?"Save":"Create"})
if(!r)return
const i=t?t.name:z(r.name)
if(!t){if(!i)return void c(e,"Give the mine a name first.")
if(A(i))return void c(e,`A mine called "${i}" already exists.`)}let o
try{o=d(r.pattern,e)}catch(t){return void c(e,t?.message??String(t))}return{name:i,pattern:C(o),resetMinutes:Math.max(0,Math.round(Number(r.resetMinutes)||0)),resetPercent:m(Math.round(Number(r.resetPercent)||0),0,100)}}function N(e){if(b(e.name))return"§eresetting..."
if(e.paused)return"§7paused"
if(e.resetMinutes<=0&&e.resetPercent<=0)return"§7manual only"
const t=[]
return e.resetMinutes>0&&t.push(`every ${e.resetMinutes}m`),e.resetPercent>0&&t.push(`at ${e.resetPercent}% mined`),`§7${t.join(" / ")}`}async function Z(t,i,o){const a=P(i)
if(!a)return c(t,"That mine no longer exists."),o?.()
const m=()=>Z(t,i,o)
await s(t,{title:a.name,body:`§7Blocks: §f${j(a.pattern)}\n§7Status: ${N(a)}\n§7Dimension: §f${a.dim.replace("minecraft:","")}\n§7Safe spot: `+(a.safe?"§aset":"§cnot set"),buttons:[{text:"Reset now",icon:"textures/ui/refresh",run:()=>{w(a),u(t,`"${a.name}" will reset in 10 seconds.`)}},{text:a.paused?"Resume":"Pause",icon:"textures/items/clock_item",run:()=>{a.paused=!a.paused,R(),m()}},{text:"Edit",icon:"textures/ui/icon_setting",run:()=>async function(e,t,n){const r=await E(e,t)
if(!r)return n?.()
t.pattern=r.pattern
const i=r.resetMinutes!==t.resetMinutes||r.resetPercent!==t.resetPercent
return t.resetMinutes=r.resetMinutes,t.resetPercent=r.resetPercent,i&&(t.nextResetAt=void 0,M(t.name)),R(),u(e,`"${t.name}" updated.`),n?.()}(t,a,m)},{text:"Set safe spot here",icon:"textures/items/ender_pearl",run:()=>{a.safe={x:t.location.x,y:t.location.y,z:t.location.z},R(),u(t,"Safe spot updated."),m()}},{text:"§cDelete",icon:"textures/ui/icon_trash",run:()=>async function(t,i,o){if(!await r(t,"Delete Mine",`Delete "${i.name}"? This does not restore its blocks - it only stops managing the area.`))return Z(t,i.name,o)
x(i.name)
try{v(i,e.getDimension(i.dim))}catch(e){n("upkeep.mines.deleteholo",e)}return M(i.name),_(i.name),u(t,`"${i.name}" deleted.`),openMinesMenu(t,o)}(t,a,o)}],back:o})}export async function openMinesMenu(e,t){const m=S()
await s(e,{title:"Mines",body:m.length?`§7${m.length} mine(s).`:"§7No mines yet - create one from a WorldEdit or Zone Wand selection, or around where you stand.",buttons:[{text:"§aCreate Mine",icon:"textures/ui/plus",run:()=>async function(e,t){const m=await async function(e){let t
const r=l(e),i=function(e){try{return"function"==typeof h.getZoneSelection?h.getZoneSelection(e):void 0}catch(e){return void n("upkeep.mines.zonewand",e)}}(e)
return await s(e,{title:"Create Mine",body:"§7Where should this mine be?",buttons:[r&&{text:"From WorldEdit selection",icon:"textures/ui/icon_recipe_construction",run:()=>t=r},i&&{text:"From Zone Wand selection",icon:"textures/ui/icon_recipe_construction",run:()=>t=i},{text:"Around me",icon:"textures/ui/free_download",run:async()=>t=await async function(e){const t=await a(e,{title:"Around Me",fields:[{key:"radius",type:"slider",label:"Radius (blocks)",min:1,max:64,step:1,value:8}],submit:"Use this area"})
if(t)return{dimension:e.dimension,...$(e.dimension,e.location,Number(t.radius))}}(e)}]}),t}(e)
if(!m)return t?.()
const d=await E(e,void 0)
if(!d)return t?.()
const x=await r(e,"Safe Spot","Set the safe spot to where you are standing right now? Players will be teleported here just before every reset.")?{x:e.location.x,y:e.location.y,z:e.location.z}:void 0,M=k({name:d.name,dim:m.dimension.id,min:m.min,max:m.max,pattern:d.pattern,resetMinutes:d.resetMinutes,resetPercent:d.resetPercent,safe:x,paused:!1,nextResetAt:d.resetMinutes>0?W()+6e4*d.resetMinutes:void 0})
return function(e,t,s,a,m){const l=function(e,t){return{x:Math.floor((e.x+t.x)/2),y:Math.floor((e.y+t.y)/2),z:Math.floor((e.z+t.z)/2)}}(s,a)
let d
try{d=!1===p(t,l,"build")}catch(e){return void n("upkeep.mines.zonecheck",e)}d&&i(e,async e=>{if(!await r(e,"A zone blocks mining",`The area around "${m}" is inside a protected zone that does not allow breaking or placing blocks, so players will not be able to mine it. Create a matching zone here that allows it?`))return void o(e,`Remember to allow building in that zone's Rules, or nobody can mine "${m}".`)
const n=f(`${m}_mine`,t,s,a,{...y,build:!0})
if(!n.ok)return c(e,n.error)
u(e,`Created zone "${n.name}" so players can mine here.`)})}(e,m.dimension,m.min,m.max,M.name),u(e,`Mine "${M.name}" created - filling it now.`),g(M,m.dimension,{onDone:()=>D(`§7"${M.name}" is ready.`)}),openMinesMenu(e,t)}(e,t)},...m.map(n=>({text:`${n.name}\n§8${N(n)}`,icon:"textures/blocks/stone",run:()=>Z(e,n.name,()=>openMinesMenu(e,t))}))],back:t})}t({name:"mine",description:"Manage resetting mines",permission:"admin"},e=>{i(e.player,e=>openMinesMenu(e,void 0))})
export const minesAdminMenu={text:"Mines",icon:"textures/ui/refresh",open:openMinesMenu}
