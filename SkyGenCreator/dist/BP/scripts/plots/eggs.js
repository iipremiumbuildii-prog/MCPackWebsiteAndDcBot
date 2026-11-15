import{world as e}from"@minecraft/server"
import{Store as t}from"../core/db.js"
import{warnThrottled as o}from"../core/events.js"
import{err as n,info as r}from"../core/ui.js"
import{clearBlock as s}from"../gens/actions.js"
import{accrue as g,levelOf as i,storageLevelOf as f,storedOf as c,tierOf as m}from"../gens/levels.js"
import{giveItem as a}from"../gens/place.js"
import{getGenType as l,makeGenEgg as u}from"../gens/registry.js"
import{deleteGenByKey as d,flushShards as p,gensInBox as h}from"../gens/storage.js"
const v=new t("ploteggs",()=>({}))
function y(e){return{t:e.t,l:i(e),s:f(e),m:e.m?1:0,v:m(e)}}export function gensSummary(e){let t=0,o=0,n=0
for(const r of e)r?.o?t++:o++,n+=c(r)
return{owned:t,publicGens:o,stored:n,total:t+o}}export function liveGens(e){const t=h(e.dim,e.min,e.max)
for(const e of t)g(e.rec,e.key)
return t}export function takeLiveGens(t){const o=e.getDimension(t.dim),n=h(t.dim,t.min,t.max)
for(const e of n)s(o,e.pos,l(e.rec.t)),d(e.key)
return p(),n.map(e=>e.rec)}export function oweEggs(e){const t=new Set
let o=0
for(const n of e){if(!n?.o||"string"!=typeof n.t)continue
const e=v.data[n.o]??={n:n.n,eggs:[]}
n.n&&(e.n=n.n),e.eggs.push(y(n)),t.add(n.o),o++}if(!o)return 0
v.flush()
for(const e of t)deliverEggs(e)
return o}export function owedEggs(e){return v.data[e]?.eggs.length??0}export function forgetOwedEggs(e){const t=owedEggs(e)
return v.data[e]?(delete v.data[e],v.flush(),t):0}export function deliverEggs(t){const s=v.data[t]
if(!s?.eggs?.length)return 0
const g=e.getAllPlayers().find(e=>e.id===t)
if(!g)return 0
const i=s.eggs.splice(0)
delete v.data[t],v.flush()
const f=[]
let c=0,m=!1
for(const e of i){let t
try{t=u(e.t,1,{l:e.l,s:e.s,m:e.m,v:e.v})}catch(t){o("plots.eggs.make",t),f.push(e)
continue}a(g,t)||(m=!0),c++}return f.length&&(v.data[t]={n:s.n,eggs:f},v.flush(),n(g,`${f.length} gen egg(s) from a wiped plot could not be made. They are kept for you - ask an admin.`)),c&&r(g,`§f${c}§7 gen egg(s) from a wiped plot were given back to you.${m?" Some did not fit and are at your feet.":""}`),c}