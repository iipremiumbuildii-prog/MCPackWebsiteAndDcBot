import{system as t,world as e}from"@minecraft/server"
import{every as n,safe as o,warnThrottled as r}from"../core/events.js"
import{DIM_IDS as i,floorVec as c}from"../core/util.js"
import{canBuild as s}from"../world/regions.js"
import{canHarm as u,forgetOwner as a,forgetShot as m,isAbilityShot as f,isOurProjectile as l,isOurSummon as d,OWNER_PROP as y,ownerIdOf as p,PROJ_TAG as h,recordShot as g,rememberOwner as v,shotEntries as b,shotOf as x,SUMMON_TAG as w,withReason as E}from"./abilities_safety.js"
const S="sg:cls_until"
export const MAX_WOLVES=2
export const PROJ_LIFE_TICKS=200
let V=()=>Date.now()
export function setSummonClock(t){V="function"==typeof t?t:()=>Date.now()}const _=new Map
function k(t){return t?e.getAllPlayers().find(e=>e.id===t):void 0}export function removeSummon(t){try{if(!t)return
if(a(t),_.delete(t.id),!t.isValid)return
!function(t){try{const e=t.location
t.dimension.spawnParticle("minecraft:basic_smoke_particle",{x:e.x,y:e.y+.5,z:e.z})}catch{}}(t),t.remove()}catch(t){r("classes.summon.remove",t)}}function j(t){let e
try{e=Number(t.getDynamicProperty(S))}catch{e=NaN}return Number.isFinite(e)?e:_.get(t.id)?.until}function D(t){try{return t.getEntities({type:"minecraft:wolf",tags:[w]})}catch(t){return r("classes.summon.find",t),[]}}export function wolvesOf(t){return D(t.dimension).filter(e=>p(e)===t.id).sort((t,e)=>(j(t)??0)-(j(e)??0))}function T(t,e,n){try{t.addTag(w)}catch(t){return t}try{t.setDynamicProperty(y,e.id)}catch(n){r("classes.summon.owner",n),v(t,e.id)}try{t.setDynamicProperty(S,n)}catch(e){r("classes.summon.until",e),_.set(t.id,{entity:t,until:n})}try{t.triggerEvent("minecraft:ageable_grow_up")}catch{}try{if(!t.getComponent("minecraft:tameable")?.tame(e))return new Error("the wolf could not be tamed")}catch(t){return t}}export function summonWolves(t,e){const n=wolvesOf(t)
for(;n.length&&n.length+e.count>2;)removeSummon(n.shift())
const o=V()+1e3*e.seconds,i=t.location
let c,s=0
for(let n=0;n<e.count;n++){let e
try{e=t.dimension.spawnEntity("minecraft:wolf",{x:i.x+(n?.3:-.3),y:i.y,z:i.z})}catch(t){r("classes.summon.wolf",t),c??=t
continue}const u=T(e,t,o)
u?(r("classes.summon.wolf",u),c??=u,removeSummon(e)):s++}return s>0||E(t,"Your wolves could not come.",c)}export function trackShot(e,n){g(e,n,t.currentTick+200)}export function liveShots(){return b().map(([,t])=>t.entity).filter(t=>t.isValid)}export function dropShot(t){m(t),removeSummon(t)}function A(e){const n=x(e)
n&&void 0===n.doneAt&&(n.doneAt=t.currentTick,t.runTimeout(()=>m(e),2)),removeSummon(e)}function H(t,e,n){const o=k(t)
for(let t=-1;t<=1;t++)for(let r=-1;r<=1;r++)for(let i=-1;i<=1;i++){const c={x:n.x+t,y:n.y+r,z:n.z+i}
try{if("minecraft:fire"!==e.getBlock(c)?.typeId)continue
if(o&&s(o,e,c))continue
e.setBlockType(c,"minecraft:air")}catch{}}}function P(e){const n=e.projectile
if(!l(n))return
const o=p(n)
if("sg:ember_bolt"===n.typeId){const n=c(e.location),r=e.dimension
t.run(()=>H(o,r,n)),t.runTimeout(()=>H(o,r,n),5)}A(n)}function C(e){const n=e.projectile
if(!l(n))return
const o=e.getEntityHit()?.entity,r=k(p(n))
!o?.isValid||r&&u(r,o)||t.run(()=>{try{o.isValid&&o.extinguishFire(!1)}catch{}}),A(n)}function I(t){const e=function(t){const e=t?.damagingProjectile
if(l(e))return{id:p(e)}
const n=t?.damagingEntity
return"minecraft:wolf"===n?.typeId&&d(n)?{id:p(n)}:void 0}(t.damageSource)
if(!e)return!1
const n=k(e.id)
return!n||!u(n,t.hurtEntity)}export function guardHurtBefore(e){if(I(e))e.cancel=!0
else if(function(t){const e=t.hurtEntity
if(!d(e))return!1
try{const n=e.getComponent("minecraft:health")?.currentValue
return void 0!==n&&t.damage>=n}catch{return!1}}(e)){e.cancel=!0
const n=e.hurtEntity
t.run(()=>removeSummon(n))}}function z(t){const e=t.hurtEntity
if("minecraft:player"!==e?.typeId||!I(t)||!e.isValid)return
const n=e.getComponent("minecraft:health")
!n||n.currentValue<=0||n.setCurrentValue(Math.min(n.effectiveMax,n.currentValue+t.damage))}function B(e){const n=e.deadEntity
if(!d(n))return
let o
try{o={dimension:n.dimension,location:{...n.location}}}catch{return}const i=()=>{try{for(const t of o.dimension.getEntities({type:"minecraft:xp_orb",location:o.location,maxDistance:3}))t.remove()}catch(t){r("classes.summon.xp",t)}}
t.run(i),t.runTimeout(i,25)}export function summonSweep(){const n=V(),o=new Map(e.getAllPlayers().map(t=>[t.id,t]))
for(const t of i){let i
try{i=e.getDimension(t)}catch{continue}for(const e of D(i)){const r=o.get(p(e)),i=j(e)
let c=!1
try{c=!!r&&(r.getComponent("minecraft:health")?.currentValue??1)<=0}catch{c=!1}r&&!c&&r.dimension.id===t&&i>n||removeSummon(e)}try{for(const t of i.getEntities({tags:[h]}))f(t)||removeSummon(t)}catch(t){r("classes.summon.shots",t)}}const c=t.currentTick
for(const[t,e]of b())void 0!==e.doneAt?c-e.doneAt>=2&&m(t):e.entity.isValid?c>=e.until&&A(e.entity):e.doneAt=c
a()
for(const[t,e]of _)e.entity.isValid||_.delete(t)}export function initSummons(){const c=e.beforeEvents
c.entityHurt?c.entityHurt.subscribe(o("classes.summon.hurt",guardHurtBefore)):e.afterEvents.entityHurt.subscribe(o("classes.summon.refund",z)),e.afterEvents.entityDie.subscribe(o("classes.summon.die",B)),e.afterEvents.projectileHitBlock.subscribe(o("classes.shot.block",P)),e.afterEvents.projectileHitEntity.subscribe(o("classes.shot.entity",C)),e.afterEvents.playerLeave.subscribe(n=>t.run(()=>function(t){for(const n of i)try{for(const o of D(e.getDimension(n)))p(o)===t&&removeSummon(o)}catch(t){r("classes.summon.leave",t)}}(n.playerId))),n(20,"classes.summon.sweep",summonSweep)}