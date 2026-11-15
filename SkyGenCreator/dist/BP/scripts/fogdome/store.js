import{system as o,world as t}from"@minecraft/server"
import{Store as e}from"../core/db.js"
import{every as n,warnThrottled as r}from"../core/events.js"
import{clamp as i,DIM_IDS as c}from"../core/util.js"
import{DEFAULT_COLOR as s,DEFAULT_RADIUS as d,MAX_DOMES as a,clampRadius as f,colorByRgb as m,colorOf as u}from"./palette.js"
export const DOME_TYPE="sg:fog_dome"
export const ID_PROP="sg:fog_dome_id"
export const DOME_TAG="sg_fog_dome"
export const SYNC_TICKS=40
export const RESPAWN_GRACE=40
const y=new e("fogdomes",()=>({next:1,list:[]})),l=new Map,g=o=>Math.round(100*o)/100,p=o=>({...o}),x=o=>({x:o.x,y:o.y,z:o.z}),h=(o,t)=>Math.hypot(o.x-t.x,o.y-t.y,o.z-t.z)
export function listDomes(){return y.data.list.map(p)}export function getDome(o){const t=y.data.list.find(t=>t.id===o)
return t?p(t):void 0}function D(o){try{return t.getDimension(o)}catch(t){return void r(`fogdome.dimension.${o}`,t)}}function v(o,t){const e=o.heightRange
return{x:g(t.x),y:g(i(t.y,e.min,e.max-1)),z:g(t.z)}}function P(o,t){try{const e=o.heightRange,n=i(Math.floor(t.y),e.min,e.max-1)
return void 0!==o.getBlock({x:Math.floor(t.x),y:n,z:Math.floor(t.z)})}catch{return!1}}function z(o){try{const t=o.getDynamicProperty(ID_PROP)
return"number"==typeof t?t:void 0}catch{return}}function _(o,t,e){try{o.getProperty(t)!==e&&o.setProperty(t,e)}catch(o){r("fogdome.property",o)}}function T(o,t){const[e,n,r]=u(t.c).rgb
_(o,"sg:radius",t.r),_(o,"sg:r",e),_(o,"sg:g",n),_(o,"sg:b",r)}function M(o){try{o.remove()}catch(o){r("fogdome.remove",o)}}function k(o,t,e,n,i){const c=x(o)
e.sort((o,t)=>h(o.location,c)-h(t.location,c))
const[s,...d]=e
for(const o of d)M(o)
if(s){if(l.delete(o.id),h(s.location,c)>.05){if(!P(t,c))return M(s)
try{s.teleport(c)}catch(o){r("fogdome.teleport",o)}}return T(s,o)}if(!P(t,c))return l.delete(o.id)
const a=l.get(o.id)
return i||void 0!==a?!i&&n-a<40?void 0:function(o,t){try{const e=t.spawnEntity(DOME_TYPE,x(o),{initialPersistence:!0})
return e.setDynamicProperty(ID_PROP,o.id),e.addTag(DOME_TAG),T(e,o),l.delete(o.id),e}catch(o){return void r("fogdome.spawn",o)}}(o,t):l.set(o.id,n)}function E(o,t){const e=y.data
if(e.list.length>=a)return M(o)
let n=d,i=s
try{n=f(o.getProperty("sg:radius")??d)
const t=["sg:r","sg:g","sg:b"].map(t=>o.getProperty(t))
i=m(t)?.key??s}catch{}const c=o.location,u={id:e.next++,dim:t,x:g(c.x),y:g(c.y),z:g(c.z),r:n,c:i}
e.list.push(u),y.save()
try{o.setDynamicProperty(ID_PROP,u.id),o.addTag(DOME_TAG)}catch(o){r("fogdome.adopt",o)}T(o,u)}export function syncDomes({only:t,force:e=!1}={}){const n=o.currentTick,i=y.data.list
for(const o of c){const c=D(o)
if(!c)continue
let s
try{s=c.getEntities({type:DOME_TYPE})}catch(o){r("fogdome.entities",o)
continue}const d=new Map,a=[]
for(const o of s){const t=z(o)
void 0===t?a.push(o):d.has(t)?d.get(t).push(o):d.set(t,[o])}for(const r of i){if(r.dim!==o)continue
const i=d.get(r.id)??[]
d.delete(r.id),void 0!==t&&t!==r.id||k(r,c,i,n,e&&t===r.id)}for(const o of d.values())for(const t of o)M(t)
for(const t of a)E(t,o)}}export function createDome({dimId:o,location:t,radius:e,color:n}){const r=y.data
if(r.list.length>=a)return{ok:!1,error:`There are already ${a} fog domes - remove one first.`}
const i=D(o)
if(!i)return{ok:!1,error:"That dimension is not available."}
const c=v(i,t),s={id:r.next++,dim:o,...c,r:f(e),c:u(n).key}
return r.list.push(s),y.save(),syncDomes({only:s.id,force:!0}),{ok:!0,dome:p(s)}}export function updateDome(o,t){const e=y.data.list.find(t=>t.id===o)
if(!e)return{ok:!1,error:"That fog dome is gone."}
if(void 0!==t.radius&&(e.r=f(t.radius)),void 0!==t.color&&(e.c=u(t.color).key),t.location){const o=D(t.dimId??e.dim)
if(!o)return{ok:!1,error:"That dimension is not available."}
Object.assign(e,{dim:o.id},v(o,t.location))}return y.save(),syncDomes({only:e.id,force:!0}),{ok:!0,dome:p(e)}}export function removeDome(o){const t=y.data,e=t.list.findIndex(t=>t.id===o)
if(e<0)return{ok:!1,error:"That fog dome is gone."}
const[n]=t.list.splice(e,1)
return y.save(),l.delete(o),syncDomes({only:-1}),{ok:!0,dome:p(n)}}export function domeInView(o){let t,e,n
try{t=o.getHeadLocation(),e=o.getViewDirection()}catch{return}let r=1/0
for(const i of y.data.list){if(i.dim!==o.dimension.id)continue
const c={x:t.x-i.x,y:t.y-i.y,z:t.z-i.z},s=c.x*e.x+c.y*e.y+c.z*e.z,d=s*s-(c.x*c.x+c.y*c.y+c.z*c.z-i.r*i.r)
if(d<0)continue
const a=Math.sqrt(d),f=-s-a>=0?-s-a:-s+a
f<0||f>320||f>=r||(n=i,r=f)}return n?p(n):void 0}export function colourName(o){return u(o.c).name}export function initDomes(){n(40,"fogdome.sync",()=>syncDomes())}