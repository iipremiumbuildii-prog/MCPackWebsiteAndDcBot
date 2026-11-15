import{world as e}from"@minecraft/server"
import{clearBlock as n}from"../gens/actions.js"
import{accrue as o,resetAccrual as r}from"../gens/levels.js"
import{getGenType as t}from"../gens/registry.js"
import{deleteGenByKey as s,gensInBox as i,setGen as f}from"../gens/storage.js"
import{isCellSlot as m,reachBox as c,saveBoxOf as g,workBox as p}from"./cells.js"
import{allManifests as d,ensureManifest as a,flushSaves as l}from"./saves.js"
export function captureGens(e,{remove:n}){const r=g(e),t=p(e).min,f=i(e.dim,r.min,r.max),c=a(e.ownerId,e.ownerName)
for(const e of f)o(e.rec,e.key)
if(c.gens=f.map(e=>({p:{x:e.pos.x-t.x,y:e.pos.y-t.y,z:e.pos.z-t.z},r:e.rec})),m(e)?c.gensAt="cell":delete c.gensAt,c.gensLive=!n,n)for(const e of f)s(e.key)
return l(),c.gens.length}export function dropParkedGensOf(e,n){let o=0
for(const r of d()){const t=r.gens??[]
if(!t.some(n=>n.r?.o===e))continue
const s=n?.(r.id)
if(s){for(const n of t)n.r?.o===e&&(n.r.o=s.id,n.r.n=s.name,o++)
continue}const i=t.filter(n=>n.r?.o!==e)
if(!r.gensLive){r.dead=r.dead??[]
for(const n of t)n.r?.o===e&&r.dead.push({p:n.p,t:n.r.t})}o+=t.length-i.length,r.gens=i}return o&&l(),o}export function restoreGens(o,s,i=s.min){if(o&&(o.gensLive=!1),function(o,r,s){if(!o?.dead?.length)return 0
const i=e.getDimension(r.dim)
for(const e of o.dead)n(i,{x:s.x+e.p.x,y:s.y+e.p.y,z:s.z+e.p.z},t(e.t))
o.dead.length
delete o.dead,l()}(o,s,i),!o?.gens?.length)return 0
for(const e of o.gens)r(e.r),f(s.dim,{x:i.x+e.p.x,y:i.y+e.p.y,z:i.z+e.p.z},e.r)
const m=o.gens.length
return o.gens=[],l(),m}export function dropGensIn(e){const n=c(e),o=i(e.dim,n.min,n.max)
for(const e of o)s(e.key)
return o.length}