import{system as t,world as n}from"@minecraft/server"
import{every as o,warnThrottled as e}from"../core/events.js"
import{clamp as i,DIM_IDS as r}from"../core/util.js"
import{isCellSlot as s}from"./cells.js"
import{displayName as c,isTeamKey as a}from"./keys.js"
import{cfg as l,listPlots as m,nextPlotId as f,plotAt as u,plotName as d}from"./plots.js"
export const LABEL_ENTITY="sg:hologram"
export const LABEL_TAG="sgplotlbl"
const p="sgplotlbl:",x=new Map
let g=new Map,y=""
export function labelText(t){const n=`§6§l${d(t)}§r`
if(!t.ownerId)return`${n}\n§7Free`
const o=c(t.ownerId,t.ownerName)
return a(t.ownerId)?`${n}\n§fTeam: §a${o}`:`${n}\n§f${o}`}function h(t,n){return!!u(t,n)}export function labelPos(t){const n=`${m().length}:${f()}:${l().layersBelowClick}`
n!==y&&(y=n,g=new Map)
const o=`${t.id}:${t.min.x}:${t.min.z}`
return g.has(o)||g.set(o,function(t){const n=Math.max(0,Math.floor(l().layersBelowClick??0)),o=s(t)?t.groundY:Math.min(t.min.y+n,t.max.y),e=(t.min.x+t.max.x+1)/2,i={x:e,y:o+3,z:t.min.z-.5}
if(!h(t.dim,i))return i
const r={x:e,y:Math.min(t.max.y+2,o+40),z:(t.min.z+t.max.z+1)/2}
return h(t.dim,r)?void 0:r}(t)),g.get(o)}function T(t,n){const o=t.heightRange
try{return void 0!==t.getBlock({x:Math.floor(n.x),y:i(Math.floor(n.y),o.min,o.max-1),z:Math.floor(n.z)})}catch{return!1}}function b(t){for(const n of t.getTags())if(n.startsWith(p)){const t=Number(n.slice(10))
return Number.isFinite(t)?t:void 0}}function L(t){try{t.remove()}catch(t){e("plots.label.remove",t)}}function z(t,n){return(t.x-n.x)**2+(t.y-n.y)**2+(t.z-n.z)**2}function w(t,n,o){try{const e=t.spawnEntity(LABEL_ENTITY,o)
return e.addTag(LABEL_TAG),e.addTag(p+n.id),e.nameTag=labelText(n),e}catch(t){return void e("plots.label.spawn",t)}}function $(t,n){return n.some(n=>n.dimension.id===t.dim&&n.location.x>t.min.x-96&&n.location.x<t.max.x+96&&n.location.z>t.min.z-96&&n.location.z<t.max.z+96)}function M(t,o,e){const i=n.getDimension(t),r=m().filter(n=>n.dim===t),s=new Map(r.map(t=>[t.id,t])),c=new Map
for(const t of i.getEntities({type:LABEL_ENTITY,tags:[LABEL_TAG]})){const n=b(t),o=void 0===n?void 0:s.get(n),e=o&&labelPos(o)
if(!e||z(t.location,e)>1){L(t)
continue}const i=c.get(n)
i?i.push(t):c.set(n,[t])}const a=n.getAllPlayers()
for(const t of r){const n=c.get(t.id)
if(n){for(const t of n.slice(1))L(t)
const o=labelText(t)
n[0].nameTag!==o&&(n[0].nameTag=o),x.delete(t.id)
continue}const r=labelPos(t)
if(!r||t.id!==e&&!$(t,a))continue
if(!T(i,r)){x.delete(t.id)
continue}const s=x.get(t.id)??o
x.set(t.id,s),(t.id===e||o-s>=40)&&w(i,t,r)&&x.delete(t.id)}}export function syncLabels(n){const o=t.currentTick
for(const t of r)try{M(t,o,n)}catch(n){e(`plots.labels.${t}`,n)}}export function refreshLabel(n){if(n)try{M(n.dim,t.currentTick,n.id)}catch(t){e("plots.labels.refresh",t)}}export function startLabels(){syncLabels(),o(20,"plots.labels",()=>syncLabels())}