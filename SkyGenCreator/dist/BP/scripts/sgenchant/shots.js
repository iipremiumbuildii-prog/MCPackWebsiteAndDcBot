import{EnchantmentTypes as t,EquipmentSlot as e,ItemStack as n,system as i,world as r}from"@minecraft/server"
import{warnThrottled as o}from"../core/events.js"
import{acExempt as c}from"../anticheat/movement_exempt.js"
import{F as a}from"./data.js"
import{activeLevels as s}from"./active.js"
const f=5*Math.PI/180,u=3.15,l=new Map,m=new Map,d=new Map,p=new Map,y=new Map,h=new Map,g=new Map,w=new Map,v=()=>i.currentTick,k=t=>!!t&&v()-t.tick<=3,b=t=>"minecraft:player"===t?.typeId
function x(t){try{return"creative"===String(t.getGameMode()).toLowerCase()}catch{return!1}}function I(e,n){try{const i=t.get(`minecraft:${n}`)
return i&&e?.getComponent("minecraft:enchantable")?.getEnchantment(i)?.level||0}catch{return 0}}function M(t,e){const n=t.getComponent("minecraft:inventory")?.container,i=n?n.addItem(e):e
i&&t.dimension.spawnItem(i,t.location)}function j(t,e,n,i,r){const o=t.spawnEntity("minecraft:arrow",e)
g.set(o.id,v()),r||h.set(o.id,v())
const c=o.getComponent("minecraft:projectile")
return c&&(c.owner=n,c.shoot(i)),o}export function fan(t,e,n,i,r){if(!(r>0)||Math.hypot(n.x,n.y,n.z)<.001)return 0
!function(){const t=v()
for(const e of[h,g])if(e.size>256)for(const[n,i]of e)t-i>1200&&e.delete(n)}()
let c=0
for(let a=1;a<=r;a++){const r=Math.ceil(a/2)*f*(a%2?1:-1),s=Math.cos(r),u=Math.sin(r)
try{j(t,e,i,{x:n.x*s-n.z*u,y:n.y,z:n.x*u+n.z*s},!1),c++}catch(t){o("sgenchant.multishot",t)
break}}return c}function z(t,e){h.set(e.id,v()),M(t,new n("minecraft:arrow",1))}function E(t,e,n){w.set(t.id,{player:e,stack:n.stack,level:n.level,entity:t}),i.runTimeout(()=>bringBack(t.id),200)}export function onProjectileSpawn(t){const e=t?.typeId
if("minecraft:arrow"!==e&&"minecraft:thrown_trident"!==e)return
if(g.has(t.id))return
const n=function(t){try{return t.getComponent("minecraft:projectile")?.owner}catch{return}}(t)
if(!b(n))return
const r=s(n)
if("minecraft:arrow"===e){if(r.infinity&&!x(n)){const e=l.get(n.id)
k(e)?(l.delete(n.id),e.realInfinity||z(n,t)):m.set(n.id,{tick:v(),entity:t})}return void(r.multishot&&function(t,e,n){i.run(()=>{try{t.isValid&&fan(t.dimension,t.location,t.getVelocity(),e,n)}catch(t){o("sgenchant.multishot",t)}})}(t,n,a.multishot(r.multishot)))}const c=d.get(n.id)
k(c)?(d.delete(n.id),E(t,n,c)):r.loyalty&&p.set(n.id,{tick:v(),entity:t})}export function bringBack(t){const e=w.get(t)
return!(!e||(w.delete(t),!e.entity.isValid||!e.player.isValid||(e.entity.remove(),M(e.player,e.stack),0)))}export function onProjectileHit(t){if(!t)return
const e=t.id
h.delete(e)&&(g.delete(e),i.run(()=>{try{t.isValid&&t.remove()}catch{}}))
const n=w.get(e)
n&&i.runTimeout(()=>bringBack(e),Math.max(1,a.loyaltyTicks(n.level)))}export function fireBolt(t,n){const i=x(t)||!!n.infinity
if(!i&&!function(t){const n=t.getComponent("minecraft:equippable"),i=n?.getEquipment(e.Offhand)
if("minecraft:arrow"===i?.typeId)return i.amount>1?(i.amount-=1,n.setEquipment(e.Offhand,i)):n.setEquipment(e.Offhand,void 0),!0
const r=t.getComponent("minecraft:inventory")?.container
if(!r)return!1
for(let t=0;t<r.size;t++){const e=r.getItem(t)
if("minecraft:arrow"===e?.typeId)return e.amount>1?(e.amount-=1,r.setItem(t,e)):r.setItem(t,void 0),!0}return!1}(t))return
const r=t.getViewDirection(),o=t.getHeadLocation(),c={x:o.x+.6*r.x,y:o.y+.6*r.y-.1,z:o.z+.6*r.z},s={x:r.x*u,y:r.y*u,z:r.z*u},f=j(t.dimension,c,t,s,!i)
return n.multishot&&fan(t.dimension,c,s,t,a.multishot(n.multishot)),f}export function onStartUse(t){b(t.source)&&"minecraft:crossbow"===t.itemStack?.typeId&&y.set(t.source.id,v())}export function onRelease(t){const e=t.source,n=t.itemStack
if(!b(e)||!n)return
if("minecraft:crossbow"===n.typeId){const t=y.get(e.id)
y.delete(e.id)
const i=s(e)
if(!i.quick_charge||void 0===t)return
const r=v()-t,o=25-5*I(n,"quick_charge")
return void(r>=a.chargeTicks(i.quick_charge)&&r<o&&fireBolt(e,i))}if("minecraft:bow"===n.typeId){const t=I(n,"infinity")>0,i=m.get(e.id)
return void(k(i)?(m.delete(e.id),t||z(e,i.entity)):l.set(e.id,{tick:v(),realInfinity:t}))}if("minecraft:trident"!==n.typeId)return
const i=s(e)
if(i.loyalty){const t={tick:v(),stack:n.clone(),level:i.loyalty},r=p.get(e.id)
k(r)?(p.delete(e.id),E(r.entity,e,t)):d.set(e.id,t)}if(i.riptide){const t=e.getViewDirection(),n=a.riptide(i.riptide)
c(e,"move",80),e.applyKnockback({x:t.x*n,z:t.z*n},Math.max(.3,t.y*n))}}let S=!1
export function wireShots(){if(S)return
S=!0
const t=(t,e)=>n=>{try{e(n)}catch(e){o(t,e)}}
r.afterEvents.entitySpawn.subscribe(t("sgenchant.shots",t=>onProjectileSpawn(t.entity))),r.afterEvents.itemStartUse.subscribe(t("sgenchant.charge",onStartUse)),r.afterEvents.itemReleaseUse.subscribe(t("sgenchant.release",onRelease)),r.afterEvents.projectileHitBlock.subscribe(t("sgenchant.hitBlock",t=>onProjectileHit(t.projectile))),r.afterEvents.projectileHitEntity.subscribe(t("sgenchant.hitEntity",t=>onProjectileHit(t.projectile))),r.afterEvents.playerLeave.subscribe(t=>{for(const e of[l,m,d,p,y])e.delete(t.playerId)})}