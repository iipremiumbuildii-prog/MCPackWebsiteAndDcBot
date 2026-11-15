import{EntityDamageCause as e,system as t}from"@minecraft/server"
import{warnThrottled as n}from"../core/events.js"
import{canHarm as r,castBlocked as i,effectName as a,errorText as o,isAlly as c,isFriendlyEffect as s,isHarmfulEffect as l,OWNER_PROP as u,PROJ_TAG as f,rememberOwner as p,seesErrors as y,withReason as m}from"./abilities_safety.js"
import{blink as d}from"./abilities_blink.js"
import{fallGrace as h,setMark as g}from"./abilities_passive.js"
import{dropShot as x,summonWolves as b,trackShot as k}from"./abilities_summons.js"
import{acExempt as w}from"../anticheat/movement_exempt.js"
export const PROJECTILES=["minecraft:arrow","sg:ember_bolt","minecraft:snowball","minecraft:wind_charge_projectile"]
const z={"sg:ember_bolt":{entity:"minecraft:arrow"}},M=[1,3],_=["minecraft:item","minecraft:xp_orb"]
function v(e,t,n,r){const i=Number(e)
return Number.isFinite(i)?Math.min(n,Math.max(t,i)):r}function j(e,t,n,r){return Math.round(v(e,t,n,r))}export function clampStep(e){switch(e?.type){case"dash":return{type:"dash",power:v(e.power,.5,2.5,1)}
case"leap":return{type:"leap",power:v(e.power,.5,2,1)}
case"aoe_damage":{const t=!0===e.knockback?1:v(e.knockback,0,2,0),n=v(e.fire,0,8,0)
return{type:"aoe_damage",radius:v(e.radius,1,6,4),damage:v(e.damage,0,8,4),knockback:t,fire:n}}case"projectile":{const t=function(e){if("string"!=typeof e)return
const t=e.includes(":")?e.toLowerCase():`minecraft:${e.toLowerCase()}`
return PROJECTILES.includes(t)?t:void 0}(e.entity)
if(!t)return
return{type:"projectile",entity:t,speed:v(e.speed,.5,3,1.5),count:j(e.count,1,5,1),spread:v(e.spread,0,30,0)}}case"effect_self":{const t=a(e.effect)
if(!s(t))return
return{type:"effect_self",effect:t,seconds:v(e.seconds,1,20,5),amplifier:j(e.amplifier,0,2,0)}}case"effect_area":{const t=a(e.effect),n="enemies"===e.target?"enemies":"allies"===e.target?"allies":void 0
if(!n||("enemies"===n?!l(t):!s(t)))return
return{type:"effect_area",effect:t,target:n,seconds:v(e.seconds,1,20,5),amplifier:j(e.amplifier,0,2,0),radius:v(e.radius,1,6,4)}}case"heal":return{type:"heal",amount:v(e.amount,0,10,4)}
case"blink":return{type:"blink",distance:v(e.distance,1,12,8)}
case"pull":return{type:"pull",radius:v(e.radius,1,6,5),power:v(e.power,.2,2,1)}
case"mark":return{type:"mark",seconds:v(e.seconds,1,20,8)}
case"summon_wolf":return{type:"summon_wolf",count:j(e.count,1,2,1),seconds:v(e.seconds,1,60,20)}
default:return}}function E(e){const t=e.getViewDirection(),n=Math.hypot(t.x,t.z)
if(n>.001)return{x:t.x/n,z:t.z/n}
const r=e.getRotation().y*Math.PI/180
return{x:-Math.sin(r),z:Math.cos(r)}}function D(e,t){const n=t*Math.PI/180,r=Math.cos(n),i=Math.sin(n)
return{x:e.x*r-e.z*i,y:e.y,z:e.x*i+e.z*r}}function T(e,t){return function(e,t){return e.dimension.getEntities({location:e.location,maxDistance:t,excludeTypes:_})}(e,t).filter(t=>r(e,t))}function L(e,t,n,r){const i=e.location.x-t.x,a=e.location.z-t.z,o=Math.hypot(i,a)||1
"minecraft:player"===e.typeId&&w(e,"move",40),e.applyKnockback({x:i/o*n,z:a/o*n},r)}function P(e,t,r){for(const i of e)try{r(i)}catch(e){n(`classes.ability.${t}`,e)}}export function clampLinger(e){if(!e||"object"!=typeof e)return
const t=v(e.damage,0,4,0)
return t>0?{pulses:j(e.pulses,1,3,1),every:v(e.every,M[0],M[1],2),damage:t,radius:v(e.radius,1,6,4)}:void 0}export function startLinger(a,o){const c=clampLinger(o)
if(!c)return 0
const s=a.dimension,l={...a.location},u=Math.round(20*c.every)
let f=c.pulses
const p=t.runInterval(()=>{let o=!1
try{o=function(t,n,a,o){return!i(t)&&t.dimension.id===n.id&&(P(n.getEntities({location:a,maxDistance:o.radius,excludeTypes:_}).filter(e=>r(t,e)),"linger",n=>n.applyDamage(o.damage,{cause:e.magic,damagingEntity:t})),!0)}(a,s,l,c)}catch(e){n("classes.ability.linger",e)}(!o||--f<=0)&&t.clearRun(p)},u)
return c.pulses}function V(e,t,r){try{return{e:e.dimension.spawnEntity(t,r)}}catch(e){return n("classes.ability.projectile",e),{err:e}}}function C(e,t,r,i){const a=function(e,t,n){const r=e.location,i=[]
Math.abs(n.x)>1e-6&&i.push(.5/Math.abs(n.x)),Math.abs(n.z)>1e-6&&i.push(.5/Math.abs(n.z)),n.y<-1e-6?i.push((t.y-r.y+.2)/-n.y):n.y>1e-6&&i.push(.4/n.y)
const a=Math.min(2.5,Math.max(1,Math.min(...i)+.05)),o={x:t.x+n.x*a,y:t.y+n.y*a,z:t.z+n.z*a}
if(o.y>=r.y+.3)return o
const c=Math.hypot(n.x,n.z),s=c>.05?{x:n.x/c,z:n.z/c}:E(e)
return{x:r.x+.8*s.x,y:r.y+1.1,z:r.z+.8*s.z}}(e,i,r)
let{e:o,err:c}=V(e,t.entity,a)
const s=o?void 0:z[t.entity]
if(s&&({e:o}=V(e,s.entity,a)),!o)return{ok:!1,err:c}
const l=e=>(n("classes.ability.projectile",e),x(o),{ok:!1,err:e})
try{o.addTag(f)}catch(y){return l(y)}try{o.setDynamicProperty(u,e.id)}catch(y){n("classes.ability.projectile.owner",y),p(o,e.id)}try{k(o,e.id)}catch(y){n("classes.ability.projectile.track",y)}const y=function(e,t,r){let i
try{i=t.getComponent("minecraft:projectile")}catch(e){n("classes.ability.projectile.component",e)}if(i){try{i.owner=e}catch(e){n("classes.ability.projectile.owner",e)}try{return void i.shoot(r,{uncertainty:0})}catch(e){n("classes.ability.projectile.shoot",e)}}try{return void t.applyImpulse(r)}catch(e){return e}}(e,o,{x:r.x*t.speed,y:r.y*t.speed,z:r.z*t.speed})
return y?l(y):{ok:!0,fallback:s?{entity:s.entity,err:c}:void 0}}function I(e,t,n){const r=Math.round(20*t.seconds),i=e.getEffect(t.effect)
i&&(i.amplifier>t.amplifier||i.amplifier===t.amplifier&&i.duration>=r)||e.addEffect(t.effect,r,{amplifier:t.amplifier,showParticles:n})}const N={dash:function(e,t){const n=E(e)
return w(e,"move",40),e.applyKnockback({x:n.x*t.power,z:n.z*t.power},.15),!0},leap:function(e,t){const n=E(e)
return w(e,"move",100),e.applyKnockback({x:n.x*t.power*.9,z:n.z*t.power*.9},.35+.35*t.power),h(e,100),!0},aoe_damage:function(t,r){const i={...t.location}
return P(T(t,r.radius),"aoe",a=>{r.damage>0&&a.applyDamage(r.damage,{cause:e.magic,damagingEntity:t}),r.fire>0&&a.isValid&&function(e,t){try{e.setOnFire(t,!0)}catch(e){n("classes.ability.aoe.fire",e)}}(a,r.fire),r.knockback>0&&a.isValid&&L(a,i,r.knockback,.2+.2*r.knockback)}),!0},projectile:function(e,t){const n=e.getHeadLocation(),r=function(e){const t=Math.hypot(e.x,e.y,e.z)
return t<1e-6?{x:0,y:0,z:1}:{x:e.x/t,y:e.y/t,z:e.z/t}}(e.getViewDirection())
let i,a,c=0
for(let o=0;o<t.count;o++){const s=C(e,t,D(r,1===t.count?0:-t.spread+2*t.spread*o/(t.count-1)),n)
s.ok?(c++,a??=s.fallback):i??=s.err}if(a&&y(e))try{e.sendMessage(`§8[SkyGen test] §7${t.entity} could not be spawned (${o(a.err,90)}), so ${a.entity} was thrown instead.`)}catch{}return c>0||m(e,"Nothing could be thrown here.",i)},effect_self:function(e,t){return I(e,t,!0),!0},effect_area:function(e,t){return P("enemies"===t.target?T(e,t.radius):function(e,t){return e.dimension.getPlayers({location:e.location,maxDistance:t}).filter(t=>c(e,t))}(e,t.radius),"effect_area",e=>I(e,t,!0)),!0},heal:function(e,t){const n=e.getComponent("minecraft:health")
return n?(n.setCurrentValue(Math.min(n.effectiveMax,n.currentValue+t.amount)),!0):"You cannot be healed."},blink:d,pull:function(e,t){const n={...e.location}
return P(T(e,t.radius),"pull",e=>{const r=Math.hypot(e.location.x-n.x,e.location.z-n.z)
L(e,n,-Math.min(t.power,.35*r),.2)}),!0},mark:function(e,t){if("function"!=typeof e.getEntitiesFromViewDirection)return"Nothing in sight."
const n=e.getEntitiesFromViewDirection({maxDistance:16,excludeTypes:_}).map(e=>e.entity).find(t=>r(e,t))
if(!n)return"No enemy in sight."
g(e,n,t.seconds)
try{const t=n.location
e.dimension.spawnParticle("minecraft:villager_angry",{x:t.x,y:t.y+2,z:t.z})}catch{}return!0},summon_wolf:b}
export function runSteps(e,t){let r,i=!1
for(const a of Array.isArray(t)?t.slice(0,4):[]){const t=clampStep(a)
if(!t){n("classes.ability.step",new Error(`unusable ability step ${JSON.stringify(a)}`))
continue}let o
try{o=N[t.type](e,t)}catch(r){n(`classes.ability.${t.type}`,r),o=m(e,"That did not work.",r)}if(!0===o)i=!0
else{if(!i)return{ok:!1,reason:"string"==typeof o?o:"That did not work."}
r??="string"==typeof o?o:"That did not work."}}return i?r?{ok:!0,note:r}:{ok:!0}:{ok:!1,reason:r??"Nothing happened."}}