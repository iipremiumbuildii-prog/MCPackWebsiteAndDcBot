import{world as t}from"@minecraft/server"
export const TP_STEP=2.5
export const TP_GRACE=20
const e=new Array(64),n=new Map,o=t=>(t%64+64)%64,s=(t,e)=>Math.hypot(t.x-e.x,t.y-e.y,t.z-e.z)
export function noteClock(t){e[o(t)]={t,ms:Date.now()}}export function realMs(t,n){const s=e[o(t-n)]
return s&&s.t===t-n?Math.max(0,Date.now()-s.ms):50*n}function i(t){try{const e=t.location,n=t.dimension?.id
if(!e||![e.x,e.y,e.z].every(Number.isFinite))return
return{x:e.x,y:e.y,z:e.z,dim:n}}catch{return}}function r(t,e,n,o){const i=Math.max(1,o-e.t)
return s(e,n)>(2.5+2*t.step)*i}export function samplePlayer(t,e){const o=i(t)
if(!o)return
let c=n.get(t.id)
c||(c={dim:o.dim,hist:[],step:0,h:0,v:0,tpAt:void 0,seen:e},n.set(t.id,c)),c.seen=e,c.dim!==o.dim&&(c.dim=o.dim,c.hist=[],c.step=c.h=c.v=0,c.tpAt=e)
const f=c.hist[c.hist.length-1]
if(f&&f.t===e)c.hist.pop()
else if(f){const t=Math.max(1,e-f.t)
r(c,f,o,e)?(c.tpAt=e,c.step=c.h=c.v=0):(c.step=s(f,o)/t,c.h=Math.hypot(o.x-f.x,o.z-f.z)/t,c.v=(o.y-f.y)/t)}c.hist.push({x:o.x,y:o.y,z:o.z,t:e}),c.hist.length>6&&c.hist.shift()}export function sampleAll(e){for(const n of t.getAllPlayers())samplePlayer(n,e)
if(e%200==0)for(const[t,o]of n)e-o.seen>100&&n.delete(t)}export function teleportedRecently(t,e){const o=n.get(t?.id)
if(!o)return!1
const s=o.hist[o.hist.length-1],c=s&&i(t)
return c&&(c.dim!==o.dim||r(o,s,c,e))&&(o.tpAt=e),void 0!==o.tpAt&&e-o.tpAt<20}export function pastOffsets(t,e,o){const s=n.get(t?.id),r=s&&i(t)
if(!r||r.dim!==s.dim)return{offsets:[],covered:!1}
const c=[]
for(const t of s.hist){if(t.t<e-o)continue
const n={x:t.x-r.x,y:t.y-r.y,z:t.z-r.z}
Math.abs(n.x)+Math.abs(n.y)+Math.abs(n.z)>.01&&c.push(n)}const f=s.hist[0]
return{offsets:c,covered:!!f&&f.t<=e-o+1}}export function stepOf(t){const e=n.get(t?.id)
return{h:e?.h??0,v:e?.v??0}}export function forgetTrack(t){n.delete(t)}export function resetTracks(){n.clear()}