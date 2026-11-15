import{world as e}from"@minecraft/server"
import{Store as o}from"../core/db.js"
import{addMoney as t,fmtMoney as r,getMoney as n,onMoneyChange as a,roundMoney as s,takeMoney as i,withMoneyReason as l}from"../core/money.js"
import{info as u}from"../core/ui.js"
import{CELL as c,isCellSlot as d,validArea as f}from"./cells.js"
import{busyFor as p,dimensionOf as m,isBusy as x,queueJob as g,slotLoaded as h}from"./jobs.js"
import{displayName as b,isPlotOwner as w,ownerNameOf as y,plotKeyOf as k}from"./keys.js"
import{ensureManifest as v,flushSaves as $}from"./saves.js"
import{buildUpgradeRing as z,layDenyRing as j,nextUpgrade as U,upgradeCost as T}from"./upgrade_build.js"
import{setBuildArea as O,slotOf as P,touch as Y}from"./plots.js"
const I="restart",R=new o("plotupgrades",()=>({open:{},owed:{}}))
function C(){const e=R.data
return e.open??={},e.owed??={},e}function q(e){return{ok:!1,error:e}}const A=()=>({...q("You are too far from your plot for the game to build its new edge."),far:!0}),N=e=>`${e} upgrade${1===e?"":"s"}`,B=(e,o)=>`${r(e)} is back in your balance: ${o===I?"plot upgrades a restart stopped":"plot upgrades that could not be built"}.`
export function upgradePath(e,o=0){const t=[]
let r={min:{x:e.min.x,z:e.min.z},max:{x:e.max.x,z:e.max.z}}
for(let e=0;e<c;e++){const n=U(r)
if(!n?.ring)break
r={min:{x:r.min.x-n.ring,z:r.min.z-n.ring},max:{x:r.max.x+n.ring,z:r.max.z+n.ring}},t.push({level:o+e+1,cost:T(o+e),w:n.nextW,d:n.nextD})}return t}function D(e){let o=0
for(const t of e)o=s(o+t)
return o}export function batchCost(e,o){return D(e.slice(0,Math.max(0,o)).map(e=>e.cost))}export function affordableUpgrades(e,o){let t=0,r=0
for(const n of e){if(t=s(t+n.cost),t>o)break
r++}return r}export function upgradeInfo(e){const o=k(e.id)
if(!w(e.id,o))return{error:`Only the team owner (§f${y(o)}§c) can upgrade the plot.`}
const t=P(o)
if(!t)return{error:"Place your plot in a space first (TP to Plot or Claim a Plot)."}
if(!d(t))return{error:"This space is too close to another one to grow. Ask an admin to lay the spaces out again."}
const r=t.level??0,a=t.max.x-t.min.x+1,s=t.max.z-t.min.z+1,i=upgradePath(t,r),l=n(e)
return{key:o,slot:t,level:r,width:a,depth:s,steps:i,balance:l,next:i[0]?.w??a,left:i.length,cost:T(r),afford:affordableUpgrades(i,l)}}export function checkUpgrades(e,o=1,t={}){const n=upgradeInfo(e)
if(n.error)return q(n.error)
const{key:a,slot:s,level:i,steps:l,balance:u}=n,d=Number(o)
if(!l.length)return q(`Your plot is already as big as it can get (${c}x${c}).`)
if(!Number.isInteger(d)||d<1)return q("Choose how many upgrades to buy: 1 or more.")
if(d>l.length)return q(`Only ${N(l.length)} more fit: ${c}x${c} is the most.`)
if(void 0!==t.level&&t.level!==i)return q("Your plot changed since you chose. Open Upgrade Plot again.")
if(function(e,o){return p(e)||x(o.id)||!!o.reserved||!!o.pending||!!C().open[e]}(a,s))return q("Your plot is busy — try again in a moment.")
const f=l.slice(0,d).map(e=>e.cost),m=D(f)
return u<m?q(`${1===d?"The next upgrade costs":`${N(d)} cost`} ${r(m)} — you have ${r(u)}.`):{ok:!0,info:n,n:d,costs:f,total:m}}function M(e,o){j(e,{min:o.min,max:o.max},o.groundY,o.level??0)}function V(e){const o=m(e)
if(!o)return q("That plot's dimension is not available.")
let t
try{t=z(o,{min:{...e.min},max:{...e.max}},e.groundY,e.level??0)}catch(e){t={ok:!1,error:`The new ground could not be finished (${e}).`,partial:!0}}if(!t?.ok)return t?.partial&&M(o,e),q(t?.error??"The plot could not be upgraded.")
const r=f({x0:t.box.min.x-e.cell.x,z0:t.box.min.z-e.cell.z,w:t.box.max.x-t.box.min.x+1,d:t.box.max.z-t.box.min.z+1})
return!r||r.w<e.max.x-e.min.x+1?(M(o,e),q("The new build area did not fit the plot's cell.")):{ok:!0,area:r}}function W(e,o,t,r,n){O(e,r,n+1),e.dirty=!0,Y()
const a=v(o,b(o,t))
a.area={...r},a.level=n+1,$()}export function requestUpgrade(e,o={}){const t=checkUpgrades(e,1,o)
if(!t.ok)return t
const{key:n,slot:a,level:s}=t.info,u=t.total
if(!h(a))return A()
const c=V(a)
return c.ok?l("plot upgrade",()=>i(e,u))?(W(a,n,e.name,c.area,s),{ok:!0,level:s+1,width:c.area.w,depth:c.area.d,cost:u}):q(`The next upgrade costs ${r(u)}.`):q(c.error)}export function requestUpgrades(e,o,t,n={}){const a=checkUpgrades(e,o,n)
if(!a.ok)return a
const{info:s,n:u,costs:c,total:d}=a,{key:f,slot:p,level:x,steps:b}=s
if(!h(p))return A()
if(!m(p))return q("That plot's dimension is not available.")
if(!l("plot upgrade",()=>i(e,d)))return q(`${N(u)} cost ${r(d)}.`)
const w=e.name
C().open[f]={p:e.id,n:w,costs:c},R.flush()
const y=g("plots.job.upgrade",p,f,function*(e,o,t,r,n,a){let s,i=0,l=0
try{for(;i<n;){i>0&&(yield)
const e=r.level??0
if(r.ownerId!==t||e!==a+i){s="Your plot moved or changed while it was being upgraded."
break}const n=V(r)
if(!n.ok){s=n.error
break}W(r,t,o,n.area,e),i++,C().open[t]?.costs.shift(),R.flush()}}catch(e){s=`${e}`}finally{l=_(t,e)}const u=r.max.x-r.min.x+1,c=r.max.z-r.min.z+1
return{ok:i===n,built:i,asked:n,refunded:l,level:r.level??0,w:u,d:c,error:s}}(e,w,f,p,u,x),t)
return y.ok?{ok:!0,count:u,total:d,from:{w:s.width,d:s.depth},to:{w:b[u-1].w,d:b[u-1].d}}:(_(f,e),q(y.error))}function _(o,r,n){const a=C(),i=a.open[o]
if(!i)return 0
delete a.open[o]
const c=D(i.costs??[])
return function(o,r,n,a,i){if(!(n>0))return R.flush()
const c=a?.isValid&&a.id===o?a:e.getAllPlayers().find(e=>e.id===o)
if(!c){const e=C().owed[o]??={n:r,amt:0,why:i}
return e.why!==i&&delete e.why,e.amt=s(e.amt+n),R.flush()}R.flush(),l("plot upgrade refund",()=>t(c,n,!1)),i===I&&u(c,B(n,i))}(i.p,i.n,c,r,n),c}export function payOwedRefunds(e){const o=C(),r=o.owed[e.id]
r&&(delete o.owed[e.id],R.flush(),r.amt>0&&(l("plot upgrade refund",()=>t(e,r.amt,!1)),u(e,B(r.amt,r.why))))}export function initUpgrades(){for(const e of Object.keys(C().open))_(e,void 0,I)}export function forgetUpgradeRefunds(e){const o=C()
let t=e in o.owed
delete o.owed[e]
for(const r of Object.values(o.open))r?.p===e&&r.costs?.length&&(r.costs=[],t=!0)
return t&&R.flush(),t}a(({player:e,reason:o})=>{"reset"===o&&e&&forgetUpgradeRefunds(e.id)})
export function openBatchOf(e){return C().open[e]}export function owedRefundOf(e){return C().owed[e]?.amt??0}