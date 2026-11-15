import{system as t,world as n}from"@minecraft/server"
import{every as e,onBreakBefore as o,onInteractBefore as i,onItemUseBefore as r,PRIORITY as c,warnThrottled as s}from"../core/events.js"
import{isBuilder as a}from"../core/perm.js"
import{settings as m}from"../core/settings.js"
import{info as x,sound as f}from"../core/ui.js"
import{clamp as u,floorVec as y,lookDirection as l,maxVec as d,minVec as p,vecStr as z}from"../core/util.js"
export const WAND_ID="sg:wand"
const w=new Map,h=new Map,k=new Map
let g
export function setMenuOpener(t){g=t}function S(t){let n=w.get(t)
return n||(n={dimId:void 0,a:void 0,b:void 0},w.set(t,n)),n}export function getSelection(t){const e=w.get(t.id)
if(!(e&&e.a&&e.b&&e.dimId))return
let o
try{o=n.getDimension(e.dimId)}catch{return}return{dimension:o,min:p(e.a,e.b),max:d(e.a,e.b)}}export function selectionOwner(t){return w.get(t)}export function clearSelection(t){w.delete(t.id)}export function forgetPlayer(t){w.delete(t),h.delete(t),k.delete(t)}function D(t,n,e){const o=y(e),i=S(t.id)
return i.dimId!==t.dimension.id&&(i.dimId=t.dimension.id,i.a=void 0,i.b=void 0),1===n?i.a=o:i.b=o,function(t,n,e){const o=getSelection(t),i=o?` §8(${o.max.x-o.min.x+1}x${o.max.y-o.min.y+1}x${o.max.z-o.min.z+1})`:""
x(t,`§bPosition ${n}§7 set to §f${z(e)}§7.${i}`),f(t,"random.click",1===n?1:1.3)}(t,n,o),o}export function setPos1(t,n){return D(t,1,n)}export function setPos2(t,n){return D(t,2,n)}function I(n,e){const o=`${e.x},${e.y},${e.z}`,i=h.get(n.id),r=t.currentTick
return!!(i&&i.key===o&&r-i.tick<6)||(h.set(n.id,{tick:r,key:o}),!1)}export function initWand(){o(c.WAND,n=>{if(n.itemStack?.typeId!==WAND_ID)return!1
const e=n.player
if(!a(e))return!1
n.cancel=!0
const o=y(n.block.location)
return I(e,o)||t.run(()=>setPos1(e,o)),!0},"we.wand.break"),i(c.WAND,n=>{if(n.itemStack?.typeId!==WAND_ID)return!1
const e=n.player
if(!a(e))return!1
if(n.cancel=!0,!n.isFirstEvent)return!0
const o=y(n.block.location)
return k.set(e.id,t.currentTick),t.run(()=>setPos2(e,o)),!0},"we.wand.interact"),r(c.WAND,n=>{if(n.itemStack?.typeId!==WAND_ID)return!1
const e=n.source
if(!a(e)||!e.isSneaking)return!1
n.cancel=!0
const o=t.currentTick
return o-(k.get(e.id)??-100)<4||o-(h.get(e.id)?.tick??-100)<4||function(t){try{return!!t.getBlockFromViewDirection({maxDistance:6})?.block}catch{return!1}}(e)||t.run(()=>g?.(e)),!0},"we.wand.itemUse"),n.afterEvents.entityHitBlock.subscribe(t=>{try{const n=t.damagingEntity
if(!n||"minecraft:player"!==n.typeId)return
if(!function(t){try{const n=t.getComponent("minecraft:inventory")?.container
return n?.getItem(t.selectedSlotIndex)?.typeId===WAND_ID}catch{return!1}}(n)||!a(n))return
const e=y(t.hitBlock.location)
if(I(n,e))return
setPos1(n,e)}catch(t){s("we.wand.hitBlock",t)}})}function $(t,n,e,o,i){for(let r=0;r<o;r+=i){const o={x:n.x,y:n.y,z:n.z}
o[e]+=r,t.push(o)}const r={x:n.x,y:n.y,z:n.z}
r[e]+=o,t.push(r)}export function outlinePoints(t,n){const e={x:t.x,y:t.y,z:t.z},o=n.x+1,i=n.y+1,r=n.z+1,c=o-e.x,s=i-e.y,a=r-e.z,m=4*(c+s+a),x=Math.max(1,Math.ceil(m/150)),f=[]
for(const t of[e.y,i]){for(const n of[e.z,r])$(f,{x:e.x,y:t,z:n},"x",c,x)
for(const n of[e.x,o])$(f,{x:n,y:t,z:e.z},"z",a,x)}for(const t of[e.x,o])for(const n of[e.z,r])$(f,{x:t,y:e.y,z:n},"y",s,x)
return f}function v(t){const n=getSelection(t)
if(!n||n.dimension.id!==t.dimension.id)return
const e=t.location,o=(n.min.x+n.max.x)/2,i=(n.min.y+n.max.y)/2,r=(n.min.z+n.max.z)/2,c=Math.max(n.max.x-n.min.x,n.max.y-n.min.y,n.max.z-n.min.z),s=e.x-o,a=e.y-i,m=e.z-r
if(!(Math.sqrt(s*s+a*a+m*m)>96+c))for(const e of outlinePoints(n.min,n.max))try{t.spawnParticle("minecraft:endrod",e)}catch{return}}export function initSelectionDisplay(){e(10,"we.outline",()=>{if(m().weSelectionParticles)for(const t of n.getAllPlayers())w.has(t.id)&&a(t)&&v(t)})}export const DIRECTIONS=["me","up","down","north","south","east","west","vert"]
const b={up:{x:0,y:1,z:0},down:{x:0,y:-1,z:0},north:{x:0,y:0,z:-1},south:{x:0,y:0,z:1},east:{x:1,y:0,z:0},west:{x:-1,y:0,z:0}}
export function parseDirection(t,n){const e=String(n??"me").trim().toLowerCase()
if("vert"===e)return"vert"
if("me"===e||""===e||"look"===e||"forward"===e)return l(t)
const o=b[e]
if(!o)throw new Error(`"${n}" is not a direction. Use one of: §f${DIRECTIONS.join(" ")}§c.`)
return o}function E(t,n,e){const o=S(t.id)
o.a=n,o.b=e}function P(t){const n=t.heightRange
return{min:n.min,max:n.max-1}}export function expandSelection(t,n,e){const o=getSelection(t)
if(!o)throw new Error("Make a selection first - left click for corner 1, right click for corner 2.")
const i=parseDirection(t,e)
let r={...o.min},c={...o.max}
if("vert"===i){if(n<0)throw new Error("§fvert§c only works with §f/expand§c. To shrink, use §f/contract <n> up§c or §fdown§c.")
const t=P(o.dimension)
r.y=t.min,c.y=t.max}else{for(const t of["x","y","z"])i[t]>0?c[t]+=n:i[t]<0&&(r[t]-=n)
if(r.x>c.x||r.y>c.y||r.z>c.z)throw new Error("That would shrink the selection past nothing.")
const t=P(o.dimension)
r.y=u(r.y,t.min,t.max),c.y=u(c.y,t.min,t.max)}return E(t,r,c),{min:r,max:c}}export function shiftSelection(t,n,e){const o=getSelection(t)
if(!o)throw new Error("Make a selection first.")
const i=parseDirection(t,e)
if("vert"===i)throw new Error("§fvert§c only makes sense for expand and contract.")
const r=P(o.dimension)
let c=i.y*n
o.min.y+c<r.min&&(c=r.min-o.min.y),o.max.y+c>r.max&&(c=r.max-o.max.y)
const s={x:o.min.x+i.x*n,y:o.min.y+c,z:o.min.z+i.z*n},a={x:o.max.x+i.x*n,y:o.max.y+c,z:o.max.z+i.z*n}
return E(t,s,a),{min:s,max:a}}export function outsetSelection(t,n){const e=getSelection(t)
if(!e)throw new Error("Make a selection first.")
const o={x:e.min.x-n,y:e.min.y-n,z:e.min.z-n},i={x:e.max.x+n,y:e.max.y+n,z:e.max.z+n}
if(o.x>i.x||o.y>i.y||o.z>i.z)throw new Error("That would shrink the selection past nothing.")
const r=P(e.dimension)
return o.y=u(o.y,r.min,r.max),i.y=u(i.y,r.min,r.max),E(t,o,i),{min:o,max:i}}export function selectionSize(t){return{x:t.max.x-t.min.x+1,y:t.max.y-t.min.y+1,z:t.max.z-t.min.z+1}}export function describeSelection(t){const n=getSelection(t)
if(!n)return"§7No selection."
const e=selectionSize(n)
return`§7${e.x} x ${e.y} x ${e.z} §8= §f${e.x*e.y*e.z}§7 blocks\n§7from §f${z(n.min)}§7 to §f${z(n.max)}§7 in §f${n.dimension.id.replace("minecraft:","")}`}