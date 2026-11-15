import{world as t}from"@minecraft/server"
import{Store as e}from"../core/db.js"
import{warnThrottled as o}from"../core/events.js"
import{bossSpot as r,COOLDOWN_DEFAULT as n,COOLDOWN_MAX as i,COST_MAX as s,gateOfBoss as a,gateOfType as d,placementFor as c,snapYaw as f}from"./gates_data.js"
import{blockAt as p}from"./spot.js"
import{plotAt as u}from"../plots/plots.js"
const l=new e("boss_gates",()=>({v:2,next:1,allowMore:!1,gates:[],gone:[]}))
export const GATE_PROP="sg:gate"
export const MATCH_RADIUS=2
export const MISSING_CHECKS=2
const g=new Map,y=new Map
export function data(){const t=l.data
return t.gates=Array.isArray(t.gates)?t.gates:[],t.gone=Array.isArray(t.gone)?t.gone:[],t.next=Number.isFinite(t.next)?t.next:1,t}function x(t,e,o,r){if(null===t||""===t||void 0===t)return r
const n=Math.round(Number(t))
return Number.isFinite(n)?Math.min(o,Math.max(e,n)):r}export function allGates(){return data().gates}export function gateById(t){return data().gates.find(e=>e.id===t)}export function gatesOfBoss(t){return data().gates.filter(e=>e.boss===t)}export function allowMore(){return!0===data().allowMore}export function setAllowMore(t){return data().allowMore=!!t,l.save(),allowMore()}export function defaultPrice(t){return a(t)?.price??0}export function costOf(t){const e=defaultPrice(t?.boss)
let o=e
return void 0!==t?.price?o=x(t.price,0,s,e):"money"===t?.mode&&(o=x(t.money,0,s,e)),{price:o,cooldown:x(t?.cooldown,0,i,n),bring:!0===t?.bring}}export function setGateCost(t,e){const o=gateById(t)
if(!o)return
const r=costOf(o)
return o.price=x(e.price,0,s,r.price),o.cooldown=x(e.cooldown,0,i,r.cooldown),o.bring=void 0===e.bring?r.bring:!!e.bring,delete o.mode,delete o.money,l.save(),costOf(o)}export function clearGates(){const t=data()
t.gates=[],t.gone=[],t.allowMore=!1,l.save(),g.clear(),y.clear()}export const posOf=t=>({x:t.x,y:t.y,z:t.z})
export function propOf(t){try{const e=t.getDynamicProperty("sg:gate")
return"string"==typeof e?e:void 0}catch{return}}export function valid(t){try{return!!t?.isValid}catch{return!1}}export function dimOf(e){try{return t.getDimension(e.dim)}catch{return}}export function spotLoaded(t){const e=dimOf(t)
return!!e&&!!p(e,{x:Math.floor(t.x),y:Math.floor(t.y),z:Math.floor(t.z)})}export function onSpot(t){const e=a(t.boss),o=dimOf(t)
if(!e||!o)return[]
try{return o.getEntities({type:e.type,location:posOf(t),maxDistance:2}).filter(e=>{const o=propOf(e)
return o===t.id||void 0===o||!gateById(o)&&!isGoneId(o)})}catch{return[]}}export function gateEntity(t){const e=g.get(t.id)
if(valid(e))return e
g.delete(t.id)
const o=onSpot(t),r=o.find(e=>propOf(e)===t.id)??o[0]
return r?(propOf(r)!==t.id&&r.setDynamicProperty("sg:gate",t.id),g.set(t.id,r),r):void 0}export function cachedEntity(t){return g.get(t)}function m(t){const e=a(t.boss),o=dimOf(t)
if(!e||!o)throw new Error(`no gate type or dimension for ${t.boss} in ${t.dim}`)
const r=o.spawnEntity(e.type,posOf(t),{initialRotation:t.rot})
try{r.setRotation({x:0,y:t.rot})}catch{}return r.setDynamicProperty("sg:gate",t.id),g.set(t.id,r),y.delete(t.id),r}export function ensureGate(t){const e=onSpot(t),r=g.get(t.id),n=(valid(r)?e.find(t=>t.id===r.id):void 0)??e.find(e=>propOf(e)===t.id)??e[0]
for(const t of e)if(t!==n)try{t.remove()}catch{}if(n)return propOf(n)!==t.id&&n.setDynamicProperty("sg:gate",t.id),g.set(t.id,n),y.delete(t.id),"ok"
const i=(y.get(t.id)??0)+1
if(y.set(t.id,i),i<2)return"waiting"
try{return m(t),console.warn(`[SkyGen] boss gate ${t.id} (${t.boss}) was missing at ${t.x}, ${t.y}, ${t.z} - spawned it again.`),"respawned"}catch(t){return o("bosses.gates.respawn",t),"failed"}}export function forgetMissing(t){y.delete(t)}export function dropRecord(t,e){const o=data(),r=gateById(t)
if(r)return o.gates=o.gates.filter(e=>e.id!==t),e||o.gone.some(e=>e.id===t)||o.gone.push({id:r.id,boss:r.boss,dim:r.dim,x:r.x,y:r.y,z:r.z}),l.save(),g.delete(t),y.delete(t),r}export function goneGates(){return data().gone}export function dropGone(t){const e=data()
e.gone=e.gone.filter(e=>e.id!==t),l.save()}export function isGoneId(t){if(!t)return!1
const e=data()
if(e.gone.some(e=>e.id===t))return!0
const o=/^g(\d+)$/.exec(t)
return!!o&&Number(o[1])<e.next&&!gateById(t)}export function isGoneGate(t){return isGoneId(propOf(t))}export function recordNear(t,e,o){const r=d(t)
if(r&&o)return data().gates.find(t=>t.boss===r.boss&&t.dim===e&&Math.hypot(t.x-o.x,t.y-o.y,t.z-o.z)<=2)}export function recordOfEntity(t){const e=d(t?.typeId)
if(!e)return
const o=propOf(t),r=o?gateById(o):void 0
if(r&&r.boss===e.boss)return r
if(!o||!isGoneId(o))try{return recordNear(t.typeId,t.dimension?.id,t.location)}catch{return}}export function adoptGate(t){const e=d(t?.typeId)
if(!e||!valid(t)||isGoneGate(t)||recordOfEntity(t))return
let o,r=0
try{o={...t.location},r=t.getRotation().y}catch{if(!o)return}const i=data(),s={id:`g${i.next}`,boss:e.boss,dim:t.dimension.id,x:o.x,y:o.y,z:o.z,rot:f(r),cooldown:n}
return i.next++,i.gates.push(s),l.save(),t.setDynamicProperty("sg:gate",s.id),g.set(s.id,t),console.warn(`[SkyGen] boss gate ${s.id}: registered a ${e.type} that was not placed with Place Here, at ${Math.floor(o.x)}, ${Math.floor(o.y)}, ${Math.floor(o.z)}.`),s}export function gateRecordOf(t){return recordOfEntity(t)??adoptGate(t)}function h(t,e){return Math.hypot(t.x-e.x,t.z-e.z)}export function placeGate(t,e){const o=a(e)
if(!o)return{ok:!1,msg:"There is no gate for that boss."}
const i=data(),s=gatesOfBoss(e)
if(s.length&&!allowMore()){const t=s[0]
return{ok:!1,msg:`The ${o.name} already stands at ${Math.floor(t.x)}, ${Math.floor(t.y)}, ${Math.floor(t.z)}. Remove it first, or turn on "More Gates" to place another.`}}const{pos:d,rot:g}=c(o,t.location,t.getViewDirection()),y=t.dimension
if(!p(y,{x:Math.floor(d.x),y:d.y,z:Math.floor(d.z)}))return{ok:!1,msg:"The gate's spot is outside the world or not loaded. Stand somewhere else and try again."}
if(function(t,e,o,n){const i=e.half,s=[o,r(e,o,n)]
for(const t of[-i,i])for(const e of[-i,i])s.push({x:o.x+t,y:o.y,z:o.z+e})
try{return s.some(e=>!!u(t,e))}catch{return!1}}(y,o,d,g))return{ok:!1,msg:"That spot is (partly) inside a plot space - plots are saved and cleared with everything in them. Place the gate outside the plot spaces."}
for(const t of i.gates){const e=a(t.boss)
if(t.dim===y.id&&e&&!(Math.abs(t.y-d.y)>8)&&h(t,d)<o.half+e.half+1)return{ok:!1,msg:`Too close to the ${e.name} at ${Math.floor(t.x)}, ${Math.floor(t.y)}, ${Math.floor(t.z)}: gates need room around them.`}}const x={id:`g${i.next}`,boss:e,dim:y.id,x:d.x,y:d.y,z:d.z,rot:f(g),cooldown:n}
let w
try{w=m(x)}catch(t){return{ok:!1,msg:`The game refused to place the gate here (${String(t?.message??t).split("\n")[0].slice(0,120)}).`}}return i.next++,i.gates.push(x),l.save(),{ok:!0,gate:x,entity:w}}