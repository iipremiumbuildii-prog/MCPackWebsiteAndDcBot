import{world as t}from"@minecraft/server"
import{warnThrottled as e}from"../core/events.js"
import{GATE_FAMILY as o,isBossGate as n}from"./gate_ids.js"
import{gateOfBoss as r,gateOfType as s}from"./gates_data.js"
import{adoptGate as i,allGates as a,cachedEntity as c,dimOf as f,dropGone as m,dropRecord as d,gateById as u,goneGates as p,isGoneGate as l,MATCH_RADIUS as h,onSpot as v,posOf as g,propOf as x,recordOfEntity as y,spotLoaded as G,valid as b}from"./gates_store.js"
export const REMOVE_RADIUS=8
const E=["minecraft:overworld","minecraft:nether","minecraft:the_end"],w=[]
export function onGateRemoved(t){w.push(t)}function D(t){if(!b(t))return!1
try{return t.remove(),!0}catch(t){return e("bosses.gates.remove",t),!1}}export function removeGate(t){const o=u(t)
if(!o)return!1
let n=!1
for(const e of[c(t),...v(o)])D(e)&&(n=!0)
return d(t,n&&G(o)),function(t){for(const o of w)try{o(t)}catch(t){e("bosses.gates.removed",t)}}(t),!0}export function removeGateEntity(t){const e=y(t)
return e?(removeGate(e.id),D(t),!0):D(t)}function _(t,e,o){return Math.abs(e.y-o.y)>8?1/0:Math.max(0,Math.hypot(e.x-o.x,e.z-o.z)-(t?.half??0))}export function removeNearest(t){const o=t.location,i=t.dimension.id,c=[]
try{for(const e of t.dimension.getEntities({location:o,maxDistance:16})){if(!n(e))continue
const t=s(e.typeId)
c.push({d:_(t,e.location,o),name:t?.name,run:()=>removeGateEntity(e)})}}catch(t){e("bosses.gates.nearest",t)}for(const t of a()){if(t.dim!==i)continue
const e=r(t.boss)
c.push({d:_(e,t,o)+.01,name:e?.name,run:()=>removeGate(t.id)})}const f=c.filter(t=>t.d<=8).sort((t,e)=>t.d-e.d)[0]
return f?(f.run(),{ok:!0,name:f.name??"gate"}):{ok:!1,msg:"No boss gate within 8 blocks of you. Stand next to it, or tap it and pick Remove Gate."}}export function removeAllGates(){const e=a().map(t=>t.id)
for(const t of e)removeGate(t)
let r=0
for(const e of E){let s=[]
try{s=t.getDimension(e).getEntities({families:[o]}).filter(n)}catch{s=[]}for(const t of s)D(t)&&r++}return{records:e.length,entities:r}}export function sweepGone(t){const o=r(t.boss),n=f(t)
if(!o||!n||!G(t))return!1
try{for(const e of n.getEntities({type:o.type,location:g(t),maxDistance:h}))x(e)===t.id&&e.remove()}catch(t){return e("bosses.gates.gone",t),!1}return m(t.id),!0}export function sweepGoneNear(t){for(const e of[...p()])t(e)&&sweepGone(e)}export function scanGates(t,e){const r=new Set,s={removed:0,adopted:0}
for(const a of t){let t=[]
try{t=a.dimension.getEntities({families:[o],location:a.location,maxDistance:e})}catch{t=[]}for(const e of t)n(e)&&!r.has(e.id)&&(r.add(e.id),l(e)?D(e)&&s.removed++:!y(e)&&i(e)&&s.adopted++)}return s}