import{gensSummary as e,liveGens as o,oweEggs as t,takeLiveGens as r}from"./eggs.js"
import{areaBox as n,isCellSlot as s,slabsOf as i,volumeHasBlocks as a}from"./cells.js"
import{busyFor as u,dimensionOf as l,isBusy as f,queueJob as m,slotLoaded as c}from"./jobs.js"
import{displayName as d,isExtraKey as g,isPlotOwner as p,ownerNameOf as k,plotKeyOf as y}from"./keys.js"
import{restoreSteps as x}from"./restore.js"
import{deleteSave as v,ensureManifest as b,flushSaves as j,hasSave as w,manifestOf as h,takeParkedGens as Y,writeGeneration as z}from"./saves.js"
import{captureGens as P}from"./saves_gens.js"
import{buildUpgradeRing as T}from"./upgrade_build.js"
import{baseArea as q,cfg as A,clearHolder as E,plotName as S,slotOf as $,touch as D}from"./plots.js"
function F(e){return{ok:!1,error:e}}function _(e="You are too far from your plot for the game to read its blocks."){return{...F(e),far:!0}}function B(e){const o=y(e.id)
if(!p(e.id,o))return{error:`Only the team owner (§f${k(o)}§c) can do that.`}
const t=$(o)
return u(o)||t&&(f(t.id)||t.reserved)?{error:"Your plot is busy — try again in a moment."}:{key:o,slot:t}}export function requestSurvey(t,r){const n=B(t)
return n.error?F(n.error):n.slot?c(n.slot)?m("plots.job.survey",n.slot,n.key,function*(t){const r=l(t)
if(!r||!c(t))return{ok:!1,reason:"unloaded"}
let n=0,u=0,f=0,m=0
const d=(t.max.x-t.min.x+1)*(t.max.z-t.min.z+1)
for(const e of i({min:t.min,max:t.max},r))if(!s(t)||a(r,e.from,e.to))for(let o=e.from.y;o<=e.to.y;o++){for(let e=t.min.x;e<=t.max.x;e++)for(let s=t.min.z;s<=t.max.z;s++){const t=r.getBlock({x:e,y:o,z:s})
if(!t)return{ok:!1,reason:"unloaded"}
if(t.isAir)continue
n++
const i=t.getComponent("minecraft:inventory")?.container
if(i){u++
for(let e=0;e<i.size;e++)f+=i.getItem(e)?.amount??0}}m+=d,m>=8192&&(m=0,yield)}return{ok:!0,blocks:n,containers:u,items:f,gens:e(o(t).map(e=>e.rec))}}(n.slot),r):_():F("Your plot is packed away. TP to Plot first, so what it holds can be counted and wiped.")}function*C(e,o,n){const s=l(e)
if(!s)return{ok:!1,reason:"dimension"}
if(!c(e))return{ok:!1,reason:"unloaded"}
const i=Y(o),a=t([...r(e),...i]),u=yield*x(e,n)
return u.ok?{ok:!0,eggs:a,dim:s}:{...u,eggs:a}}export function requestReset(e,o){const t=B(e)
return t.error?F(t.error):t.slot?c(t.slot)?(b(t.key,d(t.key,e.name)),m("plots.job.reset",t.slot,t.key,function*(e,o){const t=yield*C(e,o,`§e${S(e)}§7 is being reset to empty, so you were sent to spawn.`)
if(!t.ok)return t
yield*function*(e,o){const t=e.level??0
if(!s(e)||t<1)return
let r=n(e,q(e))
for(let n=0;n<t;n++){const t=T(o,r,e.groundY,n)
if(!t.ok)return
r=t.box,yield}}(e,t.dim),e.home=void 0,e.clean=!1,D()
const r=yield*z(e,t.dim,{includeEntities:!1!==A().saveEntities})
return r.ok?(P(e,{remove:!1}),e.lastSave=Date.now(),e.dirty=!1,D(),{ok:!0,eggs:t.eggs}):{ok:!1,reason:"error",error:r.error,eggs:t.eggs}}(t.slot,t.key),o)):_():F("Your plot is packed away. TP to Plot first.")}export function deleteSummary(t){const r=y(t.id),n=$(r),s=h(r),i=n?o(n).map(e=>e.rec):s?.gensLive?[]:(s?.gens??[]).map(e=>e.r)
return{key:r,slot:n,exists:!!n||w(r),savedAt:s?.savedAt,gens:e(i)}}export function requestDeleteForever(e,o){const r=B(e)
if(r.error)return F(r.error)
const{key:n,slot:s}=r
if(s){if(!c(s))return _("You are too far from your plot for the game to read its blocks. TP to Plot first.")
const e=m("plots.job.delete",s,n,function*(e,o){const t=yield*C(e,o,`§e${S(e)}§7 was deleted, so you were sent to spawn.`)
return t.ok?(e.clean=!0,E(e),v(o),{ok:!0,eggs:t.eggs}):t}(s,n),o)
return e.ok?{ok:!0,queued:!0}:e}if(!w(n)&&!h(n))return F("You have no plot to delete.")
const i=t(Y(n))
return v(n),j(),o?.({ok:!0,eggs:i}),{ok:!0,eggs:i}}export function deleteExtraForever(e,o){const r=h(o)
if(!g(o)||!r||r.heir!==e.id)return F("That plot is not kept for you.")
if($(o)||u(o))return F("That plot is still being packed away — try again in a moment.")
const n=t(Y(o))
return v(o),{ok:!0,eggs:n}}