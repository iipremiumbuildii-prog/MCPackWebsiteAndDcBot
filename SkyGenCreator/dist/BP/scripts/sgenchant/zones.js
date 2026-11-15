import{system as t,world as n}from"@minecraft/server"
import{warnThrottled as o}from"../core/events.js"
export const DEFER=2
const e=[],i=[],c=[],r=new Map,s=new Map,f=[]
let d=!1
export const now=()=>t.currentTick
const a=(t,n)=>(t.x-n.x)**2+(t.y-n.y)**2+(t.z-n.z)**2,p=(t,n)=>t.dimId===n.dimId&&a(t.loc,n.loc)<=t.r*t.r
function u(){const t=now()
for(;i.length&&t-i[0].tick>3;)i.shift()
for(;f.length&&t-f[0].tick>40;)f.shift()
for(let n=e.length-1;n>=0;n--)t>e[n].until&&e.splice(n,1)
for(const n of[r,s])if(n.size>128)for(const[o,e]of n)t-e>40&&n.delete(o)}export function spawnOurs(t,n,o){const e=t.spawnItem(n,o)
return e?.id&&s.set(e.id,now()),e}function m(t){const n=t.stack.typeId
return f.some(o=>o.typeId===n&&o.dimId===t.dimId&&Math.abs(o.tick-t.tick)<=8&&a(o.loc,t.loc)<=64)}function l(){d=!1
const t=now(),n=[]
for(let o=0;o<c.length;)c[o].at<=t?n.push(c.splice(o,1)[0]):o++
for(const t of n)try{!t.zone.ignoreThrown&&m(t)||t.zone.handle(t)}catch(t){o("sgenchant.drops",t)}c.length&&h()}function h(){d||(d=!0,t.runTimeout(l,2))}function y(t,n){if(!r.has(n.entity.id)){if(!n.stack){try{n.stack=n.entity.getComponent("minecraft:item")?.itemStack}catch{n.stack=void 0}if(!n.stack)return}r.set(n.entity.id,now()),c.push({...n,zone:t,at:n.tick+2}),h()}}export function openZone(t){u(),t.until=now()+t.ticks,e.push(t)
for(const n of i)p(t,n)&&y(t,n)
return t}export function onItemSpawn(t){if("minecraft:item"!==t?.typeId)return
if(s.has(t.id))return
let n
u()
try{n={entity:t,stack:void 0,tick:now(),dimId:t.dimension.id,loc:{...t.location}}}catch{return}i.push(n)
const o=e.find(t=>p(t,n))
o&&y(o,n)}export function onInventoryChange(t){const n=t.beforeItemStack
if(!n)return
const o=t.itemStack
if(!(o&&o.typeId===n.typeId&&o.amount>=n.amount))try{f.push({typeId:n.typeId,tick:now(),dimId:t.player.dimension.id,loc:{...t.player.location}})}catch{}}export function dimensionOf(t){return n.getDimension(t.dimId)}