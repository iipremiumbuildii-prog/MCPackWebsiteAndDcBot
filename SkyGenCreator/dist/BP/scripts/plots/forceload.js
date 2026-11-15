import{system as e,world as t}from"@minecraft/server"
import{Store as n}from"../core/db.js"
import{every as o,warnThrottled as r}from"../core/events.js"
import{clipToWorld as i,workBox as c}from"./cells.js"
import{isBusy as d,queueUnload as s,slotLoaded as a}from"./jobs.js"
import{getPlot as u}from"./plots.js"
export const AREA_PREFIX="sgplot_"
export const MAX_AREAS=4
export const LOAD_TIMEOUT=600
export const RETRY_TICKS=3600
const f=new n("plotforce",()=>({areas:{}})),m=new Map,l=[],p=new Map,k=new Map
function g(e){return`${e.id}|${e.ownerId}`}export function areaName(e){return`sgplot_${e.id}`}function h(e,n){return t.getDimension(e).runCommand(n)}function x(e,t,n=!1){let o=!0
try{h(t,`tickingarea remove ${e}`)}catch(e){o=!1,n||r("plots.force.remove",e)}(o||n)&&(delete f.data.areas[e],f.flush())}export function isForcing(e){return m.has(e)||l.some(t=>t.id===e)}export function requestForcedUnload(t,n){if(!t?.ownerId||isForcing(t.id))return!1
const o=k.get(g(t))
return!(void 0!==o&&e.currentTick-o<3600||(l.push({id:t.id,done:n}),T(),0))}function $(e,t){f.data.areas[e]=t.dim,f.flush()
try{const{min:n,max:o}=i(c(t),t.dim)??c(t)
return void h(t.dim,`tickingarea add ${n.x} ${n.y} ${n.z} ${o.x} ${o.y} ${o.z} ${e} true`)}catch(n){return r("plots.force.add",n),x(e,t.dim,!0),n}}function I(t){const n=u(t.id)
if(!n?.ownerId||!n.pending)return
const o=areaName(n),r=$(o,n)
if(r)return k.set(g(n),e.currentTick),void t.done?.({ok:!1,reason:"tickingarea",error:`${r}`})
m.set(n.id,{name:o,dimId:n.dim,since:e.currentTick,queued:!1,done:t.done,fkey:g(n)})}function T(){for(;m.size+p.size<4&&l.length;)I(l.shift())}export function holdLoaded(t,n){if(!t)return!1
const o=p.get(t.id)
if(o)return o.until=Math.max(o.until,e.currentTick+n),!0
if(m.has(t.id))return!0
if(m.size+p.size>=4)return!1
const r=`sgplot_hold_${t.id}`
return!$(r,t)&&(p.set(t.id,{name:r,dimId:t.dim,until:e.currentTick+n}),!0)}function w(t,n,o){if(m.get(t)===n){m.delete(t),x(n.name,n.dimId),o.ok?k.delete(n.fkey):k.set(n.fkey,e.currentTick)
try{n.done?.(o)}catch(e){r("plots.force.done",e)}T()}}function y(){const t=e.currentTick
for(const[e,n]of[...m]){if(n.queued)continue
const o=u(e)
if(o?.ownerId&&o.pending){if(a(o)&&!d(o.id)){n.queued=!0,s(o,t=>w(e,n,t)).ok||(n.queued=!1)
continue}t-n.since>600&&w(e,n,{ok:!1,reason:"unloaded"})}else m.delete(e),x(n.name,n.dimId)}!function(e){for(const[t,n]of[...p])e<=n.until||d(t)||(p.delete(t),x(n.name,n.dimId))}(t),T()}export function initForceLoad(){for(const[e,t]of Object.entries(f.data.areas))x(e,t,!0)
o(10,"plots.force",y)}export function forceStatus(){return{active:m.size,waiting:l.length,holds:p.size,areas:Object.keys(f.data.areas)}}