import{system as e,world as t}from"@minecraft/server"
import{Store as n}from"../core/db.js"
import{every as o}from"../core/events.js"
import{err as r,info as i,menu as s,modal as a,ok as d}from"../core/ui.js"
import{isAdmin as c}from"../core/perm.js"
import{teleportBlocked as l,teleportBlockedMessage as u}from"../world/combat.js"
import{isVanished as p}from"../staff/config.js"
import{acExempt as m}from"../anticheat/movement_exempt.js"
const f=new n("social_tpa_settings",()=>({enabled:!0,cooldownSeconds:10}))
export function tpaSettings(){return f.data}export function saveTpaSettings(){f.save()}const g=new Map,y=new Map,b=new Map
function k(t){const n=g.get(t)
var o
n&&(o=n,e.currentTick>o.deadline)&&g.delete(t)}async function w(e){try{const t=await(import("../pvp/duels.js"))
return!!t.inDuel?.(e)}catch{return!1}}async function h(e,t){const n=l(e)
if(n>0)return u(n)
const o=l(t)
return o>0?`${t.name} is in combat — they can teleport in §f${o}s§c.`:await w(e)||await w(t)?"You cannot use teleport requests during a duel.":void 0}export async function sendRequest(n,o,r){if(!tpaSettings().enabled)return{ok:!1,error:"Teleport requests are disabled."}
const s=function(e){const n=String(e??"").toLowerCase()
return t.getAllPlayers().find(e=>e.name.toLowerCase()===n&&!p(e))}(o)
if(!s)return{ok:!1,error:"That player is not online."}
if(s.id===n.id)return{ok:!1,error:"You cannot send a request to yourself."}
const a=y.get(n.id)
if(void 0!==a&&e.currentTick<a)return{ok:!1,error:`Wait ${Math.ceil((a-e.currentTick)/20)}s before sending another request.`}
if(k(s.id),g.has(s.id))return{ok:!1,error:`${s.name} already has a pending request.`}
const d=await h(n,s)
return d?{ok:!1,error:d}:(g.set(s.id,{fromId:n.id,fromName:n.name,mode:r,deadline:e.currentTick+1200}),y.set(n.id,e.currentTick+20*tpaSettings().cooldownSeconds),i(s,`${n.name} wants to ${"here"===r?"bring you to them":"teleport to you"}. Use /tpaccept or /tpdeny.`),{ok:!0,target:s})}export async function acceptRequest(n){k(n.id)
const o=g.get(n.id)
if(!o)return{ok:!1,error:"You have no pending teleport request."}
g.delete(n.id)
const r=t.getAllPlayers().find(e=>e.id===o.fromId)
if(!r)return{ok:!1,error:`${o.fromName} is no longer online.`}
const s=await h(n,r)
return s?{ok:!1,error:s}:(a="here"===o.mode?n:r,d="here"===o.mode?r:n,b.set(a.id,{start:{...a.location},dim:a.dimension.id,deadline:e.currentTick+60,toId:d.id,toName:d.name}),i(a,`Teleporting to ${d.name} in 3s. Don't move.`),{ok:!0,from:r})
var a,d}export function denyRequest(e){k(e.id)
const n=g.get(e.id)
if(g.delete(e.id),!n)return{ok:!1,error:"You have no pending teleport request."}
const o=t.getAllPlayers().find(e=>e.id===n.fromId)
return o&&i(o,`${e.name} denied your teleport request.`),{ok:!0}}export function getPendingFor(e){return k(e.id),g.get(e.id)}export function forgetTpa(e){g.delete(e)
for(const[t,n]of g)n.fromId===e&&g.delete(t)
y.delete(e),b.delete(e)}function q(e,t){return Math.abs(e.x-t.x)>.3||Math.abs(e.y-t.y)>.3||Math.abs(e.z-t.z)>.3}o(5,"social.tpa.warmup",()=>{for(const n of t.getAllPlayers()){const o=b.get(n.id)
if(!o)continue
if(n.dimension.id!==o.dim||q(n.location,o.start)){b.delete(n.id),r(n,"Teleport cancelled - you moved.")
continue}const i=l(n)
if(i>0)b.delete(n.id),r(n,u(i))
else if(e.currentTick>=o.deadline){b.delete(n.id)
const e=t.getAllPlayers().find(e=>e.id===o.toId)
if(!e){r(n,`${o.toName} is no longer online.`)
continue}m(n,"move",40),n.teleport(e.location,{dimension:e.dimension}),d(n,`Teleported to ${e.name}.`)}}}),t.beforeEvents.playerLeave.subscribe(e=>{b.delete(e.player.id),g.delete(e.player.id),y.delete(e.player.id)})
export function openTpaMenu(e,n){const o=getPendingFor(e)
return o?function(e,t,n){return s(e,{title:"Teleport Request",body:`§f${t.fromName}§7 wants to ${"here"===t.mode?"bring you to them":"teleport to you"}.`,buttons:[{text:"§aAccept",run:async()=>{const t=await acceptRequest(e)
return t.ok||r(e,t.error),n()}},{text:"§cDeny",run:()=>(denyRequest(e),n())}],back:n})}(e,o,n):function(e,n){const o=t.getAllPlayers().filter(t=>t.id!==e.id&&!p(t))
return s(e,{title:"Teleport Requests",body:o.length?"§7Pick a player.":"§7No other players online.",buttons:o.map(t=>({text:t.name,run:()=>function(e,t,n){return s(e,{title:t.name,buttons:[{text:"Teleport to them",run:async()=>{const o=await sendRequest(e,t.name,"to")
return o.ok?d(e,`Request sent to ${o.target.name}.`):r(e,o.error),n()}},{text:"Bring them here",run:async()=>{const o=await sendRequest(e,t.name,"here")
return o.ok?d(e,`Request sent to ${o.target.name}.`):r(e,o.error),n()}}],back:n})}(e,t,n)})),back:n})}(e,n)}export const tpaPlayerMenu={text:"Teleport Requests",icon:"textures/items/ender_pearl",group:"travel",open:openTpaMenu}
export const tpaAdminMenu={text:"Teleport Requests",icon:"textures/items/ender_pearl",open:async function(e,t){if(!c(e))return r(e,"Admins only.")
const n=tpaSettings(),o=await a(e,{title:"Teleport Requests",fields:[{key:"enabled",type:"toggle",label:"Teleport requests enabled",value:n.enabled},{key:"cooldownSeconds",type:"slider",label:"Cooldown between requests (seconds)",min:0,max:120,value:n.cooldownSeconds}]})
return o?(n.enabled=o.enabled,n.cooldownSeconds=o.cooldownSeconds,saveTpaSettings(),d(e,"Teleport request settings saved."),t()):t()}}
