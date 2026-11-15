import{EntityDamageCause as t,system as e,world as n}from"@minecraft/server"
import{safe as i,warnThrottled as o}from"../core/events.js"
import{acExempt as a}from"../anticheat/movement_exempt.js"
import{DAMAGE_CAP as r,F as c}from"./data.js"
import{activeLevels as s}from"./active.js"
const l=new Set("zombie zombie_villager zombie_villager_v2 husk drowned skeleton stray wither_skeleton bogged parched zombie_pigman zoglin phantom wither skeleton_horse zombie_horse zombie_nautilus camel_husk".split(" ").map(t=>`minecraft:${t}`)),h=new Set(["spider","cave_spider","silverfish","endermite","bee"].map(t=>`minecraft:${t}`)),p=new Set("guardian elder_guardian dolphin squid glow_squid cod salmon pufferfish tropicalfish turtle axolotl drowned nautilus tadpole".split(" ").map(t=>`minecraft:${t}`)),f=new Set("item xp_orb arrow thrown_trident snowball egg ender_pearl fishing_hook lightning_bolt armor_stand painting leash_knot boat chest_boat minecart tnt falling_block wind_charge_projectile".split(" ").map(t=>`minecraft:${t}`)),u=new Set(["override","selfDestruct","none","void"]),m=new Set(["fire","fireTick","lava","magma","campfire","soulCampfire"]),d=new Set(["blockExplosion","entityExplosion"]),g=new Set(["entityAttack","maceSmash"])
let y=Math.random
export function setCombatRandom(t){y="function"==typeof t?t:Math.random}let _=0
export function scriptedDamage(t,e,n){_++
try{return t.applyDamage(Math.min(r,Math.max(0,e)),n)}catch(t){return o("sgenchant.damage",t),!1}finally{_--}}const x=t=>"minecraft:player"===t?.typeId,b=t=>{for(const e in t)return!0
return!1}
export function reductionFor(t,e){let n=c.protection(t.protection??0)
return m.has(e)&&(n+=c.specific(t.fire_protection??0)),d.has(e)&&(n+=c.specific(t.blast_protection??0)),"projectile"===e&&(n+=c.specific(t.projectile_protection??0)),"fall"===e&&(n+=c.featherFalling(t.feather_falling??0)),Math.max(0,Math.min(1,n))}export function extraDamage(t,e,n,i){const o=g.has(e),a="projectile"===e
if(!o&&!a)return 0
const s=i?.typeId
let f=0
o&&(f+=c.sharpness(t.sharpness??0),l.has(s)&&(f+=c.vsType(t.smite??0)),h.has(s)&&(f+=c.vsType(t.bane_of_arthropods??0)),f+=c.breach(n,t.breach??0),"maceSmash"===e&&(f+=c.density(t.density??0))),a&&(f+=c.power(n,t.power??0))
let u=!1
try{u=p.has(s)||!0===i?.isInWater}catch{u=!1}return u&&(f+=c.vsType(t.impaling??0)),Math.max(0,Math.min(r,f))}function k(t,e,n){if(!e.isValid||!(n.h>0||n.v>0))return
let i=e.location.x-t.x,o=e.location.z-t.z
const r=Math.hypot(i,o)
r<.001?(i=0,o=0):(i/=r,o/=r),x(e)&&a(e,"move",60),e.applyKnockback({x:i*n.h,z:o*n.h},n.v)}function z(t){const e=Math.hypot(t?.x??0,t?.y??0,t?.z??0)
return e>1e-6?{x:t.x/e,y:t.y/e,z:t.z/e}:void 0}function v(t){for(const e of t)try{e()}catch(t){o("sgenchant.hit",t)}}function w(e,n,i,o){if(!e.thorns||"entityAttack"!==n||!i?.isValid||i.id===o.id)return
const a=c.thorns(e.thorns)
return()=>i.isValid&&scriptedDamage(i,a,{cause:t.thorns,damagingEntity:o})}export function onHurtBefore(t){if(t.cancel||_>0)return
const n=t.damageSource,i=String(n?.cause??"")
if(u.has(i))return
const o=t.hurtEntity,a=n?.damagingEntity,r=x(a)&&a.id!==o?.id
if(!o||!r&&!x(o))return
if(r){const e=s(a)
if(b(e)){const n=extraDamage(e,i,t.damage,o)
n>0&&(t.damage+=n)}}if(!x(o))return
const c=s(o)
if(!b(c))return
let l=!1
"magma"===i&&c.frost_walker&&(l=!0)
const h=reductionFor(c,i)
if(h>=1?l=!0:h>0&&(t.damage*=1-h),!l)return
t.cancel=!0
const p=w(c,i,a,o)
p&&e.run(()=>v([p]))}export function onHurtAfter(e){if(_>0)return
const n=e.damageSource,i=String(n?.cause??"")
if(u.has(i))return
const o=e.hurtEntity,r=n?.damagingEntity,l=x(r)&&r.id!==o?.id
if(!o||!l&&!x(o))return
const p=[]
if(l){const l=s(r)
b(l)&&p.push(...function(e,n,i,o,r,s){const l=[],p="projectile"===n
if(g.has(n)){if(e.fire_aspect&&l.push(()=>o.isValid&&o.setOnFire(c.fireSeconds(4,e.fire_aspect),!0)),e.knockback&&l.push(()=>k(i.location,o,c.knock(e.knockback))),e.bane_of_arthropods&&h.has(o.typeId)){const t=Math.min(1200,Math.round(20*(1+.5*e.bane_of_arthropods)))
l.push(()=>o.isValid&&o.addEffect("slowness",t,{amplifier:3}))}e.lunge&&l.push(()=>{i.isValid&&(a(i,"move",60),k({x:2*i.location.x-o.location.x,z:2*i.location.z-o.location.z},i,{h:c.lunge(e.lunge),v:.1}))}),e.wind_burst&&"maceSmash"===n&&l.push(()=>{i.isValid&&(a(i,"move",80),i.applyKnockback({x:0,z:0},c.windBurst(e.wind_burst)))})}if(p){if(e.flame&&l.push(()=>o.isValid&&o.setOnFire(c.fireSeconds(5,e.flame),!0)),e.punch){const t=r?.isValid?{...r.location}:i.location
l.push(()=>k(t,o,c.knock(e.punch)))}if(e.channeling&&y()<c.channelChance(e.channeling)&&l.push(()=>o.isValid&&o.dimension.spawnEntity("minecraft:lightning_bolt",o.location)),e.piercing){let n
try{n=z(r?.getVelocity?.())}catch{n=void 0}n??=z({x:o.location.x-i.location.x,y:0,z:o.location.z-i.location.z}),n&&l.push(()=>function(e,n,i,o,a){if(!(o>0&&n.isValid))return 0
const r=n.location,c=[]
for(const t of n.dimension.getEntities({location:r,maxDistance:8})){if(t.id===n.id||t.id===e.id||x(t)||f.has(t.typeId))continue
const o={x:t.location.x-r.x,y:t.location.y-r.y,z:t.location.z-r.z},a=o.x*i.x+o.y*i.y+o.z*i.z
a<=0||Math.hypot(o.x-i.x*a,o.y-i.y*a,o.z-i.z*a)<=1.5&&c.push({e:t,along:a})}c.sort((t,e)=>t.along-e.along)
let s=0
for(const{e:n}of c.slice(0,o))scriptedDamage(n,a,{cause:t.override,damagingEntity:e})&&s++
return s}(i,o,n,c.pierceCount(e.piercing),s))}}return l}(l,i,r,o,n.damagingProjectile,e.damage))}if(x(o)){const t=w(s(o),i,r,o)
t&&p.push(t)}v(p)}let S=!1
export function wireCombat(){S||(S=!0,n.beforeEvents.entityHurt?.subscribe(i("sgenchant.hurt",onHurtBefore)),n.afterEvents.entityHurt.subscribe(i("sgenchant.hit",onHurtAfter)))}