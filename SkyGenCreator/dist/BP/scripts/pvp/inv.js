import{EquipmentSlot as t,system as e,world as o}from"@minecraft/server"
import{safe as n,warnThrottled as r}from"../core/events.js"
import{getPlayerData as i,setPlayerData as s}from"../core/db.js"
import{err as c}from"../core/ui.js"
import{buildItem as a,snapshotItem as p}from"../world/kits.js"
const f=[t.Head,t.Chest,t.Legs,t.Feet,t.Offhand],m=[1,2,4,8],u="duelstash",l=new Map,d=new Map
function h(t){return t.getComponent("minecraft:inventory")?.container}function v(t,e){try{const o=h(t)?.addItem(e)??e
o&&t.dimension.spawnItem(o,t.location)}catch(o){r("pvp.inv.give",o)
try{t.dimension.spawnItem(e,t.location)}catch{}}}export function hasStash(t){return l.has(t)}export function stashInventory(t){const e=h(t),o=t.getComponent("minecraft:equippable"),n=[]
if(e){for(let t=0;t<e.size;t++){const o=e.getItem(t)
o&&n.push(o)}e.clearAll()}const i=[]
if(o)for(const t of f){const e=o.getEquipment(t)
e&&i.push([t,e]),o.setEquipment(t,void 0)}l.set(t.id,{items:n,armor:i}),function(t,e,o){try{s(t,u,{items:e.map(p).filter(Boolean),armor:o.map(([,t])=>p(t)).filter(Boolean)})}catch(t){r("pvp.inv.fallback.write",t)}}(t,n,i)}export function restoreStash(t){const e=l.get(t.id)
if(!e)return!1
l.delete(t.id)
const o=h(t),n=t.getComponent("minecraft:equippable")
if(o?.clearAll(),n)for(const t of f)n.setEquipment(t,void 0)
for(const[o,r]of e.armor)n?.setEquipment(o,r)||v(t,r)
for(const o of e.items)v(t,o)
return g(t),!0}export function heldDropCount(t){return d.get(t)?.length??0}export function returnDrops(t){const e=d.get(t.id)
if(d.delete(t.id),!e?.length)return!1
for(const o of e)v(t,o)
return!0}export function forgetDrops(t){d.delete(t)}export function dropStash(t){l.delete(t),d.delete(t)}export function dropStashSnapshot(t){l.has(t.id)||g(t)}export function sweepDrops(t,o,n,i,s){const c={x:o.x,y:o.y,z:o.z}
m.forEach((o,a)=>{e.runTimeout(()=>{try{for(const e of t.getEntities({type:"minecraft:item",location:c,maxDistance:6})){const t=e.getComponent("minecraft:item")?.itemStack
t&&!i&&(d.has(n)||d.set(n,[]),d.get(n).push(t)),e.remove()}}catch(t){r("pvp.inv.sweep",t)}a===m.length-1&&s?.()},o)})}function g(t){try{s(t,u,void 0)}catch(t){r("pvp.inv.fallback.clear",t)}}o.afterEvents.playerSpawn.subscribe(n("pvp.inv.recover",t=>{if(!t.initialSpawn)return
const e=t.player
if(l.has(e.id))return
const o=i(e,u,void 0)
if(!o)return
g(e)
const n=[...o.armor??[],...o.items??[]]
for(const t of n){const o=a(t)
o&&v(e,o)}n.length&&c(e,"The server restarted during your duel — your own items are back, minus their damage bars.")}))
