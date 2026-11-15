import{every as e,warnThrottled as o}from"../core/events.js"
import{dimensionOf as r,slotLoaded as n}from"./blockops.js"
import{placeSaveSteps as t,restoreSteps as s}from"./restore.js"
import{flushSaves as i,manifestOf as u,writeGeneration as l}from"./saves.js"
import{captureGens as d}from"./saves_gens.js"
import{captureFreeState as a}from"./states.js"
import{cfg as c,clearHolder as f,plotName as p,setHolder as y,touch as m}from"./plots.js"
export{airSteps,dimensionOf,evacuate,fillBoxes,removeEntities,slotLoaded,spawnDest}from"./blockops.js"
const k=[]
let b,v
function j(e){return k.push(e),{ok:!0,queued:k.length+(b?1:0)}}const x=[]
export function onJobFinished(e){"function"==typeof e&&x.push(e)}function g(e,r){b=void 0
try{e.done?.(r??{ok:!0})}catch(r){o(`${e.label}.done`,r)}for(const r of x)try{r(e.slots)}catch(r){o(`${e.label}.finished`,r)}}function h(){if(b||(b=k.shift()),!b)return
let e
try{e=b.gen.next()}catch(e){return o(b.label,e),void g(b,{ok:!1,error:`${e}`})}e.done&&g(b,e.value)}export function initJobs(){void 0===v&&(v=e(1,"plots.jobs",h))}export function isBusy(e){return!!b?.slots.includes(e)||k.some(o=>o.slots.includes(e))}export function busyFor(e){return b?.playerId===e||k.some(o=>o.playerId===e)}export function jobCount(){return k.length+(b?1:0)}function*I(e,{park:o}){const t=r(e)
if(!t)return{ok:!1,reason:"dimension"}
if(!n(e))return{ok:!1,reason:"unloaded"}
const s=yield*l(e,t,{includeEntities:!1!==c().saveEntities})
return s.ok?(d(e,{remove:!!o}),e.lastSave=Date.now(),e.dirty=!1,m(),{ok:!0}):{ok:!1,reason:"error",error:s.error}}function*B(e,o,r){const n=u(o),s=yield*t(e,n)
return s.ok?(y(e,o,r,n?.trusted??[],s.home),e.clean=!1,e.lastSave=n?.savedAt||Date.now(),e.reserved=void 0,n&&(n.slot=e.id,i()),m(),{ok:!0,fresh:!n?.gen}):s}function*q(e,{park:o=!0}={}){if(!e.savedForUnload){const r=yield*I(e,{park:o})
if(!r.ok)return r
e.savedForUnload=!0,m()}const r=yield*s(e)
if(!r.ok)return r
const n=u(e.ownerId)
return n&&(n.slot=void 0,i()),f(e),{ok:!0}}function w(e){return{ok:!1,error:`${p(e)} is busy — try again in a moment.`}}export function queueLoad(e,o,r,n){return isBusy(e.id)?w(e):j({label:"plots.job.load",slots:[e.id],playerId:o,gen:B(e,o,r),done:n})}export function queueSave(e,o){return isBusy(e.id)?w(e):j({label:"plots.job.save",slots:[e.id],playerId:e.ownerId,gen:I(e,{park:!1}),done:o})}export function queueUnload(e,o){return isBusy(e.id)?w(e):j({label:"plots.job.unload",slots:[e.id],playerId:e.ownerId,gen:q(e),done:o})}export function queueMove(e,o,r,n,t){return isBusy(e.id)||isBusy(o.id)?{ok:!1,error:"One of those spaces is busy — try again in a moment."}:j({label:"plots.job.move",slots:[e.id,o.id],playerId:r,gen:function*(){const t=yield*q(e)
return t.ok?yield*B(o,r,n):t}(),done:t})}export function queueJob(e,o,r,n,t){return isBusy(o.id)?w(o):j({label:e,slots:[o.id],playerId:r,gen:n,done:t})}export function queueClear(e,o){return isBusy(e.id)?w(e):j({label:"plots.job.clear",slots:[e.id],gen:s(e),done:o})}export function queueCaptureState(e,o,t="cell"){return isBusy(e.id)?w(e):e.ownerId||e.reserved?{ok:!1,error:`${p(e)} is not free.`}:j({label:"plots.job.state",slots:[e.id],gen:function*(){const o=r(e)
if(!o)return{ok:!1,reason:"dimension"}
if(!n(e))return{ok:!1,reason:"unloaded"}
const s=yield*a(e,o,t)
return s.ok?(e.clean=!0,m(),s):{ok:!1,reason:"error",error:s.error}}(),done:o})}