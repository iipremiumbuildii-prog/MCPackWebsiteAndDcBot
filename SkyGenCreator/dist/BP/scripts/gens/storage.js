import{system as e}from"@minecraft/server"
import{deleteKey as t,listKeys as n,loadJSON as o,saveJSON as r,Store as s}from"../core/db.js"
import{warnThrottled as u}from"../core/events.js"
import{dimIndex as i,parsePosKey as c,posKey as f}from"../core/util.js"
const a=64,l="gens:",d=new Map,p=new Map,g=new Set,x=new Map,h=new Map
let y,m=0,w=!1,$=!1
const b=new s("gentrust",()=>({}))
function v(e){const t=e.split(",")
return`${l}${t[0]}:${Math.floor(+t[1]/a)}:${Math.floor(+t[3]/a)}`}function k(e){let t=p.get(e)
return t||(t={},p.set(e,t)),t}function z(e,t){if(!e)return
const n=(x.get(e)??0)+t
n>0?x.set(e,n):x.delete(e)}export function getGen(e,t){return d.get(f(e,t))}export function getGenByKey(e){return d.get(e)}export function genKeys(){return y||(y=[...d.keys()]),y}export function genCount(){return d.size}export function genVersion(){return m}export function countOf(e){return x.get(e)??0}export function ownerNameOf(e){return h.get(e)}export function topOwners(e=10){return[...x.entries()].sort((e,t)=>t[1]-e[1]).slice(0,e).map(([e,t])=>({id:e,name:h.get(e)??"§8(unknown)",count:t}))}export function countsByType(){const e=new Map
for(const t of d.values())e.set(t.t,(e.get(t.t)??0)+1)
return e}export function gensInBox(e,t,n){const o=i(e),r=[],s=Math.floor(t.x/a),u=Math.floor(n.x/a),c=Math.floor(t.z/a),f=Math.floor(n.z/a)
for(let e=s;e<=u;e++)for(let s=c;s<=f;s++){const u=p.get(`${l}${o}:${e}:${s}`)
if(u)for(const e of Object.keys(u)){const o=d.get(e)
if(!o)continue
const s=e.split(","),u={x:+s[1],y:+s[2],z:+s[3]}
u.x<t.x||u.x>n.x||u.y<t.y||u.y>n.y||u.z<t.z||u.z>n.z||r.push({key:e,pos:u,rec:o})}}return r}export function gensOf(e){const t=[]
for(const[n,o]of d){if(o.o!==e)continue
const{dimId:r,pos:s}=c(n)
t.push({key:n,dimId:r,pos:s,rec:o})}return t}export function setGen(e,t,n){if(!n?.o)return void u("gens.setGen.ownerless",new Error(`refused an ownerless gen record (${n?.t}) - public gens are not supported`))
const o=f(e,t),r=d.get(o)
return r&&z(r.o,-1),d.set(o,n),k(v(o))[o]=n,z(n.o,1),n.o&&n.n&&h.set(n.o,n.n),r||(y=void 0),m++,markDirty(o),n}export function deleteGen(e,t){return deleteGenByKey(f(e,t))}export function deleteGenByKey(e){const t=d.get(e)
return!!t&&(z(t.o,-1),d.delete(e),delete k(v(e))[e],y=void 0,m++,markDirty(e),!0)}export function setGenOwner(e,t,n){const o=d.get(e)
return!(!o||!t||(z(o.o,-1),o.o=t,n?o.n=n:delete o.n,z(t,1),n&&h.set(t,n),m++,markDirty(e),0))}export function markDirty(t){g.add(v(t)),w||(w=!0,e.runTimeout(()=>{w=!1,flushShards()},40))}export function flushShards(){if(g.size){for(const e of g)try{const n=p.get(e)
n&&0!==Object.keys(n).length?r(e,n):(p.delete(e),t(e))}catch(e){u("gens.flush",e)}g.clear()}}export function getTrust(e){return b.data[e]??[]}export function isTrusted(e,t){return getTrust(e).some(e=>e.i===t)}export function addTrust(e,t,n){if(e===t)return!1
const o=b.data[e]??=[]
return!o.some(e=>e.i===t)&&(o.push({i:t,n}),b.save(),!0)}export function removeTrust(e,t){const n=b.data[e]
if(!n)return!1
const o=n.findIndex(e=>e.i===t)
return!(o<0||(n.splice(o,1),n.length||delete b.data[e],b.save(),0))}export function dropTrustOf(e){let t=b.data[e]?.length??0
delete b.data[e]
for(const[n,o]of Object.entries(b.data)){const r=o.filter(t=>t.i!==e)
r.length!==o.length&&(t+=o.length-r.length,r.length?b.data[n]=r:delete b.data[n])}return b.flush(),t}export function initStorage(){if($)return
$=!0
let e=0,t=0
for(const r of n(l)){const n=o(r,void 0)
if(n&&"object"==typeof n){p.set(r,n)
for(const[e,o]of Object.entries(n))o&&"string"==typeof o.t&&(o.o?(d.set(e,o),z(o.o,1),o.o&&o.n&&h.set(o.o,o.n)):(delete n[e],g.add(r),t++))}else e++}y=void 0,m++,console.warn(`[SkyGen] gens: loaded ${d.size} gens from ${p.size} regions${e?` (${e} unreadable)`:""}.`),t&&(console.warn(`[SkyGen] gens: removed ${t} old public gen(s) - public gens are no longer supported.`),flushShards())}e.beforeEvents.shutdown.subscribe(()=>flushShards())
