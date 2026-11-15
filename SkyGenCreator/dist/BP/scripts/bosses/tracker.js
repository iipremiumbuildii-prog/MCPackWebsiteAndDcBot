import{system as t,world as e}from"@minecraft/server"
import{every as n,safe as i,warnThrottled as o}from"../core/events.js"
import{ownerIdOf as r,shotOwnerOf as s}from"../classes/abilities_safety.js"
import{CLOSED_KEEP_TICKS as c,DEATH_GRACE_TICKS as d,FIGHT_TTL_TICKS as a,formOf as u,LINK_RADIUS as f}from"./data.js"
const l=[],p=new Map,m=new Map
let h=1,y=()=>{}
export function allFights(){return l}export function fightOfEntity(t){return p.get("string"==typeof t?t:t?.id)}function g(t){try{return t.dimension.id}catch{return}}function v(t){try{const e=t.location
return{x:e.x,y:e.y,z:e.z}}catch{return}}function b(t,e){return(t.x-e.x)**2+(t.y-e.y)**2+(t.z-e.z)**2}function k(t){return Math.max(t.last,t.advanced,t.closedAt??-1/0)}function x(t,e,n,i=!1){const o=[]
for(const r of l){if(r.boss!==t||r.dimId!==e||!i&&void 0!==r.closedAt)continue
const s=Math.sqrt(b(r.pos,n))
s<=f&&o.push({f:r,d:s})}if(!o.length)return
const r=Math.min(...o.map(t=>t.d))
let s
for(const t of o){if(t.d>r+1)continue
const e=k(t.f),n=s?k(s.f):-1/0;(!s||e>n||e===n&&t.d<s.d)&&(s=t)}return s.f}function w(t,e){return"fight"===e.kind&&e.boss.fight[0]===t}function A(t,e){p.set(e.id,t),t.entities.add(e.id)}function M(e,n,i){const o=t.currentTick,r={id:h++,boss:e,dimId:n,pos:i,entities:new Set,dmg:new Map,other:0,voided:!1,names:new Map,lastHp:new Map,started:o,last:o,advanced:-1/0,closedAt:void 0,why:void 0}
return l.push(r),r}function T(t){try{return"minecraft:player"===t?.typeId}catch{return!1}}function I(t){try{return e.getAllPlayers().find(e=>e.id===t)?.name}catch{return}}export function attackerOf(t){const e=t?.damagingEntity
if(T(e))try{return{id:e.id,name:e.name}}catch{return}const n=t?.damagingProjectile
let i=n?s(n)??function(t){try{const e=t.getComponent("minecraft:projectile")?.owner
return T(e)?e.id:void 0}catch{return}}(n):void 0
return void 0===i&&e&&(i=r(e)??function(t){try{return t.getComponent("minecraft:tameable")?.tamedToPlayerId}catch{return}}(e)),"string"==typeof i&&i?{id:i,name:I(i)}:void 0}function E(t,e,n){const i=p.get(t.id)
if(i)return i
const o=g(t),r=v(t)
if(!o||!r)return
if(m.has(t.id)){if(!n)return
m.delete(t.id)
const i=M(e.boss.id,o,r)
return A(i,t),i}const s=x(e.boss.id,o,r)??(n?M(e.boss.id,o,r):void 0)
return s&&A(s,t),s}export function onBossHurt(e){const n=e.hurtEntity,i=u(n?.typeId)
if(!i||"fight"!==i.kind)return
const o=Number(e.damage)
if(!(o>0))return
const r=attackerOf(e.damageSource),s=E(n,i,!!r)
if(!s||void 0!==s.closedAt)return
s.last=t.currentTick,s.pos=v(n)??s.pos
const c=function(t,e,n){let i
try{i=e.getComponent("minecraft:health")}catch{i=void 0}const o="number"==typeof i?.currentValue?i.currentValue:void 0
if(void 0===o)return n
if(o>0)return t.lastHp.set(e.id,o),n
const r=t.lastHp.get(e.id)??("number"==typeof i.effectiveMax?i.effectiveMax:n)
return Math.max(0,Math.min(n,r))}(s,n,o)
return c>0?r?(s.dmg.set(r.id,(s.dmg.get(r.id)??0)+c),r.name&&s.names.set(r.id,r.name),s):(s.other+=c,s):s}function B(e,n){if(void 0===e.closedAt){e.closedAt=t.currentTick,e.why=n
try{y(e,n)}catch(t){o("bosses.payout",t)}}}export function onBossDie(n){const o=n.deadEntity,r=u(o?.typeId)
if(!r||"fight"!==r.kind)return
const s=E(o,r,m.has(o.id))
if(!s||void 0!==s.closedAt)return
if(s.last=t.currentTick,s.pos=v(o)??s.pos,"void"===n.damageSource?.cause&&(s.voided=!0),r.final)return B(s,"slain")
const c=t.currentTick,a=o.id
t.runTimeout(i("bosses.grace",()=>{void 0!==s.closedAt||s.advanced>=c||function(t,n){let i
try{i=e.getDimension(t.dimId).getEntities({location:t.pos,maxDistance:f})}catch{return!1}for(const e of i){const i=u(e.typeId)
if(!i||i.boss.id!==t.boss||"sealed"===i.kind||e.id===n)continue
if(m.has(e.id)||w(e.typeId,i))continue
const o=p.get(e.id)
if((!o||o===t)&&e.isValid)return A(t,e),"prop"===i.kind&&B(t,"slain"),!0}return!1}(s,a)||B(s,"slain (no next form)")}),d)}export function onBossSpawn(e){const n=e.entity,i=u(n?.typeId)
if(!i||"sealed"===i.kind||p.has(n.id))return
const o=void 0===e.cause||"Transformed"===e.cause,r=g(n),s=v(n)
if(!r||!s)return
const c=o&&!w(n.typeId,i)?x(i.boss.id,r,s,!0):void 0
!c||void 0!==c.closedAt&&"fight"===i.kind?"fight"===i.kind&&m.set(n.id,n):(A(c,n),void 0===c.closedAt&&(c.advanced=t.currentTick,c.last=t.currentTick,c.pos=s,"prop"===i.kind&&B(c,"slain")))}export function sweepFights(e=t.currentTick){for(let t=l.length-1;t>=0;t--){const n=l[t]
if(void 0!==n.closedAt?e-n.closedAt>c:e-n.last>a){l.splice(t,1)
for(const t of n.entities)p.get(t)===n&&p.delete(t)}}for(const[t,e]of m){let n=!1
try{n=e.isValid}catch{n=!1}n||m.delete(t)}}let H=!1
export function initTracker(t){"function"==typeof t&&(y=t),H||(H=!0,e.afterEvents.entityHurt.subscribe(i("bosses.hurt",onBossHurt)),e.afterEvents.entityDie.subscribe(i("bosses.die",onBossDie)),e.afterEvents.entitySpawn.subscribe(i("bosses.spawn",onBossSpawn)),n(200,"bosses.sweep",()=>sweepFights()))}