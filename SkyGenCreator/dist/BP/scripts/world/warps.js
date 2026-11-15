import{system as e,world as t}from"@minecraft/server"
import{getPlayerData as n,setPlayerData as r,Store as o}from"../core/db.js"
import{every as a,safe as s,warnThrottled as p}from"../core/events.js"
import{isAdmin as i}from"../core/perm.js"
import{err as c,info as l,menu as u,modal as m,ok as d}from"../core/ui.js"
import{combatSecondsLeft as w,teleportBlocked as f,teleportBlockedMessage as g}from"./combat.js"
import{acExempt as x}from"../anticheat/movement_exempt.js"
import{inDuel as y}from"../pvp/duels.js"
const S=new o("warps",()=>({spawn:void 0,warps:{},warmupSeconds:3,respawnAtSpawn:!0})),b=()=>S.data
export function getSpawn(){return b().spawn}export function setSpawn(e,t,n){b().spawn={dim:e,pos:{...t},rot:{...n}},S.save()}export function listWarps(){return Object.values(b().warps).map(e=>e.name)}export function getWarp(e){return b().warps[String(e).toLowerCase()]}export function setWarp(e,t,n,r){b().warps[e.toLowerCase()]={name:e,dim:t,pos:{...n},rot:{...r}},S.save()}export function deleteWarp(e){const t=String(e).toLowerCase()
return!!b().warps[t]&&(delete b().warps[t],S.save(),!0)}const h=new Map
function W(e,t){return t?.anyCombat?w(e):f(e)}function v(e){try{return!e?.still||!!e.still()}catch(e){return p("warps.still",e),!1}}function T(e,t){try{e?.done?.(t)}catch(e){p("warps.done",e)}}function M(e,n){x(e,"move",40),e.teleport(n.pos,{dimension:t.getDimension(n.dim),rotation:n.rot})}export function teleportToSpawn(e){const n=getSpawn()
if(n)return M(e,n)
const r=t.getDimension("minecraft:overworld"),o={...t.getDefaultSpawnLocation()},a=r.heightRange
o.y=Math.min(Math.max(o.y,a.min+1),a.max-1),x(e,"move",40),e.teleport(o,{dimension:r})}function k(n,r,o){const a={dim:n.dimension.id,pos:{...n.location},rot:{...n.getRotation()}}
M(n,r),d(n,`Teleported to ${o}.`),function(n,r,o){e.runTimeout(s("warps.rescue",()=>{n.isValid&&(function(e,t){const n=e.heightRange,r=Math.floor(t.x),o=Math.floor(t.z)
for(let a=Math.min(Math.floor(t.y),n.max-1);a>=n.min;a--){let t
try{t=e.getBlock({x:r,y:a,z:o})}catch{return!0}if(!t)return!0
if(!t.isAir)return!0}return!1}(n.dimension,n.location)||(x(n,"move",40),n.teleport(r.pos,{dimension:t.getDimension(r.dim),rotation:r.rot}),c(n,`There is nothing left to stand on at ${o} — you were brought back.`)))}),10)}(n,a,o)}export function requestTeleport(t,n,r,o){const a=e=>{c(t,e),T(o,!1)}
if(!n)return a("That destination is not set.")
if(y(t))return a("You cannot teleport during a duel.")
const s=W(t,o)
if(s>0)return a(g(s))
const p=b().warmupSeconds
if(i(t)||p<=0)return k(t,n,r),T(o,!0)
T(h.get(t.id)?.opts,!1),h.set(t.id,{start:{...t.location},dim:t.dimension.id,deadline:e.currentTick+20*p,dest:n,label:r,opts:o}),l(t,`Teleporting to ${r} in ${p}s. Don't move.`)}function A(e,t){return Math.abs(e.x-t.x)>.3||Math.abs(e.y-t.y)>.3||Math.abs(e.z-t.z)>.3}a(5,"warps.warmup",()=>{for(const n of t.getAllPlayers()){const t=h.get(n.id)
if(!t)continue
if(n.dimension.id!==t.dim||A(n.location,t.start)){h.delete(n.id),c(n,"Teleport cancelled - you moved."),T(t.opts,!1)
continue}const r=W(n,t.opts)
r>0?(h.delete(n.id),c(n,g(r)),T(t.opts,!1)):v(t.opts)?e.currentTick>=t.deadline&&(h.delete(n.id),k(n,t.dest,t.label),T(t.opts,!0)):(h.delete(n.id),T(t.opts,!1))}}),t.beforeEvents.playerLeave.subscribe(e=>h.delete(e.player.id)),t.afterEvents.playerSpawn.subscribe(s("warps.spawn",e=>{const{player:t,initialSpawn:o}=e
if(y(t))return
const a=getSpawn()
o?n(t,"seenSpawn",!1)||(r(t,"seenSpawn",!0),a&&M(t,a)):b().respawnAtSpawn&&a&&M(t,a)}))
export function openWarpsPlayerMenu(e,t){const n=listWarps().map(getWarp)
return u(e,{title:"Warps",body:n.length?"§7Tap a warp to teleport.":"§7No warps have been set.",buttons:n.map(t=>({text:t.name,run:()=>requestTeleport(e,t,t.name)})),back:t})}export const warpsPlayerMenu={text:"Warps",icon:"textures/items/ender_pearl",open:openWarpsPlayerMenu}
export function openWarpsAdmin(e,t){const n=b()
return u(e,{title:"Warps & Spawn",body:`§7Spawn: §f${n.spawn?"set":"not set"}\n§7Warps: §f${Object.keys(n.warps).length}`,buttons:[{text:"Set Spawn Here",run:()=>(setSpawn(e.dimension.id,e.location,e.getRotation()),d(e,"Spawn set."),openWarpsAdmin(e,t))},{text:"Warps",run:()=>j(e,t)},{text:"Settings",run:()=>async function(e,t){const n=b(),r=await m(e,{title:"Warp Settings",fields:[{key:"warmupSeconds",type:"slider",label:"Teleport warm-up (seconds)",min:0,max:30,value:n.warmupSeconds},{key:"respawnAtSpawn",type:"toggle",label:"Respawn at spawn after death",value:n.respawnAtSpawn}]})
return r?(n.warmupSeconds=r.warmupSeconds,n.respawnAtSpawn=r.respawnAtSpawn,S.save(),d(e,"Warp settings saved."),t()):t()}(e,t)}],back:t})}function j(e,t){const n=listWarps()
return u(e,{title:"Warps",body:n.length?"":"§7No warps yet.",buttons:[{text:"§aCreate warp here",run:()=>async function(e,t){const n=await m(e,{title:"New Warp",fields:[{key:"name",type:"text",label:"Name"}]})
return n?.name?(setWarp(n.name,e.dimension.id,e.location,e.getRotation()),d(e,`Warp "${n.name}" created.`),j(e,t)):j(e,t)}(e,t)},...n.map(n=>({text:n,run:()=>u(e,{title:n,buttons:[{text:"Teleport",run:()=>requestTeleport(e,getWarp(n),n)},{text:"§cDelete",run:()=>(deleteWarp(n),d(e,"Warp deleted."),j(e,t))}],back:()=>j(e,t)})}))],back:t})}export const warpsAdminMenu={text:"Warps & Spawn",icon:"textures/items/ender_pearl",open:openWarpsAdmin}
