import{world as e}from"@minecraft/server"
import{Store as t}from"../core/db.js"
import{safe as n}from"../core/events.js"
import{getGen as r}from"../gens/storage.js"
import{listMines as o}from"../upkeep/mines_store.js"
import{checkCfg as i,flag as a,isChecked as s,isExempt as l,registerCheck as c}from"./core.js"
export const ORES="blocks.ores"
const d={"minecraft:diamond_ore":"diamond","minecraft:deepslate_diamond_ore":"diamond","minecraft:ancient_debris":"debris","minecraft:emerald_ore":"emerald","minecraft:deepslate_emerald_ore":"emerald"},m={diamond:"diamond ore",debris:"ancient debris",emerald:"emerald ore"},f="ac_placed_ores"
c({id:ORES,name:"Ore Alerts",group:"blocks",about:"Tells staff when someone mines a lot of rare ore fast (X-ray). Never blocks.",defaults:{action:"alert",count:12,minutes:5,diamond:!0,debris:!0,emerald:!0},settings:[{key:"count",label:"Ores of one kind before an alert",type:"slider",min:3,max:64,step:1},{key:"minutes",label:"Within (minutes)",type:"slider",min:1,max:30,step:1},{key:"diamond",label:"Count diamond ore",type:"toggle"},{key:"debris",label:"Count ancient debris",type:"toggle"},{key:"emerald",label:"Count emerald ore",type:"toggle"}],init:function(){v||(v=!0,e.afterEvents.playerBreakBlock.subscribe(n("ac.ores.break",x)),e.afterEvents.playerPlaceBlock.subscribe(n("ac.ores.place",g)),e.afterEvents.playerLeave.subscribe(e=>u.delete(e.playerId)))}})
const u=new Map
let p,b=new t(f,()=>[])
const y=(e,t)=>`${e?.id}|${t.x},${t.y},${t.z}`
function k(){return Array.isArray(b.data)||(b.data=[]),b.data}function h(){return p??=new Set(k()),p}export function resetOreState(){u.clear(),b.data=[],p=void 0}export function reloadOreState(){u.clear(),b=new t(f,()=>[]),p=void 0}function g(e){d[e.block?.typeId]&&function(e){const t=h()
if(t.has(e))return
const n=k()
for(t.add(e),n.push(e);n.length>2e3;)t.delete(n.shift())
b.save()}(y(e.dimension??e.block.dimension,e.block.location))}function x(e){const t=e.player,n=d[e.brokenBlockPermutation?.type?.id]
if(!n||!t)return
const c=e.dimension??e.block.dimension,f=e.block.location
if(function(e){if(!h().delete(e))return!1
const t=k(),n=t.indexOf(e)
return n>=0&&t.splice(n,1),b.save(),!0}(y(c,f)))return
if(!s(t,ORES)||l(t,"blocks"))return
const p=i(ORES)
if(!p[n])return
if(function(e,t){let n
try{n=o()}catch{return!1}if(!Array.isArray(n))return!1
const r=(e,t,n)=>e>=Math.min(t,n)&&e<=Math.max(t,n)
return n.some(n=>n?.dim===e?.id&&n.min&&n.max&&r(t.x,n.min.x,n.max.x)&&r(t.y,n.min.y,n.max.y)&&r(t.z,n.min.z,n.max.z))}(c,f)||r(c,f))return
let g=u.get(t.id)
g||u.set(t.id,g={})
const x=g[n]??=[],v=Date.now()
x.length&&x[x.length-1]>v&&(x.length=0),x.push(v)
const O=6e4*p.minutes
for(;x.length&&v-x[0]>=O;)x.shift()
if(x.length<p.count)return
const _=Math.max(1,Math.ceil((v-x[0])/6e4))
x.length=0,a(t,ORES,`${p.count} ${m[n]} in ${_} min`)}let v=!1
