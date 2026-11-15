import{EquipmentSlot as e,system as t,world as n}from"@minecraft/server"
import{getPlayerData as i,setPlayerData as o}from"../core/db.js"
import{every as r,safe as s,warnThrottled as c}from"../core/events.js"
import{err as a,ok as p}from"../core/ui.js"
import{buildItem as f,snapshotItem as d}from"../world/kits.js"
import{keepsInventory as m}from"./perks.js"
const l=[1,2,4,8],u="perkkeep",h=new Map,k=new Map
function g(){const e=t.currentTick,i=new Set
for(const t of n.getAllPlayers())if(m(t)){i.add(t.id)
try{const n=new Set
for(const e of t.dimension.getEntities({type:"minecraft:item",location:t.location,maxDistance:16}))n.add(e.id)
const i=h.get(t.id)??[]
for(i.push({tick:e,ids:n});i.length>3;)i.shift()
h.set(t.id,i)}catch(e){c("perkshop.keepinv.scan",e)}}for(const e of h.keys())i.has(e)||h.delete(e)}export function startKeepInventory(){r(4,"perkshop.keepinv.scan",g)}const v=[{re:/(_helmet|_skull|_head)$/,slot:e.Head},{re:/(_chestplate|elytra)$/,slot:e.Chest},{re:/_leggings$/,slot:e.Legs},{re:/_boots$/,slot:e.Feet}]
function y(e,t){try{const n=v.find(e=>e.re.test(t.typeId))?.slot,i=n?e.getComponent("minecraft:equippable"):void 0
if(i&&!i.getEquipment(n)&&i.setEquipment(n,t))return
const o=e.getComponent("minecraft:inventory")?.container?.addItem(t)??t
o&&e.dimension.spawnItem(o,e.location)}catch(n){c("perkshop.keepinv.give",n)
try{e.dimension.spawnItem(t,e.location)}catch{}}}function w(e,t){try{o(e,u,t.length?t.map(d).filter(Boolean):void 0)}catch(e){c("perkshop.keepinv.fallback",e)}}function b(e){return n.getAllPlayers().find(t=>t.id===e)}function I(e){const t=k.get(e),n=b(e)
if(!t||!n)return
const i=t.items
t.items=[],t.left<=0&&k.delete(e),w(n,[])
for(const e of i)y(n,e)
t.given+=i.length,t.left<=0&&t.given>0&&p(n,`Keep Inventory: your items are back (${t.given} stacks).`)}function E(e,t,n,i,o){let r=0
try{for(const e of n.getEntities({type:"minecraft:item",location:i,maxDistance:6})){if(o.has(e.id))continue
o.add(e.id)
const n=e.getComponent("minecraft:item")?.itemStack
if(n){try{e.remove()}catch(e){c("perkshop.keepinv.remove",e)
continue}t.items.push(n),r++}}}catch(e){c("perkshop.keepinv.sweep",e)}t.left--
const s=b(e)
if(t.respawned)return I(e)
r&&s&&w(s,t.items)}export function keepOnDeath(e){const n=new Set(function(e,t){const n=h.get(e)??[]
for(let e=n.length-1;e>=0;e--)if(n[e].tick<=t-2)return n[e].ids}(e.id,t.currentTick)??[]),i=k.get(e.id)??{items:[],left:0,respawned:!1,given:0}
i.left+=l.length,i.respawned=!1,k.set(e.id,i)
const o=e.dimension,r={...e.location},s=e.id
for(const e of l)t.runTimeout(()=>E(s,i,o,r,n),e)}export function heldKeepCount(e){return k.get(e)?.items.length??0}export function forgetKeptItems(e){k.delete(e.id),h.delete(e.id),o(e,u,void 0)}n.afterEvents.entityDie.subscribe(s("perkshop.keepinv.die",e=>{const t=e.deadEntity
"minecraft:player"===t?.typeId&&m(t)&&keepOnDeath(t)})),n.afterEvents.playerSpawn.subscribe(s("perkshop.keepinv.spawn",e=>{const t=e.player,n=k.get(t.id)
if(n)return n.respawned=!0,void I(t.id)
if(!e.initialSpawn)return
const o=i(t,u,void 0)
if(Array.isArray(o)&&o.length){w(t,[])
for(const e of o){const n=f(e)
n&&y(t,n)}a(t,"The server restarted before you respawned - your kept items are back, minus their damage bars.")}}))
