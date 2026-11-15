import{system as e,world as t}from"@minecraft/server"
import{every as n,warnThrottled as r}from"../core/events.js"
import{modal as o}from"../core/ui.js"
import{DIM_IDS as a,prettyId as s}from"../core/util.js"
import{mobStackerSettings as i,parseTypeList as c,setMobStacker as l}from"./store.js"
import{isBossGate as u}from"../bosses/gate_ids.js"
import{isNeverStackType as p,isNonMobType as y}from"./util.js"
export const COUNT_KEY="sg:stackCount"
export function countOf(e){let t
try{t=e.getDynamicProperty(COUNT_KEY)}catch{t=void 0}return"number"==typeof t&&t>0?Math.floor(t):1}function m(e,t){try{e.setDynamicProperty(COUNT_KEY,t),e.nameTag=function(e,t){return t>1?`§e${s(e)} §fx${t}`:""}(e.typeId,t)}catch(e){r("upkeep.mobstacker.setCount",e)}}function f(e,t,n){if(p(e.typeId))return!1
if(u(e))return!1
if(e.nameTag)return!1
if(n.denyTypes.includes(e.typeId))return!1
if(n.allowTypes.length&&!n.allowTypes.includes(e.typeId))return!1
try{if(e.hasComponent("minecraft:is_tamed"))return!1
if(e.getComponent("minecraft:leashable")?.isLeashed)return!1}catch{return!1}return!function(e,t){try{for(const n of e.getEntities({location:t.location,maxDistance:1.5}))if(n!==t&&n.getComponent?.("minecraft:riding")?.entityRidingOn===t)return!0}catch{}return!1}(t,e)}function d(e,t){return Math.hypot(e.x-t.x,e.y-t.y,e.z-t.z)}function h(e,t){let n=countOf(e)
const o=[]
for(const e of t)n+=countOf(e),o.push(e)
for(const e of o)try{e.remove()}catch(e){r("upkeep.mobstacker.remove",e)}m(e,n)}export function sweepDimension(e,t){const n=new Map
for(const o of function(e){let t
try{t=e.getEntities()}catch(e){return r("upkeep.mobstacker.scan",e),[]}return t.filter(e=>"minecraft:player"!==e.typeId&&!y(e.typeId)).slice(0,300)}(e)){if(!f(o,e,t))continue
const r=n.get(o.typeId)
r?r.push(o):n.set(o.typeId,[o])}for(const e of n.values()){const n=[...e]
for(;n.length>1;){const e=n.shift()
let r=countOf(e)
const o=[]
for(let a=n.length-1;a>=0;a--){const s=n[a]
if(d(e.location,s.location)>t.radius)continue
const i=countOf(s)
r+i>t.maxStack||(r+=i,o.push(s),n.splice(a,1))}o.length&&h(e,o)}}}let k=0,b=0
n(20,"upkeep.mobstacker.clock",()=>{const n=i()
if(!n.enabled)return
if(e.currentTick<b)return
b=e.currentTick+Math.max(20,Math.round(20*n.intervalSeconds))
const o=a[k%a.length]
let s
k++
try{s=t.getDimension(o)}catch(e){return void r("upkeep.mobstacker.dimension",e)}try{sweepDimension(s,n)}catch(e){r("upkeep.mobstacker.sweep",e)}}),t.afterEvents.entityDie.subscribe(e=>{try{const t=e.deadEntity
if(!t)return
let n
try{n=t.getDynamicProperty(COUNT_KEY)}catch{n=void 0}if("number"!=typeof n||n<=1)return
const r=t.dimension,o={...t.location},a=t.typeId
m(r.spawnEntity(a,o),n-1)}catch(e){r("upkeep.mobstacker.death",e)}})
export async function openMobStackerSettings(e,t){const n=i(),r=await o(e,{title:"Mob Stacker",fields:[{key:"enabled",type:"toggle",label:"Enabled",value:n.enabled},{key:"radius",type:"slider",label:"Merge radius (blocks)",min:1,max:16,step:1,value:n.radius},{key:"intervalSeconds",type:"slider",label:"Check every (seconds)",min:1,max:30,step:1,value:n.intervalSeconds},{key:"maxStack",type:"slider",label:"Max stack size",min:2,max:64,step:2,value:n.maxStack},{key:"allowTypes",type:"text",label:"Allow only these types (blank = all)",value:n.allowTypes.join(", ")},{key:"denyTypes",type:"text",label:"Never stack these types",value:n.denyTypes.join(", ")}],submit:"Save"})
return r?(l({enabled:!!r.enabled,radius:Math.max(1,Math.round(Number(r.radius)||1)),intervalSeconds:Math.max(1,Math.round(Number(r.intervalSeconds)||1)),maxStack:Math.max(2,Math.round(Number(r.maxStack)||2)),allowTypes:c(r.allowTypes),denyTypes:c(r.denyTypes)}),t?.()):t?.()}