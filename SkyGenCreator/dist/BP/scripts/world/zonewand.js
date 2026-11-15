import{ItemStack as n,system as e,world as t}from"@minecraft/server"
import{command as o}from"../core/cmd.js"
import{every as r,onBreakBefore as i,onInteractBefore as c,onItemUseBefore as a,PRIORITY as s,warnThrottled as f}from"../core/events.js"
import{isAdmin as m}from"../core/perm.js"
import{flow as u,info as l,ok as d,sound as p}from"../core/ui.js"
import{clamp as y,floorVec as x,maxVec as h,minVec as g}from"../core/util.js"
import{suspendHud as z}from"../hud/hud.js"
import{zoneAt as k,zonesIn as I}from"./zones.js"
export const ZONE_WAND_ID="sg:zone_wand"
export const ZONE_WAND_HELP="§fLeft-click§7 a block for one corner, §fright-click§7 the opposite corner, then §fsneak + right-click§7 to make the zone. §fSneak + right-click§7 inside a zone opens that zone; §fuse the wand in the air§7 for the Protected Zones menu."
const w=new Map,Z=new Map,E=new Map,N=new Map
let _={}
export function setZoneWandMenus(n){_=n}function D(n,e=n.dimension.id){return w.get(n.id)?.get(e)}function W(n){if(n?.a&&n?.b)return{min:g(n.a,n.b),max:h(n.a,n.b)}}export function getZoneSelection(n){const e=W(D(n))
return e&&{dimension:n.dimension,min:e.min,max:e.max}}export function clearZoneSelection(n,e=n.dimension.id){w.get(n.id)?.delete(e)}export function wantsFullHeight(n){return Z.get(n.id)??!0}export function rememberFullHeight(n,e){Z.set(n.id,!!e)}t.afterEvents.playerLeave.subscribe(n=>{w.delete(n.playerId),Z.delete(n.playerId),E.delete(n.playerId),N.delete(n.playerId)})
export function hasZoneWand(n){const e=n.getComponent("minecraft:inventory")?.container
if(!e)return!1
for(let n=0;n<e.size;n++)if(e.getItem(n)?.typeId===ZONE_WAND_ID)return!0
return!1}export function giveZoneWand(e){const t=new n(ZONE_WAND_ID,1),o=e.getComponent("minecraft:inventory")?.container,r=o?o.addItem(t):t
r&&e.dimension.spawnItem(r,e.location)}export function giveZoneWandIfMissing(n){return!hasZoneWand(n)&&(giveZoneWand(n),!0)}function b(n,e){try{z(n,60),n.onScreenDisplay.setActionBar(e)}catch(n){f("zones.wand.actionbar",n)}}function A(n,e,t,o){if(!n.isValid)return
let r=w.get(n.id)
r||(r=new Map,w.set(n.id,r))
const i=r.get(o)??{a:void 0,b:void 0}
1===e?i.a=t:i.b=t,r.set(o,i),p(n,"random.click",1===e?1:1.3)
const c=W(i)
b(n,c?`§aZone selection §f${function(n){return`${n.max.x-n.min.x+1} x ${n.max.y-n.min.y+1} x ${n.max.z-n.min.z+1}`}(c)}§a - sneak + use the wand to make it a zone`:1===e?"§eCorner 1 set§7 - right-click the opposite corner":"§eCorner 2 set§7 - left-click the opposite corner")}function M(n,e,...t){const o=_[e]
o?u(n,n=>o(n,...t)):f("zones.wand.menus",new Error(`the Zone Wand's "${e}" screen is not wired up`))}function v(n,t){const o=`${t.x},${t.y},${t.z}`,r=E.get(n.id),i=e.currentTick
return!!(r&&r.key===o&&i-r.tick<6)||(E.set(n.id,{tick:i,key:o}),!1)}function S(n){try{const e=n.getComponent("minecraft:inventory")?.container
return e?.getItem(n.selectedSlotIndex)?.typeId===ZONE_WAND_ID}catch{return!1}}o({name:"zonewand",description:"Get the Zone Wand: click two corners to make a protected zone",permission:"admin"},n=>{giveZoneWand(n.player),d(n.player,"Here is your §cZone Wand§a."),l(n.player,ZONE_WAND_HELP)}),i(s.WAND,n=>{if(n.itemStack?.typeId!==ZONE_WAND_ID)return!1
const t=n.player
if(!m(t))return!1
n.cancel=!0
const o=x(n.block.location)
if(v(t,o))return!0
const r=n.block.dimension.id
return e.run(()=>A(t,1,o,r)),!0},"zones.wand.break"),c(s.WAND,n=>{if(n.itemStack?.typeId!==ZONE_WAND_ID)return!1
const t=n.player
if(!m(t))return!1
if(n.cancel=!0,!n.isFirstEvent)return!0
const o=x(n.block.location),r=n.block.dimension.id
N.set(t.id,e.currentTick)
const i=t.isSneaking
return e.run(()=>i?function(n,e){if(!n.isValid)return
const t=k(n.dimension,e)
if(t)return M(n,"zone",t.name)
const o=getZoneSelection(n)
if(o)return M(n,"create",o)
b(n,"§eMark the area first§7 - left-click one corner, right-click the opposite corner")}(t,o):A(t,2,o,r)),!0},"zones.wand.interact"),a(s.WAND,n=>{if(n.itemStack?.typeId!==ZONE_WAND_ID)return!1
const t=n.source
if(!m(t))return!1
n.cancel=!0
const o=e.currentTick
return o-(N.get(t.id)??-100)<4||o-(E.get(t.id)?.tick??-100)<4||function(n){try{return!!n.getBlockFromViewDirection({maxDistance:6})?.block}catch{return!1}}(t)||e.run(()=>t.isValid&&M(t,"main")),!0},"zones.wand.itemUse"),t.afterEvents.entityHitBlock.subscribe(n=>{try{const e=n.damagingEntity
if("minecraft:player"!==e?.typeId)return
if(!S(e)||!m(e))return
const t=x(n.hitBlock.location)
if(v(e,t))return
A(e,1,t,n.hitBlock.dimension.id)}catch(n){f("zones.wand.hitBlock",n)}})
export const SELECTION_PARTICLES=150
export const ZONE_PARTICLES=48
export const NEARBY_PARTICLES=144
export const MAX_PARTICLES=294
function P(n,e,t,o,r){const i=[]
for(const o of t){for(const t of[n.z,e.z])i.push({x:n.x,y:o,z:t,axis:"x",length:e.x-n.x})
for(const t of[n.x,e.x])i.push({x:t,y:o,z:n.z,axis:"z",length:e.z-n.z})}if(r>o)for(const t of[n.x,e.x])for(const c of[n.z,e.z])i.push({x:t,y:o,z:c,axis:"y",length:r-o})
return i}function O(n,e){const t={x:n.x,y:n.y,z:n.z}
return t[n.axis]+=e,t}export function framePoints(n,e){if(!n.length||e<1)return[]
let t=0
for(const e of n)t+=e.length
const o=Math.max(1,Math.ceil(t/Math.max(1,e-2*n.length))),r=[]
for(const e of n){for(let n=0;n<e.length;n+=o)r.push(O(e,n))
r.push(O(e,e.length))}return r.length>e?r.slice(0,e):r}function C(n,e){const t=n.min,o={x:n.max.x+1,y:n.max.y+1,z:n.max.z+1},r=Math.max(t.y,e-24),i=Math.min(o.y,e+24),c=[t.y,o.y].filter(n=>n>=r&&n<=i)
return c.length||c.push(y(e,t.y,o.y)),P(t,o,c,r,i)}function L(n,e,t){return n<e?e-n:n>t?n-t:0}function $(n,e,t){try{for(const o of t)n.spawnParticle(e,o)}catch(n){f(`zones.wand.particles(${e})`,n)}}function T(n){const e=D(n)
e&&(e.a||e.b)&&$(n,"minecraft:endrod",framePoints(function(n,e){const t=W(e)
if(!t){const n=e.a??e.b
return P(n,{x:n.x+1,y:n.y+1,z:n.z+1},[n.y,n.y+1],n.y,n.y+1)}const o=t.min,r={x:t.max.x+1,y:t.max.y+1,z:t.max.z+1}
if(!wantsFullHeight(n))return P(o,r,[o.y,r.y],o.y,r.y)
const i=n.dimension.heightRange,c=Math.floor(n.location.y),a=y(Math.min(c-24,o.y),i.min,i.max),s=y(Math.max(c+24,r.y),i.min,i.max)
return P(o,r,[o.y,r.y],a,s)}(n,e),150)),$(n,"minecraft:villager_happy",function(n){const e=n.location,t=[]
for(const o of I(n.dimension.id)){const n=Math.hypot(L(e.x,o.min.x,o.max.x+1),L(e.y,o.min.y,o.max.y+1),L(e.z,o.min.z,o.max.z+1))
n<=48&&t.push({r:o,d:n})}t.sort((n,e)=>n.d-e.d)
const o=Math.floor(e.y),r=[]
for(const{r:n}of t){const e=Math.min(48,144-r.length)
if(e<8)break
r.push(...framePoints(C(n,o),e))}return r}(n))}r(10,"zones.wand.draw",()=>{for(const n of t.getAllPlayers())m(n)&&S(n)&&T(n)})
