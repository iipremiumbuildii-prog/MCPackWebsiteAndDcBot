import{EntityDamageCause as t,system as e,world as n}from"@minecraft/server"
import{safe as r,warnThrottled as i}from"../core/events.js"
import{suspendHud as o}from"../hud/hud.js"
import{canHarm as c,castBlocked as a,isAlly as s,isOurProjectile as l}from"./abilities_safety.js"
import{RELICS as u}from"./relics_data.js"
import{getClassId as f}from"./state.js"
import{isTester as d}from"./testers.js"
export const BOW_ID="sg:sorc_bow"
export const HURT_GAP=10
const m=new Map,p=new Map,h=new Map
function y(t){const n=m.get(t)
return void 0===n||e.currentTick>=n}function g(t,n){const r=e.currentTick
if(m.size>=256)for(const[t,e]of m)e<=r&&m.delete(t)
m.set(t,r+Math.round(20*n))}export function forgetRelics(t){if(void 0===t)return m.clear(),p.clear(),void h.clear()
for(const e of m.keys())e.startsWith(`${t}|`)&&m.delete(e)
p.delete(t)}function w(t){try{return t.getComponent("minecraft:inventory")?.container?.getItem(t.selectedSlotIndex)?.typeId}catch{return}}function x(t,e){return e.cls===f(t)||d(t)}export function relicOf(t){if("minecraft:player"!==t?.typeId||!t.isValid)return
const e=u[w(t)]
return e&&x(t,e)&&!a(t)?e:void 0}function b(t){try{return t.getComponent("minecraft:health")}catch{return}}function k(t){try{return t?.typeId}catch{return}}export function isBehind(t,e,n){const r=function(t){try{const e=t.getViewDirection(),n=Math.hypot(e.x,e.z)
if(n>1e-6)return{x:e.x/n,z:e.z/n}
const r=t.getRotation().y*Math.PI/180
return{x:-Math.sin(r),z:Math.cos(r)}}catch{return}}(e),i=t.location.x-e.location.x,o=t.location.z-e.location.z,c=Math.hypot(i,o)
return!(!r||c<1e-6)&&-(r.x*i+r.z*o)/c>=Math.cos(n*Math.PI/180)}function v(t,e){try{o(t,30),t.onScreenDisplay.setActionBar(e)}catch(t){i("classes.relic.bar",t)}}function $(t,e,n,r=1){try{t.spawnParticle(e,{x:n.x,y:n.y+r,z:n.z})}catch{}}function M(t,e,n,r=0){try{t.addEffect(e,Math.round(20*n),{amplifier:r,showParticles:!0})}catch(t){i("classes.relic.effect",t)}}function _(t,e){const n=b(t)
if(!n||n.currentValue<=0)return!1
try{return n.setCurrentValue(Math.min(n.effectiveMax,n.currentValue+e)),!0}catch(t){return i("classes.relic.heal",t),!1}}function E(n,r,o,a=0){const s=()=>{try{n.isValid&&c(n,r)&&r.applyDamage(o,{cause:t.magic,damagingEntity:n})}catch(t){i("classes.relic.damage",t)}}
a>0?e.runTimeout(s,a):s()}const I={backstab:function(t,e,n,r){const i=`${t.id}|backstab|${e.id}`
if(!isBehind(t,e,n.cone)||!y(i))return!1
g(i,n.targetCooldown),M(e,"blindness",n.blindSeconds)
const o=Math.max(0,Number(r)||0)*n.extra
return o>0&&E(t,e,o,10),$(e.dimension,"minecraft:critical_hit_emitter",e.location),v(t,`§7${n.name}! §f+${Math.round(100*n.extra)}%`),!0},reap:function(t,e,n){let r=!1
const i=`${t.id}|reap|${e.id}`
y(i)&&(g(i,n.targetCooldown),M(e,"wither",n.witherSeconds,n.witherAmplifier),$(e.dimension,"minecraft:basic_smoke_particle",e.location),r=!0)
const o=`${t.id}|reapheal`
return function(t){const e=b(t)
return!!e&&e.currentValue<=0}(e)&&y(o)&&_(t,n.killHeal)&&(g(o,n.healCooldown),$(t.dimension,"minecraft:heart_particle",t.location,2),v(t,`§d${n.name}§7: §c+${n.killHeal/2} hearts`),r=!0),r},mend:function(t,e,n){const r=`${t.id}|mend`
if(!y(r))return!1
g(r,n.cooldown)
let i=0
for(const e of t.dimension.getPlayers({location:t.location,maxDistance:n.radius}))s(t,e)&&_(e,n.heal)&&(i++,$(e.dimension,"minecraft:endrod",e.location,1.2))
return v(t,`§e${n.name}§7: ${i} healed`),!0},tempest:function(t,n,r){const i=`${t.id}|tempest`
if(!y(i))return!1
const o=e.currentTick,a=(p.get(t.id)??[]).filter(t=>o-t<20*r.window)
if(a.push(o),a.length<r.hits)return p.set(t.id,a),!1
p.delete(t.id),g(i,r.cooldown)
const s=n.location
for(const e of n.dimension.getEntities({location:s,maxDistance:r.radius}))c(t,e)&&(M(e,"levitation",r.levitateSeconds),E(t,e,r.damage,e.id===n.id?10:0))
return $(n.dimension,"minecraft:knockback_roar_particle",s,.2),v(t,`§b${r.name}!`),!0}}
export function relicHurtAfter(e){const n=e.damageSource
if(n?.cause!==t.entityAttack)return!1
const r=n.damagingEntity,i=e.hurtEntity
if(!i||!r||r.id===i.id)return!1
const o=relicOf(r),a=o&&I[o.kind]
return!(!a||!c(r,i))&&a(r,i,o,e.damage)}export function relicArrowSpawn(t){const n=t.entity
if("minecraft:arrow"!==k(n))return
let r
try{r=n.getComponent("minecraft:projectile")?.owner}catch{return}if("skyburst"!==relicOf(r)?.kind)return
const i=e.currentTick
if(h.size>=256)for(const[t,e]of h)i-e>600&&h.delete(t)
h.set(n.id,i)}export function relicShotHit(t){const e=t.source
if("minecraft:player"!==e?.typeId)return!1
const n=t.projectile
if(l(n))return!1
const r=k(n)
if(void 0!==r&&"minecraft:arrow"!==r)return!1
const i=function(t){try{return t?.id}catch{return}}(n),o=void 0!==i&&h.delete(i),s=u[BOW_ID]
if(!x(e,s)||a(e))return!1
if(!o&&w(e)!==BOW_ID)return!1
const f=t.getEntityHit?.()?.entity
return!(!f||!c(e,f))&&function(t,e,n,r,i){const o=`${t.id}|skyburst`
if(!y(o))return!1
g(o,i.cooldown)
for(const o of r.getEntities({location:n,maxDistance:i.radius}))o.id!==e.id&&c(t,o)&&E(t,o,i.damage)
return $(r,"minecraft:large_explosion",n,0),v(t,`§a${i.name}!`),!0}(e,f,t.location??f.location,t.dimension??f.dimension,s)}let z=!1
export function initRelics(){z||(z=!0,n.afterEvents.entityHurt.subscribe(r("classes.relic.hurt",relicHurtAfter)),n.afterEvents.entitySpawn.subscribe(r("classes.relic.spawn",relicArrowSpawn)),n.afterEvents.projectileHitEntity.subscribe(r("classes.relic.shot",relicShotHit)),n.afterEvents.playerLeave.subscribe(t=>forgetRelics(t.playerId)))}