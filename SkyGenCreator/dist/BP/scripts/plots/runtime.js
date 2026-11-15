import{system as o,world as e}from"@minecraft/server"
import{Store as t}from"../core/db.js"
import{every as r,safe as n,warnThrottled as i}from"../core/events.js"
import{fmtMoney as s}from"../core/money.js"
import{isAdmin as a}from"../core/perm.js"
import{info as d}from"../core/ui.js"
import{inDuel as p}from"../pvp/duels.js"
import{inCombat as f}from"../world/combat.js"
import{firstFreePlot as m,goToPlot as l,plotsEnabled as c,requestLoad as u}from"./claim.js"
import{deliverEggs as w}from"./eggs.js"
import{isForcing as y,requestForcedUnload as v}from"./forceload.js"
import{isBusy as g,queueSave as h,queueUnload as j,slotLoaded as I,spawnDest as $}from"./jobs.js"
import{displayName as k,holderOnline as b,isTeamKey as x,membersOf as A,plotKeyOf as M,roleOn as P}from"./keys.js"
import{refreshLabel as S}from"./labels.js"
import{closedLeftMs as N,fmtLeft as Y}from"./lock.js"
import{initPlotGuards as E}from"./protect.js"
import{hasSave as U}from"./saves.js"
import{payOwedRefunds as C}from"./upgrade_plot.js"
import{cfg as D,inBox as L,listPlots as V,plotAt as z,plotName as T,renameRegionOwner as _,slotOf as B,syncAllPvp as F,touch as J}from"./plots.js"
import{acExempt as O}from"../anticheat/movement_exempt.js"
const R=new Map,q=new Map,G=new t("plotaway",()=>({}))
function H(o,e){if(!o.ownerId){const e=Math.max(0,o.price??0),t=e>0?`§f${s(e)}`:"§afree"
return`§e${T(o)} §8— §afree§8, ${t} §8— §f/plot§8 to place yours`}const t=P(o,e.id)
if("member"===t)return`§e${T(o)} §8— §a${x(o.ownerId)?"your team's plot":"your plot"}`
const r=k(o.ownerId,o.ownerName)
if("trusted"===t)return`§e${T(o)} §8— §f${r}§7's plot §8(trusted)`
const n=N(o.ownerId)
return n?`§7Visiting §f${r}§7's plot §8— §cClosed for ${Y(n)}§7 - look, don't touch`:`§7Visiting §f${r}§7's plot - look, don't touch`}export function refreshNames(o){let e=!1
for(const t of V()){t.ownerId===o.id&&t.ownerName!==o.name&&(t.ownerName=o.name,_(t,o.id,o.name),e=!0)
for(const r of t.trusted??[])r.id===o.id&&r.name!==o.name&&(r.name=o.name,_(t,o.id,o.name),e=!0)}e&&J()}export function forgetAway(o){return R.delete(o),o in G.data&&(delete G.data[o],G.save(),!0)}function K(o,t){return r=>{r.ok?(function(o){const t=new Set(e.getAllPlayers().map(o=>o.id))
let r=!1
for(const e of A(o))t.has(e.id)||(G.data[e.id]=x(o)?"team":"own",r=!0)
r&&G.save()}(t),S(o)):o.ownerId&&(o.pending=!0,J(),i("plots.packAway",r.error??r.reason))}}export function packAway(o){const e=o.ownerId
o.pending=!0,J(),g(o.id)||y(o.id)||(I(o)?j(o,K(o,e)):v(o,K(o,e)))}function Q(t,r){if(f(t)||p(t))return
const n=$()
if(n.dim===r.dim&&L(r,{x:Math.floor(n.pos.x),y:Math.floor(n.pos.y),z:Math.floor(n.pos.z)}))return
try{O(t,"move",40),t.teleport(n.pos,{dimension:e.getDimension(n.dim),rotation:n.rot})}catch(o){return void i("plots.turnAway",o)}const s=o.currentTick
s-(q.get(t.id)??-1e3)<40||(q.set(t.id,s),d(t,"Plot visiting is turned off on this server, so you were sent to spawn."))}function W(){if(c())for(const o of e.getAllPlayers()){const e=z(o.dimension,o.location),t=e?.id??0
if(e?.ownerId&&!e.dirty&&(e.dirty=!0,J()),e?.ownerId&&!1===D().visitsEnabled&&"visitor"===P(e,o.id)&&!a(o)){Q(o,e)
continue}const r=R.get(o.id)
if(r!==t&&(R.set(o.id,t),e&&o.onScreenDisplay.setActionBar(H(e,o)),r)){const e=V().find(o=>o.id===r)
e&&e.ownerId===M(o.id)&&e.dirty&&!e.pending&&!g(e.id)&&h(e)}}}function X(){const o=Math.max(15,Math.floor(D().autosaveSeconds??120)),e=Date.now()
for(const t of V())t.ownerId&&!t.pending&&t.dirty&&!g(t.id)&&(e-(t.lastSave??0)<1e3*o||I(t)&&h(t))}function Z(){for(const o of V())!o.ownerId||o.reserved||g(o.id)||y(o.id)||(b(o.ownerId)?o.pending&&(o.pending=!1,J()):(o.pending||(o.pending=!0,J()),I(o)?j(o,K(o,o.ownerId)):v(o,K(o,o.ownerId))))}export function initPlotRuntime(){E(),r(10,"plots.notice",W),r(100,"plots.autosave",X),r(100,"plots.pending",Z),F(),r(20,"plots.pvp",F)
for(const o of V())o.reserved=void 0,o.savedForUnload=!1,o.ownerId&&!b(o.ownerId)&&(o.pending=!0)
J(),e.afterEvents.playerSpawn.subscribe(n("plots.spawn",o=>{if(!o.initialSpawn)return refreshNames(o.player)
!function(o){refreshNames(o),w(o.id),C(o)
const e=G.data[o.id]
e&&(delete G.data[o.id],G.save(),d(o,("team"===e?"Your team's plot":"Your plot")+" was saved and put away while you were gone. Use §f/plot§7 (Claim a Plot, or TP to Plot) to place it again."))
const t=M(o.id),r=B(t)
if(r)return void(r.pending&&(r.pending=!1,J()))
if(!U(t))return void(x(t)&&U(o.id)&&d(o,"Your own plot is saved and put away while you are in a team."))
const n=x(t)?"Your team's plot":"Your plot"
if(D().autoLoadOnJoin){const e=m(t)
return e&&u(o,e,t=>{t.ok&&o.isValid&&l(o,e)}).ok?d(o,`Placing ${n.toLowerCase()} in §e${T(e)}§7…`):d(o,"Every plot space is taken. Use §f/plot list§7 to see who holds what.")}e||d(o,`${n} is saved. Use §f/plot§7 to place it in a free space.`)}(o.player)})),e.afterEvents.playerLeave.subscribe(e=>{R.delete(e.playerId),q.delete(e.playerId),o.run(()=>function(o){for(const e of new Set([M(o),o])){const t=B(e)
t&&!b(e,o)&&packAway(t)}}(e.playerId))})}