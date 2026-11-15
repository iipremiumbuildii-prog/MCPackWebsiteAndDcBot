import{system as o,world as e}from"@minecraft/server"
import{acExempt as t}from"../anticheat/movement_exempt.js"
import{safe as n,warnThrottled as r}from"../core/events.js"
import{addMoney as i,fmtMoney as s,getMoney as a,takeMoney as l}from"../core/money.js"
import{clamp as d,duration as c}from"../core/util.js"
import{gensInBox as u}from"../gens/storage.js"
import{requestTeleport as m}from"../world/warps.js"
import{busyFor as p,isBusy as f,queueLoad as h,queueMove as y,queueSave as x,queueUnload as g,slotLoaded as $}from"./jobs.js"
import{displayName as v,isMember as z,isPlotOwner as w,isTeamKey as b,membersOf as k,ownerNameOf as P,plotKeyOf as T,recordTeam as j,rulesOf as Y,teamOfKey as M}from"./keys.js"
import{lockStatus as A}from"./lock.js"
import{ensureManifest as B,flushSaves as L,hasSave as O,isAreaSave as D,isCellSave as S,manifestOf as E}from"./saves.js"
import{cellBox as I,isCellSlot as q,topOf as N,workBox as V}from"./cells.js"
import{saveMismatch as C}from"./restore.js"
import{cfg as G,freePlots as F,plotAt as H,plotName as R,sizeOfSlot as U,slotOf as _,syncRegionOwners as J,touch as K}from"./plots.js"
function Q(o){return{ok:!1,error:o}}export function plotsEnabled(){return!1!==G().enabled}export function availablePlots(){return F().filter(o=>!o.reserved&&!f(o.id))}export function firstFreePlot(o){return void 0===o?availablePlots()[0]:claimablePlots(o)[0]}export function claimablePlots(o){const e=E(o)
return availablePlots().filter(o=>!C(e,o))}export function nearestFreePlot(o,e=T(o.id)){const t=o.location
let n,r=1/0
for(const i of claimablePlots(e)){const e=(i.min.x+i.max.x)/2,s=(i.min.z+i.max.z)/2,a=(i.dim===o.dimension.id?0:1e12)+(e-t.x)**2+(s-t.z)**2
a<r&&(r=a,n=i)}return n}export function loadError(o){return"unloaded"===o.reason?"That space is not loaded right now — get closer to it and try again.":"size"===o.reason?"Your saved plot does not fit that space. Ask an admin for a matching one.":"height"===o.reason?"Your build is too tall for that space: its ground is higher, so the top of your build would be above the build limit. Pick a space with lower ground.":"cell"===o.reason?"Your plot needs a space with its own 64x64 cell, and that one is too close to another. Pick another space.":"dimension"===o.reason?"That space is in a dimension that does not exist any more.":`The plot could not be changed: ${o.error??"unknown error"}.`}export function ownerOnly(o,e=T(o.id)){if(!w(o.id,e))return`Only the team owner (§f${P(e)}§c) can do that.`}export function requestLoad(o,e,t){if(!plotsEnabled())return Q("Plots are turned off on this server.")
if(!e)return Q("That plot space no longer exists.")
const n=T(o.id),r=v(n,o.name),d=_(n)
if(d?.id===e.id)return Q("Your plot is already here.")
if(p(n))return Q("Your plot is busy being moved — try again in a moment.")
if(e.ownerId)return Q(`${R(e)} is taken by §f${e.ownerName}§c.`)
if(e.noClaim)return Q(`${R(e)} is not open to claims.`)
if(e.reserved||f(e.id))return Q(`${R(e)} is busy — try again in a moment.`)
if(d&&f(d.id))return Q("Your plot is busy — try again in a moment.")
const c=E(n),u=C(c,e)
if("cell"===u||"height"===u)return Q(loadError({reason:u}))
if(u)return Q(`Your saved plot is ${c.size.x}x${c.size.y}x${c.size.z} but that space is ${U(e).x}x${U(e).y}x${U(e).z}. Ask an admin for a matching space.`)
const m=c?.paid?0:Math.max(0,e.price??0)
if(m>0&&!l(o,m))return Q(`A plot costs ${s(m)} — you have ${s(a(o))}.`)
e.reserved=o.id,K()
const x=s=>{if(e.reserved=void 0,K(),s.ok){const o=B(n,r)
o.paid||(o.paid=!0,L())}else m>0&&o.isValid&&i(o,m,!1)
t?.(s)},g=d?y(d,e,n,r,x):h(e,n,r,x)
return g.ok?(B(n,r),b(n)&&j(n),{ok:!0,price:m,moving:!!d,slot:e,key:n}):(e.reserved=void 0,K(),m>0&&i(o,m,!1),g)}export function requestUnload(o,e){const t=_(T(o.id))
return t?f(t.id)?Q(`${R(t)} is busy — try again in a moment.`):$(t)?g(t,e):(t.pending=!0,K(),Q(`${R(t)} is too far away to save right now. It will pack itself away as soon as it loads.`)):Q("Your plot is not placed anywhere right now.")}export function requestSaveNow(o,e){const t=_(T(o.id))
return t?f(t.id)?Q(`${R(t)} is busy — try again in a moment.`):$(t)?x(t,e):{...Q("You are too far from your plot for the game to read its blocks."),far:!0}:Q("Your plot is not placed anywhere right now.")}export function tpToPlot(o){const e=T(o.id),t=_(e)
if(t)return goToPlot(o,t),{ok:!0,slot:t}
const n=claimablePlots(e)[0]
if(!n)return Q("Every plot space is taken right now — try again later.")
const r=requestLoad(o,n,e=>{o.isValid&&(e.ok?goToPlot(o,n):"unloaded"===e.reason?o.sendMessage("§cThat space is not loaded right now — try again."):o.sendMessage(`§c${e.error?`The plot could not be placed: ${e.error}.`:loadError(e)}`))})
return r.ok?{ok:!0,loading:!0,slot:n,price:r.price}:r}function W(o,e){B(o,v(o)).trusted=e.map(o=>({id:o.id,name:o.name})),L()}export function trustedList(o){const e=_(o)
return e?e.trusted??[]:E(o)?.trusted??[]}export function trustPlayer(o,e){const t=T(o.id),n=ownerOnly(o,t)
if(n)return Q(n)
if(e.id===o.id)return Q("It is your plot — you do not need to trust yourself.")
if(z(e.id,t))return Q(`§f${e.name}§c is on your team — they can already build here.`)
const r=[...trustedList(t)]
if(r.some(o=>o.id===e.id))return Q(`§f${e.name}§c is already trusted.`)
r.push({id:e.id,name:e.name})
const i=_(t)
return i&&(i.trusted=r,J(i),K()),W(t,r),{ok:!0,name:e.name}}export function untrustPlayer(o,e){const t=T(o.id),n=ownerOnly(o,t)
if(n)return Q(n)
const r=[...trustedList(t)],i=String(e??"").toLowerCase(),s=r.findIndex(o=>o.name.toLowerCase()===i)
if(s<0)return Q(`"${e}" is not trusted on your plot.`)
const[a]=r.splice(s,1),l=_(t)
return l&&(l.trusted=r,J(l),K()),W(t,r),{ok:!0,name:a.name}}export function setPlotHome(o){const e=T(o.id),t=ownerOnly(o,e)
if(t)return Q(t)
const n=_(e)
if(!n)return Q("Place your plot in a space first (TP to Plot).")
if(n.dim!==o.dimension.id||H(o.dimension,o.location)!==n)return Q("Stand on your plot to set its home.")
const r=o.location,i=homeOrigin(n)
n.home={x:r.x-i.x,y:r.y-i.y,z:r.z-i.z},K()
const s=B(e,v(e))
return s.home={...n.home},q(n)&&(D(s)||S(s)||!s.gen)?s.homeAt="cell":delete s.homeAt,L(),{ok:!0}}export function homeOrigin(o){return q(o)?I(o).min:o.min}export function homeDest(o){if(o.home){const e=homeOrigin(o)
return{dim:o.dim,pos:{x:e.x+o.home.x,y:e.y+o.home.y,z:e.z+o.home.z},rot:{x:0,y:0}}}const t=Math.floor((o.min.x+o.max.x)/2)
if(q(o)){const n={x:t+.5,y:o.groundY+1,z:o.min.z+.5}
try{const r=e.getDimension(o.dim),i=r.getBlock({x:t,y:n.y,z:o.min.z}),s=r.getBlock({x:t,y:n.y+1,z:o.min.z})
if(i&&!i.isAir||s&&!s.isAir){const e=r.getTopmostBlock({x:t,z:o.min.z},o.groundY)
e&&(n.y=d(e.location.y+1,o.groundY+1,o.max.y))}else{const e=r.getBlock({x:t,y:n.y-1,z:o.min.z})
e?.isAir&&e.setType("minecraft:glass")}}catch(o){r("plots.homeDest",o)}return{dim:o.dim,pos:n,rot:{x:0,y:0}}}const n=Math.floor((o.min.z+o.max.z)/2),i=o.min.y
let s=d(i+1,o.min.y+1,o.max.y)
try{const r=e.getDimension(o.dim),i=r.getTopmostBlock({x:t,z:n},o.min.y)
if(i&&i.location.y<=o.max.y)s=d(i.location.y+1,o.min.y,o.max.y)
else if(!i){const o=r.getBlock({x:t,y:s-1,z:n})
o?.isAir&&o.setType("minecraft:glass")}}catch(o){r("plots.homeDest",o)}return{dim:o.dim,pos:{x:t+.5,y:s,z:n+.5},rot:{x:0,y:0}}}export function goToPlot(o,e,t=R(e),n=void 0){const r=homeDest(e)
m(o,r,t,{...n,done:e=>{e&&eo(o,r),n?.done?.(e)}})}const X=5,Z=8
function oo(o){try{return!0===o.isSolid}catch{return!1}}function eo(e,r,i=Z){o.runTimeout(n("plots.unstick",()=>{if(!e.isValid)return
const o=function(o,e){const t=o.location,n=e.pos
if(o.dimension.id!==e.dim||Math.abs(t.x-n.x)>1||Math.abs(t.z-n.z)>1||Math.abs(t.y-n.y)>2)return null
const r=o.dimension,i=Math.floor(t.x),s=Math.floor(t.z),a=Math.floor(t.y)
let l,d,c
try{l=r.getBlock({x:i,y:a,z:s}),d=r.getBlock({x:i,y:a+1,z:s}),c=l&&d?r.getTopmostBlock({x:i,z:s}):void 0}catch{return}return l&&d?oo(l)||oo(d)?!c||c.location.y+2>N(e.dim)?null:{x:t.x,y:c.location.y+1,z:t.z}:null:void 0}(e,r)
if(void 0===o&&i>1)return eo(e,r,i-1)
o&&(t(e,"move",40),e.teleport(o,{dimension:e.dimension,rotation:e.getRotation()}))}),X)}export function describeSlot(o){const e=U(o),t=q(o)?`${e.x}x${e.z}, 64x64 cell`:`${e.x}x${e.y}x${e.z}`,n=o.pending?"§epending unload":o.ownerId?`§f${o.ownerName}§7's plot`:o.reserved?"§eloading…":"§afree"
return`§6${R(o)}§7 (${t})\n§7State: ${n}\n§7Price: §f${s(Math.max(0,o.price??0))}`}export function describeMyPlot(o){const e=T(o.id),t=_(e),n=E(e),r=[],i=M(e)
i&&r.push(`§7Team plot of §a${i.name}§7 (§f${i.members.length}§7 members).`),t?r.push(`§7Placed in §e${R(t)}§7.`):n?.gen?r.push("§7It is §asaved§7 and packed away. TP to Plot places it."):r.push("§7No plot yet. TP to Plot places a brand new one in a free space."),r.push("§7Last saved: §f"+(n?.savedAt?`${c((Date.now()-n.savedAt)/1e3)} ago`:"never"))
const s=t?U(t):n?.area?{x:n.area.w,z:n.area.d}:n?.size
if(s&&r.push(`§7Build area: §f${s.x}x${s.z}${t?.level||n?.level?` §7(${t?.level??n?.level} upgrade(s))`:""}`),t){const o=V(t)
r.push(`§7Gens on it: §f${u(t.dim,o.min,o.max).length}`)}const a=t||n?.gensLive?0:n?.gens?.length??0
a&&r.push(`§7Gens travelling with it: §f${a}`)
const l=trustedList(e)
r.push(`§7Trusted: §f${l.length?l.map(o=>o.name).join(", "):"nobody"}`)
const d=Y(e)
return r.push(`§7Visitors: ${A(e)}§7 · PvP: ${d.noPvp?"§aoff":"§con"}`),i&&r.push("§7Share gens with the team: "+(d.shareGens?"§aon":"§coff")),i&&O(o.id)&&r.push("§8Your own plot is saved and put away while you are in a team."),r.join("\n")}export function sharedText(o){if(!b(o))return"yours."
const e=k(o).length
return`shared by all ${e} member${1===e?"":"s"}.`}