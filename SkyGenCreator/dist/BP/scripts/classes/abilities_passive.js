import{EntityDamageCause as e,system as t,world as i}from"@minecraft/server"
import{every as n,safe as r,warnThrottled as s}from"../core/events.js"
import{addGenDropHandler as a}from"../gens/mine.js"
import{canHarm as c,castBlocked as f,effectName as o,isFriendlyEffect as u,isHarmfulEffect as p,isOurProjectile as l}from"./abilities_safety.js"
import{onClassChange as d,passiveAbility as m}from"./state.js"
export const MARK_BONUS=1.5
const y=new Map,v=new Map,g=new Map
let h=Math.random
export function setPassiveRandom(e){h="function"==typeof e?e:Math.random}function b(e,t,i,n){const r=Number(e)
return Number.isFinite(r)?Math.min(i,Math.max(t,r)):n}export function clampPassive(e){switch(e?.type){case"on_hit_effect":{const t=o(e.effect)
if(!p(t)&&!u(t))return
const i=Number(e.chance),n=b(i>1?i/100:i,0,1,.2)
return{type:e.type,effect:t,seconds:b(e.seconds,1,20,4),amplifier:Math.round(b(e.amplifier,0,2,0)),chance:n}}case"lifesteal":return{type:e.type,percent:b(e.percent,0,15,5)}
case"fall_immunity":case"sneak_invis":return{type:e.type}
case"low_hp_effect":{const t=o(e.effect)
if(!u(t))return
return{type:e.type,below:b(e.below,1,19,6),effect:t,amplifier:Math.round(b(e.amplifier,0,2,0))}}case"gen_bonus":return{type:e.type,percent:b(e.percent,0,10,5)}
default:return}}export function passiveOf(e){if("minecraft:player"!==e?.typeId||!e.isValid)return
const i=t.currentTick,n=y.get(e.id)
if(n&&i-n.tick<20)return n.p
let r
try{r=f(e)?void 0:clampPassive(m(e)?.passive)}catch(e){s("classes.passive.read",e)}return y.set(e.id,{tick:i,p:r}),r}export function forgetPassive(e){y.delete(e)}export function setMark(e,i,n){v.set(e.id,{targetId:i.id,until:t.currentTick+Math.round(20*n)})}export function markOf(e){const i=v.get(e)
if(i&&t.currentTick<i.until)return i
v.delete(e)}export function fallGrace(e,i){g.set(e.id,t.currentTick+i)}function _(e){return"minecraft:player"===e?.typeId}function k(t){return t?.cause===e.entityAttack||t?.cause===e.projectile&&!l(t.damagingProjectile)}function x(e){try{return e.getComponent("minecraft:health")}catch{return}}function M(e,t){const i=x(e)
i&&!(i.currentValue<=0)&&t>0&&i.setCurrentValue(Math.min(i.effectiveMax,i.currentValue+t))}function w(e,t,i,n){const r=e.getEffect(t)
r&&(r.amplifier>i||r.amplifier===i&&r.duration>=n)||e.addEffect(t,n,{amplifier:i,showParticles:!1})}function E(e){return"fall_immunity"===passiveOf(e)?.type||!!function(e){const i=g.get(e.id)
return void 0!==i&&(t.currentTick<i||(g.delete(e.id),!1))}(e)&&(g.delete(e.id),!0)}let O=!1
export function passiveHurtBefore(i){const n=i.hurtEntity,r=i.damageSource
if(r?.cause===e.fall&&_(n)&&E(n))return void(i.cancel=!0)
const s=r?.damagingEntity
if(!_(s)||!k(r))return
const a=markOf(s.id)
a&&a.targetId===n?.id&&c(s,n)&&(v.delete(s.id),i.damage=1.5*i.damage,t.run(()=>P(n)))}function P(e){try{if(!e.isValid)return
const t=e.location
e.dimension.spawnParticle("minecraft:critical_hit_emitter",{x:t.x,y:t.y+1,z:t.z})}catch{}}function V(e){const t=passiveOf(e)
if("low_hp_effect"!==t?.type)return
const i=x(e)
!i||i.currentValue<=0||i.currentValue>=t.below||w(e,t.effect,t.amplifier,50)}export function passiveHurtAfter(i){const n=i.hurtEntity,r=i.damageSource,a=r?.damagingEntity
if(O||function(i,n,r,s){if(r?.cause===e.fall&&_(n)&&E(n)&&M(n,i.damage),!_(s)||!k(r))return
const a=markOf(s.id)
if(!a||a.targetId!==n?.id||!c(s,n))return
v.delete(s.id)
const f=.5*i.damage
P(n),t.runTimeout(()=>{n.isValid&&s.isValid&&n.applyDamage(f,{cause:e.magic,damagingEntity:s})},10)}(i,n,r,a),_(a)&&a.id!==n?.id&&k(r))try{!function(e,t,i){const n=passiveOf(e)
if(n&&c(e,t))if("lifesteal"===n.type)M(e,i*n.percent/100)
else if("on_hit_effect"===n.type&&h()<n.chance){const i=p(n.effect)?t:e
i.isValid&&i.addEffect(n.effect,Math.round(20*n.seconds),{amplifier:n.amplifier,showParticles:!0})}}(a,n,i.damage)}catch(e){s("classes.passive.hit",e)}_(n)&&V(n)}function I(){for(const e of i.getAllPlayers())if(e.isSneaking&&"sneak_invis"===passiveOf(e)?.type)try{w(e,"invisibility",0,15)}catch(e){s("classes.passive.invis",e)}}function H(){for(const e of i.getAllPlayers())try{V(e)}catch(e){s("classes.passive.lowhp",e)}}export function genBonus(e,t){const i=passiveOf(e)
return"gen_bonus"===i?.type&&h()<i.percent/100?[...t,...t.map(e=>e.clone())]:t}a(genBonus,e=>"gen_bonus"===passiveOf(e)?.type)
export function initPassives(){const e=i.beforeEvents
O=!!e.entityHurt,O&&e.entityHurt.subscribe(r("classes.passive.before",passiveHurtBefore)),i.afterEvents.entityHurt.subscribe(r("classes.passive.after",passiveHurtAfter)),i.afterEvents.playerLeave.subscribe(e=>{y.delete(e.playerId),v.delete(e.playerId),g.delete(e.playerId)}),d(e=>y.delete(e.id)),n(5,"classes.passive.sneak",I),n(20,"classes.passive.lowhp",H)}