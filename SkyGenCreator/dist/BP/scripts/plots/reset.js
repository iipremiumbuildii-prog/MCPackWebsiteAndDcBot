import{world as e}from"@minecraft/server"
import{Store as o}from"../core/db.js"
import{every as t}from"../core/events.js"
import{addResetPart as r}from"../core/reset.js"
import{setGenKeeper as s,setParkedGenRemover as n}from"../gens/reset.js"
import{deleteGenByKey as i,flushShards as f,gensInBox as d}from"../gens/storage.js"
import{forgetOwedEggs as c,oweEggs as m}from"./eggs.js"
import{workBox as p}from"./cells.js"
import{busyFor as a,isBusy as l,queueClear as u,queueJob as j,slotLoaded as w}from"./jobs.js"
import{isExtraKey as k,isTeamKey as h,membersOf as g,ownerIdOf as y,teamOfKey as b}from"./keys.js"
import{refreshLabel as O}from"./labels.js"
import{forgetAway as v}from"./runtime.js"
import{restoreSteps as I}from"./restore.js"
import{allManifests as P,deleteSave as x,flushSaves as F,manifestOf as W,takeParkedGens as R}from"./saves.js"
import{dropParkedGensOf as _}from"./saves_gens.js"
import{clearHolder as A,listPlots as $,plotAt as q,plotName as z,slotOf as B,syncRegionOwners as C,touch as D}from"./plots.js"
const E=new o("plot_resets",()=>({}))
export function keeperOf(o,t){if(!t||function(e,o){return E.data[e]===o||W(e)?.wipeFor===o}(t,o))return
const r=h(t)&&!b(t)?W(t)?.team?.ownerId??B(t)?.heirId:y(t)
if(!r||r===o)return
const s=e.getAllPlayers().find(e=>e.id===r)
return{id:r,name:s?.name??g(t).find(e=>e.id===r)?.name}}function G(e,o){const t=p(e),r=d(e.dim,t.min,t.max)
for(const e of r)i(e.key)
return f(),m(r.map(e=>e.rec).filter(e=>e.o!==o)),r.length}function H(e,o){m(R(e).filter(e=>e?.o&&e.o!==o)),x(e)}function J(e){e in E.data&&(delete E.data[e],E.flush())}function K(e){const o=E.data[e]
if(!o)return
const t=B(e)
a(e)||t&&(l(t.id)||t.reserved)||(t&&w(t)?j("plots.job.resetplayer",t,e,function*(e,o,t){if(!w(e))return{ok:!1,reason:"unloaded"}
G(e,t)
const r=yield*I(e,`§e${z(e)}§7 was reset by an admin, so you were sent to spawn.`)
return r.ok?(e.clean=!0,delete e.resetWipe,A(e),H(o,t),{ok:!0}):r}(t,e,o),o=>{o?.ok&&J(e)}):(t?function(e,o,t){G(e,t),e.clean=!1,e.resetWipe=!0,A(e),O(e),H(o,t)}(t,e,o):H(e,o),J(e)))}s((e,o,t)=>keeperOf(e,q(o,t)?.ownerId)),n(e=>_(e,o=>keeperOf(e,o)))
export function resetPlotsOf(e){const o=function(e){const o=[e]
for(const t of P())k(t.id)&&t.heir===e&&o.push(t.id)
return o}(e),t=function(e){const o=[]
for(const t of P())h(t.id)&&!b(t.id)&&(t.team?.ownerId??B(t.id)?.heirId)===e&&o.push(t)
return o}(e)
for(const r of t)r.wipeFor=e,o.push(r.id)
t.length&&F()
for(const t of o)E.data[t]=e
E.flush()
for(const e of o)K(e)
!function(e){let o=!1
for(const t of $()){const r=t.trusted??[]
r.some(o=>o.id===e)&&(t.trusted=r.filter(o=>o.id!==e),C(t),o=!0)}o&&D()
let t=!1
for(const o of P()){const r=o.trusted??[]
r.some(o=>o.id===e)&&(o.trusted=r.filter(o=>o.id!==e),t=!0)}t&&F()}(e),c(e),v(e)}export function pendingPlotResets(){return Object.keys(E.data)}function L(){let e=!1
for(const o of P())o.wipeFor&&E.data[o.id]!==o.wipeFor&&(E.data[o.id]=o.wipeFor,e=!0)
e&&E.flush()
for(const e of Object.keys(E.data))K(e)
for(const e of $())e.resetWipe&&(e.ownerId?(delete e.resetWipe,D()):e.reserved||l(e.id)||!w(e)||u(e,o=>{o?.ok&&(delete e.resetWipe,D())}))}export function initPlotReset(){t(100,"plots.reset",L)}r({id:"plots",label:"Plots",order:20,world:e=>resetPlotsOf(e.id)})
