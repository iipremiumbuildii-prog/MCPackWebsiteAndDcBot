import{system as e,world as t}from"@minecraft/server"
import{every as n,warnThrottled as o}from"../core/events.js"
import{fmtMoney as s}from"../core/money.js"
import{clamp as r,DIM_IDS as c,parsePosKey as i,posKey as a}from"../core/util.js"
import{allCrateBlocks as f,crateIdAt as l,getCrate as u,keysForSale as p}from"./store.js"
export const LABEL_ENTITY="sg:hologram"
export const LABEL_TAG="sgcrate"
const g="sgcrate:",m="sgcb:"
export const MAX_SPIN_LINES=4
const d=new Map,y=new Map
let L=0
function x(e){return"code"===e.openWith?"§7Use it to enter a §6code":"either"===e.openWith?"§7Use a §6key§7 or enter a §6code":"§7Use a §6key§7 to open"}export function labelText(e){const t=`${e.colour}§l${e.name}§r`
if(e.comingSoon)return`${t} §7(Coming Soon)`
const n=[t,x(e)]
return p(e)&&n.push(`§7Keys: §a${s(e.keyPrice)}§7 each`),n.join("\n")}function T(e,t){const n=y.get(e),o=labelText(t)
return n?.size?`${o}\n${[...n.values()].join("\n")}`:o}function k(e){return{x:e.x+.5,y:e.y+1.3,z:e.z+.5}}function h(e,t){const n=e.heightRange
return void 0!==e.getBlock({x:t.x,y:r(t.y,n.min,n.max),z:t.z})}function b(e){for(const t of e.getTags())if(t.startsWith(m))return t.slice(5)}function v(e){try{e.remove()}catch(e){o("crates.label.remove",e)}}function E(e,t,n,s){try{const o=e.spawnEntity(LABEL_ENTITY,k(n))
return o.addTag("sgcrate"),o.addTag(g+s.id),o.addTag(m+t),o.nameTag=T(t,s),o}catch(e){return void o("crates.label.spawn",e)}}function I(e,t){return(e.x-t.x)**2+(e.y-t.y)**2+(e.z-t.z)**2}function z(e,t,n,o){const s=k(n),r=[...e].sort((e,t)=>I(e.location,s)-I(t.location,s))
for(const e of r.slice(1))v(e)
const c=r[0],i=T(t,o)
return c.nameTag!==i&&(c.nameTag=i),I(c.location,s)>.04&&c.teleport(s),c}function A(e,n,o,s){const r=t.getDimension(e),c=new Map(n.filter(t=>t.dimId===e).map(e=>[e.key,e])),i=new Map
for(const e of function(e){return e.getEntities({type:LABEL_ENTITY,tags:["sgcrate"]})}(r)){const t=b(e)
if(void 0===t)continue
const n=c.get(t)
if(!n||!e.hasTag(g+n.crateId)){v(e)
continue}const o=i.get(t)
o?o.push(e):i.set(t,[e])}for(const e of c.values()){const t=u(e.crateId)
if(!t)continue
if(!h(r,e.pos)){d.delete(e.key)
continue}const n=i.get(e.key)
if(n){z(n,e.key,e.pos,t),d.delete(e.key)
continue}const c=d.get(e.key)??o
d.set(e.key,c),(s||o-c>=40)&&E(r,e.key,e.pos,t)&&d.delete(e.key)}}export function syncLabels(t=!1){const n=f(),s=e.currentTick
for(const e of c)try{A(e,n,s,t)}catch(t){o(`crates.labels.${e}`,t)}}export function placeLabel(e,n){const o=a(e,n)
removeLabels(e,n)
const{dimId:s}=i(o),r=f().find(e=>e.key===o),c=r&&u(r.crateId)
if(c)return d.delete(o),E(t.getDimension(s),o,r.pos,c)}export function removeLabels(e,t){const n=a(e,t)
d.delete(n)
for(const t of e.getEntities({type:LABEL_ENTITY,tags:["sgcrate",m+n]}))v(t)}export function removeCrateLabels(e){for(const n of e.blocks){const{dimId:e,pos:s}=i(n)
try{removeLabels(t.getDimension(e),s)}catch(e){o("crates.labels.remove",e)}}}function M(e){try{const t=l(e.dimension,e.pos),n=t&&u(t)
if(!n)return
const o=T(e.key,n)
for(const t of e.dimension.getEntities({type:LABEL_ENTITY,tags:["sgcrate",m+e.key]}))t.nameTag!==o&&(t.nameTag=o)}catch(e){o("crates.label.spin",e)}}export function addSpinLine(e,t){const n={x:Math.floor(e.location.x),y:Math.floor(e.location.y),z:Math.floor(e.location.z)},o=a(e.dimension,n),s=y.get(o)??new Map
if(s.size>=4)return
y.set(o,s)
const r={id:++L,key:o,dimension:e.dimension,pos:n}
return s.set(r.id,String(t)),M(r),r}export function setSpinLine(e,t){const n=e&&y.get(e.key)
n?.has(e.id)&&(n.set(e.id,String(t)),M(e))}export function removeSpinLine(e){const t=e&&y.get(e.key)
t?.delete(e.id)&&(t.size||y.delete(e.key),M(e))}export function spinLinesAt(e,t){return[...y.get(a(e,t))?.values()??[]]}export function startLabels(){syncLabels(),n(20,"crates.labels",()=>syncLabels())}