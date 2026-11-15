import{system as e,world as t}from"@minecraft/server"
import{every as n,warnThrottled as a}from"../core/events.js"
import{modal as r}from"../core/ui.js"
import{DIM_IDS as o,prettyId as c}from"../core/util.js"
import{itemStackerSettings as s,setItemStacker as i}from"./store.js"
function l(e,t){return Math.hypot(e.x-t.x,e.y-t.y,e.z-t.z)}function u(e,t,n){const r=t[0].stack,o=Math.max(1,r.maxAmount||64)
let s=t.reduce((e,t)=>e+t.stack.amount,0)
const i=t[0].entity.location,l=[]
for(;s>0;){const e=Math.min(o,s),t=r.clone()
t.amount=e,l.push(t),s-=e}if(l.length>=t.length)return
const u=[]
try{for(const t of l)u.push(e.spawnItem(t,i))}catch(e){a("upkeep.itemstacker.spawn",e)
for(const e of u)try{e.remove()}catch(e){a("upkeep.itemstacker.rollback",e)}return}n&&u.forEach((e,t)=>{var n,r
if(e&&!(l[t].amount<=1))try{e.nameTag=(n=l[t],r=l[t].amount,`${c(n.typeId)} §7x${r}`)}catch(e){a("upkeep.itemstacker.nametag",e)}})
for(const e of t)try{e.entity.remove()}catch(e){a("upkeep.itemstacker.removeOld",e)}}export function sweepDimension(e,t,n){const r=function(e){let t
try{t=e.getEntities({type:"minecraft:item"})}catch(e){return a("upkeep.itemstacker.scan",e),[]}const n=[]
for(const e of t.slice(0,300)){let t
try{t=e.getComponent("minecraft:item")?.itemStack}catch{t=void 0}t&&n.push({entity:e,stack:t})}return n}(e)
for(;r.length>1;){const a=r.shift(),o=[a]
for(let e=r.length-1;e>=0;e--){const n=r[e]
let c
try{c=a.stack.isStackableWith(n.stack)}catch{c=!1}c&&(l(a.entity.location,n.entity.location)>t||(o.push(n),r.splice(e,1)))}o.length>1&&u(e,o,n)}}let m=0,p=0
n(20,"upkeep.itemstacker.clock",()=>{const n=s()
if(!n.enabled)return
if(e.currentTick<p)return
p=e.currentTick+Math.max(20,Math.round(20*n.intervalSeconds))
const r=o[m%o.length]
let c
m++
try{c=t.getDimension(r)}catch(e){return void a("upkeep.itemstacker.dimension",e)}try{sweepDimension(c,n.radius,n.labelCounts)}catch(e){a("upkeep.itemstacker.sweep",e)}})
export async function openItemStackerSettings(e,t){const n=s(),a=await r(e,{title:"Item Stacker",fields:[{key:"enabled",type:"toggle",label:"Enabled",value:n.enabled},{key:"radius",type:"slider",label:"Merge radius (blocks)",min:1,max:12,step:1,value:n.radius},{key:"intervalSeconds",type:"slider",label:"Check every (seconds)",min:1,max:30,step:1,value:n.intervalSeconds},{key:"labelCounts",type:"toggle",label:"Show a count label on merged stacks",value:n.labelCounts}],submit:"Save"})
return a?(i({enabled:!!a.enabled,radius:Math.max(1,Math.round(Number(a.radius)||1)),intervalSeconds:Math.max(1,Math.round(Number(a.intervalSeconds)||1)),labelCounts:!!a.labelCounts}),t?.()):t?.()}