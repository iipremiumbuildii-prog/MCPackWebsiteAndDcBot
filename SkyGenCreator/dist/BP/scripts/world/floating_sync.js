import{system as t,world as n}from"@minecraft/server"
import{every as e,warnThrottled as i}from"../core/events.js"
import{clamp as o,DIM_IDS as s}from"../core/util.js"
import{ANIM_TICKS as r,composeTag as c,floatingContext as a,isAnimated as d,isDynamic as u,renderPieces as f}from"./floating_render.js"
export const ENTITY_ID="sg:hologram"
export const TAG_FAMILY="sgholo"
export const TAG_PREFIX="sgholo:"
export const PER_TICK=2
let l=()=>[]
const g=new Map,h=[0,0,0]
let p
export const syncStats={ticks:0,rebuilt:0,writes:0,animWrites:0,spawns:0,removed:0,unloadedSkips:0,maxRebuiltInTick:0,totalMs:0,maxMs:0}
export function setProfiler(t){p=t}export function intervalTicks(t){return"board"===t.kind?20*o(Math.round(t.board?.every??10),5,120):20*(u(t)?o(Math.round(t.every??5),1,120):30)}function m(t,n){let e=g.get(t.id)
if(!e){const i=function(t){let n=0
for(let e=0;e<t.length;e++)n=31*n+t.charCodeAt(e)|0
return Math.abs(n)}(t.id)
e={due:n+1+i%intervalTicks(t),phase:i,ent:void 0,missingSince:void 0,text:void 0,pieces:void 0},g.set(t.id,e)}return e}function y(t,n,e){return d(t)?Math.floor((e+n.phase)/r):void 0}function v(t){try{return n.getDimension(t.dim)}catch(n){return void i(`floating.dimension.${t.dim}`,n)}}export function isLoaded(t,n){const e=t.heightRange,i=o(Math.floor(n.y),e.min,e.max)
return void 0!==t.getBlock({x:Math.floor(n.x),y:i,z:Math.floor(n.z)})}function x(t,n){return Math.hypot(t.x-n.x,t.y-n.y,t.z-n.z)}function S(t){try{t.remove(),syncStats.removed++}catch(t){i("floating.remove",t)}}function T(t,n){return t.getEntities({type:ENTITY_ID,tags:["sgholo:"+n]})}function w(t,n){if(1===t.length)return t[0]
const e=[...t].sort((t,e)=>x(t.location,n)-x(e.location,n))
for(const t of e.slice(1))S(t)
return e[0]}function M(t,n,e){if(e.ent){if(e.ent.isValid)return e.ent
e.ent=void 0}const i=T(n,t.id)
return i.length&&(e.ent=w(i,t.pos)),e.ent}function k(t,n){try{t.nameTag=n,syncStats.writes++}catch(e){i("floating.nametag",e)
try{t.nameTag=n.slice(0,256),syncStats.writes++}catch(t){i("floating.nametag.short",t)}}}const I=new Set(["same","written","spawned"])
function E(t,n,e,{spawnNow:o=!1,fresh:s=!1}={}){if(t.hidden)return"hidden"
const r=m(t,n),a=v(t)
if(!a)return r.due=n+200,"failed"
if(!isLoaded(a,t.pos))return r.ent=void 0,r.missingSince=void 0,r.due=n+40,syncStats.unloadedSkips++,"unloaded"
let d=M(t,a,r)
if(!d&&!o&&(r.missingSince??=n,n-r.missingSince<40))return r.due=r.missingSince+40,"missing"
r.pieces=f(t,e(),s)
const u=c(t,r.pieces,y(t,r,n))
return syncStats.rebuilt++,r.missingSince=void 0,r.due=n+intervalTicks(t),r.text=u,d?d.nameTag===u?"same":(k(d,u),"written"):(d=function(t,n,e){try{const i=n.spawnEntity(ENTITY_ID,t.pos)
return i.addTag("sgholo"),i.addTag("sgholo:"+t.id),k(i,e),syncStats.spawns++,i}catch(t){return void i("floating.spawn",t)}}(t,a,u),d?(r.ent=d,"spawned"):(r.due=n+40,"failed"))}function b(t){let n=!1
for(const e of t.getTags()){if(e.startsWith("sgholo:"))return e.slice(7)||null
"sgholo"===e&&(n=!0)}return n?null:void 0}function N(t,e,o){let s
try{s=n.getDimension(t)}catch(n){return void i(`floating.audit.${t}`,n)}const r=new Map(o.map(t=>[t.id,t])),c=new Map
for(const n of s.getEntities({type:ENTITY_ID})){const e=b(n)
if(void 0===e)continue
const i=null===e?void 0:r.get(e)
if(!i||i.hidden||i.dim!==t){S(n)
continue}const o=c.get(e)
o?o.push(n):c.set(e,[n])}for(const n of o){if(n.hidden||n.dim!==t)continue
const o=m(n,e),r=c.get(n.id)
if(r){const t=w(r,n.pos)
if(o.ent=t,o.missingSince=void 0,x(t.location,n.pos)>.01)try{t.teleport(n.pos)}catch(t){i("floating.teleport",t)}void 0!==o.text&&t.nameTag!==o.text&&(o.due=Math.min(o.due,e))
continue}o.ent=void 0,isLoaded(s,n.pos)&&(o.missingSince??=e,o.due=Math.min(o.due,o.missingSince+40))}}export function tickSync(){const e=p?p():0,i=t.currentTick,o=l()
let u
!function(t,n){for(let e=0;e<s.length;e++)if(!(t<h[e]))return h[e]=t+200,void N(s[e],t,n)}(i,o)
for(const t of o)t.hidden||m(t,i).due<=i&&(u??=[]).push(t)
let f=0
if(u){let t
u.sort((t,n)=>g.get(t.id).due-g.get(n.id).due)
const e=()=>t??=a(n.getAllPlayers())
let o=0
for(const t of u){if(f>=2||o>=8)break
o++,I.has(E(t,i,e))&&f++}}if(function(t,n){for(const e of n){if(e.hidden||!d(e))continue
const n=g.get(e.id)
if(!n?.pieces||!n.ent||(t+n.phase)%r!==0)continue
if(!n.ent.isValid){n.ent=void 0
continue}const i=v(e)
if(!i||!isLoaded(i,e.pos))continue
const o=c(e,n.pieces,y(e,n,t))
o!==n.text&&(k(n.ent,o),syncStats.animWrites++,n.text=o)}}(i,o),syncStats.ticks++,syncStats.maxRebuiltInTick=Math.max(syncStats.maxRebuiltInTick,f),p){const t=p()-e
syncStats.totalMs+=t,syncStats.maxMs=Math.max(syncStats.maxMs,t)}}export function startSync(n){l=n
const i=t.currentTick,o=l()
for(let t=0;t<s.length;t++)N(s[t],i,o),h[t]=i+Math.round(200*(t+1)/s.length)
e(1,"floating.tick",tickSync)}export function refreshNow(e){return E(e,t.currentTick,function(){let t
return()=>t??=a(n.getAllPlayers())}(),{spawnNow:!0,fresh:!0})}export function despawn(t){g.delete(t.id)
const n=v(t)
if(n)for(const e of T(n,t.id))S(e)}export function placeEntity(n){if(n.hidden)return"hidden"
const e=m(n,t.currentTick),o=v(n)
if(!o||!isLoaded(o,n.pos))return refreshNow(n)
const s=M(n,o,e)
if(!s)return refreshNow(n)
try{s.teleport(n.pos)}catch(t){i("floating.teleport",t)}return"moved"}export function displayStatus(n){if(n.hidden)return"hidden"
const e=v(n)
return e&&isLoaded(e,n.pos)?M(n,e,m(n,t.currentTick))?"shown":"missing":"unloaded"}