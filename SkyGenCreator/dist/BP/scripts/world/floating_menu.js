import{world as e}from"@minecraft/server"
import{isAdmin as t,requireAdmin as n}from"../core/perm.js"
import{confirm as o,err as r,info as i,menu as a,modal as s,ok as d}from"../core/ui.js"
import{liveDef as l}from"./floating_add.js"
import{newBoardFlow as u,openBoardOptions as c,openBoardStyle as p}from"./floating_board.js"
import{openTextEditor as f}from"./floating_lines.js"
import{dimName as m,distanceText as h,distanceTo as y,placeLabel as x,placeMode as g,posText as $,spotFor as b,togglePlaceMode as w}from"./floating_place.js"
import{PRESETS as k}from"./floating_presets.js"
import{floatingContext as _,previewBody as v,sourceLabel as D}from"./floating_render.js"
import{displayStatus as T,intervalTicks as j}from"./floating_sync.js"
import{createDisplay as M,deleteDisplay as F,duplicateDisplay as N,getDisplay as C,listDisplays as R,moveDisplay as H,nudgeDisplay as I,refreshDisplay as L,renameDisplay as S,setHidden as A}from"./holograms.js"
const B={shown:"§ashown",hidden:"§8hidden",unloaded:"§echunk not loaded §8(updates once a player is near)",missing:"§eentity missing §8(respawns within a few seconds)"}
function P(e){return"board"===e.kind?`Leaderboard: ${D(e.board.key)}`:"Floating text"}function E(t){return v(t,_(e.getAllPlayers()))}export function openFloating(e,i){if(!t(e))return r(e,"Admins only.")
const l=()=>openFloating(e,i),c=R(),p=c.filter(t=>t.dim===e.dimension.id).length,m=g(e)
return a(e,{title:"Floating Text & Boards",body:`§7${c.length} display${1===c.length?"":"s"} (${p} in this dimension).\n§7New displays go: §f${x(m)}§7.\n\n§8Every player reads the same floating text, so it shows shared values (server, online, top players). Per-player stats belong on the Scoreboard Creator.`,buttons:[{text:"§2+ Floating Text",icon:"textures/ui/color_plus",run:()=>async function(e,t){const o=R().filter(e=>"text"===e.kind).length+1,i=await s(e,{title:"New Floating Text",fields:[{key:"name",type:"text",label:"Name (for the Manage list)",placeholder:`Text ${o}`,value:`Text ${o}`},{key:"header",type:"text",label:"Header - the first line\n§7{server} shows your server name. Leave empty for none.",placeholder:"{server}",value:"{server}"},{key:"first",type:"text",label:"First line (optional) - you can add stats, separators and more next",placeholder:"§7Welcome to the server!"}],submit:"Create"})
if(!i)return t()
if(!n(e))return
const a=b(e)
if(a.error)return r(e,a.error),t()
const l=M({kind:"text",name:i.name||`Text ${o}`,dim:a.dim,pos:a.pos,header:{text:i.header,color:"",bold:!1},lines:i.first?[i.first]:[]})
if(!l.ok)return r(e,l.error),t()
d(e,`Floating text "${l.def.name}" created - now add its lines.`)
const u=l.def.id
return f(e,u,()=>openDisplay(e,u,t))}(e,l)},{text:"§2+ Leaderboard",icon:"textures/ui/color_plus",run:()=>u(e,l,t=>openDisplay(e,t,l))},{text:"§2+ From a Preset",icon:"textures/ui/copy",run:()=>function(e,t){return a(e,{title:"From a Preset",body:`§7A ready-made display, placed: §f${x(g(e))}§7. You can edit it afterwards.`,buttons:k.map(i=>({text:`${i.name}\n§8${i.about}`,run:async()=>{const a=i.spec()
if(!await o(e,`Create "${i.name}"?`,`${E({...a,lines:a.lines??[]})}\n\n§r§7It goes: ${x(g(e))}.`,"Create")||!n(e))return t()
const s=b(e)
if(s.error)return r(e,s.error),t()
const l=M({...a,dim:s.dim,pos:s.pos})
return l.ok?(d(e,`"${l.def.name}" created.`),openDisplay(e,l.def.id,t)):(r(e,l.error),t())}})),back:t})}(e,l)},{text:`Manage Displays (${c.length})`,icon:"textures/ui/editIcon",run:()=>openManage(e,l)},{text:`Placement: ${x(m)}\n§8Tap to switch`,icon:"textures/ui/free_download_symbol",run:()=>(w(e),l())}],back:i})}export function openManage(e,t){const r=()=>openManage(e,t),i=function(e){return R().map(t=>({def:t,d:y(e,t)})).sort((e,t)=>e.d-t.d||e.def.dim.localeCompare(t.def.dim)||e.def.name.localeCompare(t.def.name))}(e),s=i.filter(e=>e.d!==1/0).length
return a(e,{title:"Manage Displays",body:i.length?"§7Nearest first. Tap one to edit, move, hide or delete it.":"§7No floating displays yet.",buttons:[...i.map(({def:t})=>({text:`${t.hidden?"§8":""}${t.name}§r\n§8${t.hidden?"hidden, ":""}${"board"===t.kind?"Board":"Text"}, ${y(e,t)===1/0?m(t.dim):`${Math.round(y(e,t))}m away`}`,run:()=>openDisplay(e,t.id,r)})),s>0&&{text:`§cDelete All (${s})\n§8in this dimension`,icon:"textures/ui/trash_default",run:()=>async function(e,t){const r=e.dimension.id,i=R().filter(e=>e.dim===r)
if(!i.length)return t()
const a=i.slice(0,15).map(e=>`§7- ${e.name}`)
i.length>15&&a.push(`§7... and ${i.length-15} more`)
if(!await o(e,`Delete ${i.length} display${1===i.length?"":"s"}?`,`§cEvery floating display in ${m(r)} is deleted:\n${a.join("\n")}`,"Delete all")||!n(e))return t()
let s=0
for(const e of i)F(e.id)&&s++
return d(e,`Deleted ${s} display${1===s?"":"s"} in ${m(r)}.`),t()}(e,r)}],back:t})}export function openDisplay(t,u,y){const x=l(t,u)
if(!x)return y()
const g=()=>openDisplay(t,u,y),w=e=>()=>n(t)?e():void 0,k=[`§7${P(x)} §8(id ${x.id})`,`§7${m(x.dim)} at §f${$(x.pos)}§7 - ${h(t,x)}`,`§7Status: ${B[T(x)]??"?"}`,`§7Refreshes every ${Math.round(j(x)/20)} s`,"",E(x)].join("\n")
return a(t,{title:x.name,body:`${k}\n§r`,buttons:["board"===x.kind?{text:"Leaderboard Options\n§8stat, order, rows, title",icon:"textures/ui/editIcon",run:()=>c(t,u,g)}:{text:"Edit Lines",icon:"textures/ui/editIcon",run:()=>f(t,u,g)},"board"===x.kind&&{text:"Leaderboard Style\n§8colours, ranks, effects",icon:"textures/ui/text_color_paintbrush",run:()=>p(t,u,g)},{text:"Rename",icon:"textures/ui/book_edit_default",run:()=>async function(e,t,o){const i=l(e,t)
if(!i)return o()
const a=await s(e,{title:"Rename",fields:[{key:"name",type:"text",label:"Name (only shown in these menus)",value:i.name}]})
if(!a)return o()
if(!n(e))return
const u=S(t,a.name)
return u.ok?d(e,`Renamed to "${u.def.name}".`):r(e,u.error),o()}(t,u,g)},{text:"Move to Where I Stand",icon:"textures/ui/free_download_symbol",run:w(()=>U(t,u,"stand",g))},{text:"Move to Target Block",icon:"textures/ui/free_download_symbol",run:w(()=>U(t,u,"look",g))},{text:"Nudge Up / Down",icon:"textures/ui/up_arrow",run:()=>K(t,u,g)},{text:"Teleport to It",icon:"textures/items/ender_pearl",run:()=>function(t,o){const i=C(o)
return i?n(t)?(t.teleport(i.pos,{dimension:e.getDimension(i.dim)}),void d(t,`Teleported to "${i.name}".`)):void 0:r(t,"That display no longer exists.")}(t,u)},{text:"Duplicate Here",icon:"textures/ui/copy",run:w(()=>function(e,t,n){const o=b(e)
if(o.error)return r(e,o.error),openDisplay(e,t,n)
const i=N(t,o.dim,o.pos)
return i.ok?(d(e,`Copied as "${i.def.name}".`),openDisplay(e,i.def.id,n)):(r(e,i.error),openDisplay(e,t,n))}(t,u,y))},{text:x.hidden?"Show\n§8Back into the world":"Hide\n§8Keep it, just not shown",run:w(()=>(A(u,!x.hidden),d(t,x.hidden?"Hidden.":"Shown again."),g()))},{text:"Refresh Now",icon:"textures/ui/refresh_light",run:w(()=>function(e,t,n){const o=L(t)
return"unloaded"===o?i(e,"That display's chunk is not loaded - it refreshes as soon as a player is near it."):"hidden"===o?i(e,"That display is hidden - show it first."):"failed"===o?r(e,"The display could not be spawned there. Check the content log."):d(e,"same"===o?"Refreshed (nothing had changed).":"Refreshed."),n()}(t,u,g))},{text:"§cDelete",icon:"textures/ui/trash_default",run:()=>async function(e,t,r,i){const a=l(e,t)
if(!a)return r()
return await o(e,`Delete "${a.name}"?`,`§7${P(a)} in ${m(a.dim)}.\n§cThis cannot be undone. (Hide keeps it instead.)`,"Delete")?n(e)?(F(t)&&d(e,`Deleted "${a.name}".`),r()):void 0:i()}(t,u,y,g)}],back:y})}function U(e,t,n,o){const i=b(e,n)
if(i.error)return r(e,i.error),o()
const a=H(t,i.dim,i.pos)
return a.ok?d(e,`Moved to ${$(a.def.pos)}.`):r(e,a.error),o()}const W=[{text:"Up 1 block",dy:1},{text:"Up 0.25",dy:.25},{text:"Down 0.25",dy:-.25},{text:"Down 1 block",dy:-1}]
function K(e,t,o){const i=l(e,t)
return i?a(e,{title:`Nudge: ${i.name}`,body:`§7Height now: §fy ${Math.round(100*i.pos.y)/100}\n§7Each tap moves it and brings you back here.`,buttons:W.map(i=>({text:i.text,icon:i.dy>0?"textures/ui/up_arrow":"textures/ui/arrow_down",run:()=>{if(!n(e))return
const a=I(t,i.dy)
return a.ok?K(e,t,o):(r(e,a.error),o())}})),back:o}):o()}export const holoAdminMenu={text:"Floating Text & Boards",icon:"textures/ui/free_download_symbol",open:openFloating}
