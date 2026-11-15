import{world as e}from"@minecraft/server"
import{command as r}from"../core/cmd.js"
import{flow as n}from"../core/ui.js"
import{vecStr as o}from"../core/util.js"
import{getSelection as t}from"../we/selection.js"
import{deleteKit as i,claimKit as a,openKitsPlayerMenu as s,runKitCreate as m}from"./kits.js"
import{openFloating as l}from"./floating_menu.js"
import{OBJ as d,SOURCES as p}from"./floating_render.js"
import{createHologram as c,createLeaderboard as f,deleteHologram as u,editHologram as g,listHolograms as y,moveHologram as $}from"./holograms.js"
import{ALL_FLAGS as w,addOwner as v,createRegion as b,deleteRegion as j,getRegion as k,listRegions as h,MESSAGE_FLAGS as N,redefineRegion as x,regionAt as U,removeOwner as O,setFlag as E,setGlobalBuild as W,setPriority as C}from"./regions.js"
import{deleteWarp as F,getSpawn as L,getWarp as R,openWarpsPlayerMenu as S,requestTeleport as T,setSpawn as P,setWarp as z}from"./warps.js"
import{landingSpot as D}from"./zones.js"
import{openZones as M}from"./zones_menu.js"
r({name:"zones",description:"Open the Protected Zones menu",permission:"admin"},e=>n(e.player,e=>M(e)))
const _={create:"/rg create <name>  (from your WorldEdit selection)",delete:"/rg delete <name>",redefine:"/rg redefine <name>  (from your WorldEdit selection)",list:"/rg list",info:"/rg info [name]  (omit name to use your position)",flag:"/rg flag <name> <flag> [true|false|clear|text]",priority:"/rg priority <name> <number>",addowner:"/rg addowner <name> <player>",removeowner:"/rg removeowner <name> <player>",tp:"/rg tp <name>",global:"/rg global <true|false>"}
r({name:"rg",description:"Manage protection regions",permission:"admin",params:[{name:"action",type:"enum",values:["create","delete","redefine","list","info","flag","priority","addowner","removeowner","tp","global"]},{name:"name",type:"string",optional:!0},{name:"arg1",type:"string",optional:!0},{name:"arg2",type:"string",optional:!0}]},(r,n,i,a,s)=>function(r,n,i,a,s){const{player:m,reply:l,fail:d}=r,p=()=>d(`Usage: ${_[n]}`)
switch(n){case"list":{const e=h(m.dimension.id)
return l(e.length?e.map(e=>`§f${e.name} §7(priority ${e.priority})`).join("\n"):"No regions in this dimension.")}case"create":{if(!i)return p()
const e=t(m)
if(!e)return d("Make a WorldEdit selection first.")
const r=b(i,e.dimension,e.min,e.max)
return r.ok?l(`Region "${i}" created.`):d(r.error)}case"redefine":{if(!i)return p()
const e=t(m)
if(!e)return d("Make a WorldEdit selection first.")
const r=x(i,e.dimension,e.min,e.max)
return r.ok?l(`Region "${i}" redefined.`):d(r.error)}case"delete":return i?j(i)?l(`Region "${i}" deleted.`):d(`No region named "${i}".`):p()
case"info":{const e=i?k(i):U(m.dimension,m.location)
if(!e)return d(i?`No region named "${i}".`:"You are not standing in a region.")
const r=w.filter(r=>void 0!==e.flags[r]).map(r=>`${r}=${e.flags[r]}`).join(", ")||"none set"
return l(`${e.name} §7in ${e.dim}\n§7${o(e.min)} to ${o(e.max)}\n§7Priority ${e.priority}, owners: ${e.ownerNames.join(", ")||"none"}\n§7Flags: ${r}`)}case"flag":{if(!i||!a)return p()
if(!w.includes(a))return d(`Unknown flag. Options: ${w.join(", ")}`)
let e=s
if(N.includes(a))"clear"===e&&(e=void 0)
else if(void 0===e||"clear"===e)e=void 0
else if("true"===e)e=!0
else{if("false"!==e)return d(`"${a}" needs true, false, or clear.`)
e=!1}const r=E(i,a,e)
return r.ok?l(`${i}: ${a} = ${void 0===e?"unset":e}`):d(r.error)}case"priority":{const e=Number(a)
if(!i||!Number.isFinite(e))return p()
const r=C(i,e)
return r.ok?l(`${i}: priority = ${e}`):d(r.error)}case"addowner":case"removeowner":{if(!i||!a)return p()
const r=e.getAllPlayers().find(e=>e.name.toLowerCase()===a.toLowerCase())
if(!r)return d(`Player "${a}" is not online.`)
const o="addowner"===n?v(i,r.id,r.name):O(i,r.id)
return o.ok?l(`${i}: owners now ${o.region.ownerNames.join(", ")||"none"}`):d(o.error)}case"tp":{if(!i)return p()
const r=k(i)
if(!r)return d(`No region named "${i}".`)
const n=e.getDimension(r.dim)
return m.teleport(D(n,r),{dimension:n}),l(`Teleported to "${i}".`)}case"global":return"true"!==i&&"false"!==i?p():(W("true"===i),l(`Outside-region building is now ${"true"===i?"allowed":"blocked"}.`))
default:return d("Unknown action.")}}(r,n,i,a,s)),r({name:"setspawn",description:"Set the server spawn point to your position",permission:"admin"},e=>{P(e.player.dimension.id,e.player.location,e.player.getRotation()),e.reply("Spawn set.")}),r({name:"setwarp",description:"Save a warp at your position",permission:"admin",params:[{name:"name",type:"string"}]},(e,r)=>{z(r,e.player.dimension.id,e.player.location,e.player.getRotation()),e.reply(`Warp "${r}" saved.`)}),r({name:"delwarp",description:"Delete a warp",permission:"admin",params:[{name:"name",type:"string"}]},(e,r)=>F(r)?e.reply(`Warp "${r}" deleted.`):e.fail(`No warp named "${r}".`)),r({name:"spawn",description:"Teleport to spawn"},e=>{const r=L()
if(!r)return e.fail("Spawn has not been set yet.")
T(e.player,r,"spawn")}),r({name:"warp",description:"Teleport to a warp, or list them",params:[{name:"name",type:"string",optional:!0}]},(e,r)=>{if(!r)return n(e.player,e=>S(e))
const o=R(r)
if(!o)return e.fail(`No warp named "${r}".`)
T(e.player,o,r)}),r({name:"kitcreate",description:"Save your inventory and armour as a new kit",permission:"admin",params:[{name:"name",type:"string"}]},(e,r)=>n(e.player,async n=>{const o=await m(n,r)
o.ok?e.reply(`Kit "${r}" created.`):e.fail(o.error)})),r({name:"kitdelete",description:"Delete a kit",permission:"admin",params:[{name:"name",type:"string"}]},(e,r)=>i(r)?e.reply(`Kit "${r}" deleted.`):e.fail(`No kit named "${r}".`)),r({name:"kit",description:"Claim a kit, or list them",params:[{name:"name",type:"string",optional:!0}]},(e,r)=>{if(!r)return n(e.player,e=>s(e))
const o=a(e.player,r)
o.ok?e.reply(`You received the "${r}" kit!`):e.fail(o.error)}),r({name:"floating",description:"Open the Floating Text & Leaderboards creator",permission:"admin"},e=>n(e.player,e=>l(e))),r({name:"holo",description:"Floating text shortcuts (the full editor is /floating)",permission:"admin",params:[{name:"action",type:"enum",values:["create","delete","list","move","edit"]},{name:"id",type:"string",optional:!0},{name:"text",type:"string",optional:!0}]},(e,r,n,o)=>{const{player:t,reply:i,fail:a}=e,s=o?.replace(/\\n/g,"\n")
switch(r){case"list":{const e=y()
return i(e.length?e.map(e=>e.name===e.id?e.id:`${e.id} §8(${e.name})§7`).join(", "):"No floating displays.")}case"create":{if(!n||!s)return a('Usage: /holo create <id> "<text>"  (\\n = new line; /floating has the full editor)')
const e=c(n,t.dimension.id,t.location,s)
return e.ok?i(`Floating text "${n}" created.`):a(e.error)}case"delete":return n?u(n)?i(`"${n}" deleted.`):a(`No display "${n}".`):a("Usage: /holo delete <id or name>")
case"move":{if(!n)return a("Usage: /holo move <id or name>  (moves it to where you stand)")
const e=$(n,t.dimension.id,t.location)
return e.ok?i(`"${n}" moved.`):a(e.error)}case"edit":{if(!n||!s)return a('Usage: /holo edit <id or name> "<text>"')
const e=g(n,s)
return e.ok?i(`"${n}" updated.`):a(e.error)}default:return a("Unknown action.")}})
const K=Object.fromEntries(p.map(e=>[e.id.toLowerCase(),e.id]))
r({name:"leaderboard",description:"Create a floating leaderboard where you stand",permission:"admin",params:[{name:"stat",type:"enum",values:[...Object.keys(K),"objective"]},{name:"count",type:"int",optional:!0},{name:"objective",type:"string",optional:!0}]},(r,n,o=10,t)=>{if("objective"===n&&!t)return r.fail("Usage: /leaderboard objective <count> <objective name>")
const i="objective"===n?d+t:K[n],a=f(i,r.player.dimension.id,r.player.location,o)
if(!a.ok)return r.fail(a.error)
"objective"!==n||e.scoreboard.getObjective(t)||r.reply(`There is no objective "${t}" yet - the board says so until it exists.`),r.reply(`Leaderboard "${a.def.name}" created (${a.def.board.count} rows). Edit it in /floating.`)})
