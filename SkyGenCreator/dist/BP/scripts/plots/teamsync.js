import{world as e}from"@minecraft/server"
import{every as o}from"../core/events.js"
import{info as t}from"../core/ui.js"
import{getTeamById as r,onTeamChange as n}from"../social/teams.js"
import{busyFor as a,isBusy as i,queueUnload as s,slotLoaded as m}from"./jobs.js"
import{EXTRA_PREFIX as d,displayName as p,holderOnline as l,isExtraKey as u,isPlotOwner as c,isTeamKey as f,plotKeyOf as y,recordTeam as h,teamIdOfKey as w,teamKey as k}from"./keys.js"
import{refreshLabel as v}from"./labels.js"
import{allManifests as I,deleteSave as N,flushSaves as x,hasSave as b,manifestOf as j,moveManifest as g,swapManifests as P}from"./saves.js"
import{listPlots as O,slotOf as Y,syncRegionOwners as A,touch as T}from"./plots.js"
function $(o,r){const n=function(o){return e.getAllPlayers().find(e=>e.id===o)}(o)
n&&t(n,r)}function B(e){const o=Y(e)
return a(e)||!!o&&(i(o.id)||!!o.reserved)}export function putAway(e){const o=Y(e)
if(!o)return!1
const t=()=>{o.pending=!0,T()}
return i(o.id)||!m(o)?(t(),!0):(s(o,e=>{e.ok||t()}).ok||t(),!0)}export function rekey(e,o,t={}){const{name:r,heir:n,heirName:a}=t
if(B(e)||B(o))return{ok:!1,error:"A plot is busy — try again in a moment."}
if(b(o)||Y(o))return{ok:!1,error:"There is already a plot there."}
const i=Y(e),s=j(e)?g(e,o):void 0
return s&&(r&&(s.name=r),n?(s.heir=n,s.heirName=a):(delete s.heir,delete s.heirName),f(o)||delete s.team,x()),i&&(i.ownerId=o,i.ownerName=r??p(o,i.ownerName),delete i.heirId,delete i.heirName,i.pending=!l(o),A(i),T(),v(i)),f(o)&&h(o),{ok:!0}}export function resolveOrphans(){let e=0
for(const o of function(){const e=new Set
for(const o of I())f(o.id)&&e.add(o.id)
for(const o of O())f(o.ownerId)&&e.add(o.ownerId)
return[...e].filter(e=>!r(w(e)))}()){const t=j(o),r=Y(o),n=t?.team?.ownerId??r?.heirId,a=t?.team?.ownerName??r?.heirName,i=t?.team?.name??t?.name??r?.ownerName??"Team"
if(B(o)||n&&B(n))continue
if(!r&&!t?.gen){N(o)
continue}const s=n&&!b(n)&&!Y(n);(s?rekey(o,n,{name:a}):rekey(o,d+w(o),{name:`${i} (old team plot)`,heir:n,heirName:a})).ok&&(e++,n&&$(n,s?`§f${i}§7 was disbanded - its plot is now yours.`:`§f${i}§7 was disbanded. You already have a plot, so the team plot is kept for you as an extra saved plot: Plots > Plot Settings > Old team plots.`))}return e}function S(e){const o=k(e.team.id)
if("disband"===e.type){const t=e.team.members.find(o=>o.id===e.team.ownerId),r=j(o)
r&&(r.team={id:e.team.id,name:e.team.name,ownerId:e.team.ownerId,ownerName:t?.name},x())
const n=Y(o)
return n&&(n.heirId=e.team.ownerId,n.heirName=t?.name,T()),void resolveOrphans()}h(o)
const t=Y(o)
t&&(t.ownerName=e.team.name,A(t),T(),v(t)),("create"===e.type||"join"===e.type)&&e.playerId&&Y(e.playerId)&&(putAway(e.playerId),$(e.playerId,`Your own plot is saved and put away while you are in §f${e.team.name}§7. It comes back as yours if you leave the team.`)),"leave"!==e.type&&"kick"!==e.type||!e.playerId||b(e.playerId)&&$(e.playerId,"Your own plot is yours again - Plots > TP to Plot places it.")}export function adoptBlocked(e){const o=y(e.id)
return f(o)?c(e.id,o)?b(o)||Y(o)?"Your team already has a plot.":b(e.id)||Y(e.id)?void 0:"You have no plot of your own to use.":"Only the team owner can do that.":"You are not in a team."}export function adoptOwnPlot(e){const o=adoptBlocked(e)
if(o)return{ok:!1,error:o}
const t=y(e.id)
return rekey(e.id,t,{name:p(t)})}export function extraPlotsOf(e){return I().filter(o=>u(o.id)&&o.heir===e)}export function swapExtra(e,o){const t=j(o)
if(!t||t.heir!==e.id)return{ok:!1,error:"That plot is not kept for you."}
if(Y(o)||Y(e.id))return{ok:!1,error:"Both plots must be packed away first (Leave Plot)."}
if(B(o)||B(e.id))return{ok:!1,error:"A plot is busy — try again in a moment."}
const r=t.name
P(e.id,o)
const n=j(e.id)
n.name=e.name,delete n.heir,delete n.heirName,delete n.team
const a=j(o)
return a?.gen?(a.heir=e.id,a.heirName=e.name,a.name=`${e.name}'s previous plot`):a&&(a.paid&&(n.paid=!0),N(o)),x(),{ok:!0,name:r}}export function initTeamSync(){n(S),resolveOrphans(),o(100,"plots.teamsync",resolveOrphans)}