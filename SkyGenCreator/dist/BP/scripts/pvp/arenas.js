import{world as e}from"@minecraft/server"
import{Store as n}from"../core/db.js"
import{err as t,menu as r,modal as a,ok as o}from"../core/ui.js"
import{prettyId as i,vecStr as s}from"../core/util.js"
import{getKit as d,listKits as u}from"../world/kits.js"
const c=new n("duelarenas",()=>({})),m=new Map,A=e=>String(e??"").trim().toLowerCase()
export function listArenas(){return Object.values(c.data)}export function getArena(e){return c.data[A(e)]}export function isArenaReady(e){return!!(e&&e.a&&e.b)}export function isArenaBusy(e){return m.has(A(e))}export function claimArena(e,n){m.set(A(e),n)}export function releaseArena(e){m.delete(A(e))}export function firstFreeArena(){return listArenas().find(e=>isArenaReady(e)&&!isArenaBusy(e.name))}export function createArena(e,n){const t=A(e)
return t?c.data[t]?{ok:!1,error:`An arena named "${e}" already exists.`}:(c.data[t]={name:String(e).trim(),dim:n,a:void 0,b:void 0,kit:void 0},c.save(),{ok:!0,arena:c.data[t]}):{ok:!1,error:"An arena needs a name."}}export function deleteArena(e){const n=A(e)
return!!c.data[n]&&(delete c.data[n],m.delete(n),c.save(),!0)}export function setArenaPoint(e,n,t){const r=getArena(e)
return r?("a"===n?r.b:r.a)&&r.dim!==t.dimension.id?{ok:!1,error:`That arena's other point is in ${i(r.dim)}. Both points must share a dimension.`}:(r.dim=t.dimension.id,r[n]={x:t.location.x,y:t.location.y,z:t.location.z},c.save(),{ok:!0,arena:r}):{ok:!1,error:`No arena named "${e}".`}}export function setArenaKit(e,n){const t=getArena(e)
return t?n&&!d(n)?{ok:!1,error:`No kit named "${n}".`}:(t.kit=n||void 0,c.save(),{ok:!0,arena:t}):{ok:!1,error:`No arena named "${e}".`}}function p(e){return isArenaReady(e)?isArenaBusy(e.name)?"§cin use":"§aready":"§enot finished"}export function describeArena(e){return`${p(e)}§7 · ${i(e.dim)} · kit: §f${e.kit??"own gear"}`}export function openArenasAdmin(e,n){const i=listArenas()
return r(e,{title:"Duel Arenas",body:i.length?"§7Each arena needs two spawn points. Stand where a fighter should appear and tap Set.":"§7No arenas yet. Build one, then create it here (or with §f/duelarena create <name>§7).",buttons:[{text:"§aNew arena here",icon:"textures/ui/color_plus",run:()=>async function(e,n){const r=await a(e,{title:"New Arena",fields:[{key:"name",type:"text",label:"Arena name"}]})
if(!r?.name)return openArenasAdmin(e,n)
const i=createArena(r.name,e.dimension.id)
return i.ok?o(e,`Arena "${r.name}" created. Now set both spawn points.`):t(e,i.error),openArenasAdmin(e,n)}(e,n)},...i.map(t=>({text:`${t.name}\n§r${p(t)}§7${t.kit?`, kit §f${t.kit}`:""}`,run:()=>f(e,t.name,n)}))],back:n})}function f(n,a,i){const d=getArena(a)
if(!d)return t(n,"That arena no longer exists."),openArenasAdmin(n,i)
const c=e=>e?s({x:Math.round(e.x),y:Math.round(e.y),z:Math.round(e.z)}):"§cnot set",m=(e,r)=>({text:`Set ${r} here\n§r§8${c(d[e])}`,run:()=>{const s=setArenaPoint(a,e,n)
return s.ok?o(n,`${r} set.`):t(n,s.error),f(n,a,i)}})
return r(n,{title:d.name,body:`§7Status: §f${describeArena(d)}\n§7Spawn 1: §f${c(d.a)}\n§7Spawn 2: §f${c(d.b)}`,buttons:[m("a","spawn 1"),m("b","spawn 2"),{text:`Kit: §f${d.kit??"own gear"}`,run:()=>function(e,n,a){const i=u()
return r(e,{title:"Arena Kit",body:"§7With a kit both fighters are given identical gear and get their own items back after the duel.\n§7With §fown gear§7 nothing in their inventory is touched.",buttons:[{text:"§fOwn gear (no kit)",run:()=>(setArenaKit(n,void 0),o(e,"Fighters will use their own gear."),f(e,n,a))},...i.map(r=>({text:r.name,run:()=>{const i=setArenaKit(n,r.name)
return i.ok?o(e,`Arena kit set to "${r.name}".`):t(e,i.error),f(e,n,a)}}))],back:()=>f(e,n,a)})}(n,a,i)},{text:"Teleport to spawn 1",run:()=>{if(!d.a)return t(n,"Spawn 1 is not set yet.")
n.teleport(d.a,{dimension:e.getDimension(d.dim)})}},{text:"§cDelete arena",run:()=>(deleteArena(a),o(n,`Arena "${a}" deleted.`),openArenasAdmin(n,i))}],back:()=>openArenasAdmin(n,i)})}