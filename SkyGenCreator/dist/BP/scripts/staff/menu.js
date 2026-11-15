import{world as e}from"@minecraft/server"
import{isAdmin as n}from"../core/perm.js"
import{clip as t,err as r,menu as o,modal as i}from"../core/ui.js"
import{adminAct as a,ago as s,fmtLeft as l,fmtDate as u,isStaff as f,isVanished as c,requireStaff as m,roleText as p,staffAct as d}from"./config.js"
import{banByNameFlow as y,openCard as x,unbanFlow as h}from"./card.js"
import{isFrozen as b}from"./control.js"
import{knownCount as $,searchKnown as g}from"./players.js"
import{listBans as j,maintenanceOn as k}from"./punish.js"
import{openReportCount as _,openReports as S}from"./reports.js"
import{openStaffReferrals as v}from"../social/referrals_menu.js"
import{openLogs as w,openMaintenance as P,openMyTools as M,openStaffSettings as O,openStatus as B,staffChatFlow as N}from"./tools.js"
export function openStaffMenu(t,s){if(!m(t))return
const l=()=>openStaffMenu(t,s),u=e=>d(t,e),f=e.getAllPlayers(),y=f.filter(c).length,h=_(),b=j().length,T=k()
return o(t,{title:"§l§cStaff Menu",body:`§7You are ${p(t)}§7.\n§7Online: §f${f.length-y}§7${y?` (+${y} vanished)`:""}   Known players: §f${$()}\n§7Open reports: §f${h}§7   Active bans: §f${b}§7   Maintenance: ${T?"§cON":"§aoff"}\n§7Mute, chat filters and chat logs are not built yet.`,buttons:[{text:"§lOnline Players§r\n§8warn, kick, ban, freeze",icon:"textures/items/paper",run:u(()=>q(t,l))},{text:"§lFind a Player§r\n§8anyone who ever joined",icon:"textures/ui/magnifyingGlass",run:u(()=>async function(e,n){const t=await i(e,{title:"Find a Player",fields:[{key:"q",type:"text",label:"Name, or part of it. Works for players who are offline.",placeholder:"Steve"}]})
if(!t)return n()
if(!m(e))return
const o=g(t.q)
return o.length?1===o.length?x(e,o[0].id,n):A(e,t.q,o,n):(r(e,t.q?`Nobody matching "${t.q}" has ever joined.`:"Type a name to search for."),n())}(t,l))},{text:`§lReports§r §8(${h} open)`,icon:"textures/ui/book_edit_default",run:u(()=>S(t,l,x))},{text:`§lBans§r §8(${b})`,icon:"textures/ui/hammer_l",run:u(()=>R(t,l))},{text:"§lReferrals§r\n§8new members and rewards",icon:"textures/items/paper",run:u(()=>v(t,l))},{text:"§lMy Tools§r\n§8vanish, god, spectate",icon:"textures/ui/op",run:u(()=>M(t,l))},{text:"§lStaff Chat",icon:"textures/ui/chat_send",run:u(()=>N(t,l))},{text:"§lLogs§r\n§8joins, commands, actions",icon:"textures/ui/timer",run:u(()=>w(t,l))},{text:"§lServer Status§r\n§8TPS, entities, uptime",icon:"textures/ui/icon_recipe_construction",run:u(()=>B(t,l))},{text:"§lMaintenance§r "+(T?"§c(ON)":"§8(off)"),icon:"textures/ui/settings_glyph_color_2x",run:u(()=>P(t,l))},n(t)&&{text:"§lStaff Settings§r\n§8admins only",icon:"textures/ui/permissions_op_crown",run:a(t,()=>O(t,l))}],back:s})}function T(e){return[f(e)&&p(e),c(e)&&"§7[vanished]",b(e.id)&&"§b[frozen]"].filter(Boolean).join(" ")}function q(n,t){const r=()=>q(n,t),i=e.getAllPlayers().sort((e,n)=>e.name.localeCompare(n.name))
return o(n,{title:"Online Players",body:`§7${i.length} online. Tap a player for their card.`,buttons:i.map(e=>({text:`${e.name}\n${T(e)||"§8player"}`,run:d(n,()=>x(n,e.id,r))})),back:t})}function A(n,t,r,i){const a=()=>A(n,t,r,i),l=new Set(e.getAllPlayers().map(e=>e.id))
return o(n,{title:`Players: "${t}"`,body:`§7${r.length} match(es)${r.length>=30?" (first 30)":""}.`,buttons:r.map(e=>({text:`${e.n}\n${l.has(e.id)?"§aonline":`§8last seen ${s(e.last)}`}`,run:d(n,()=>x(n,e.id,a))})),back:i})}function R(e,n){const i=()=>R(e,n),a=j()
return o(e,{title:"Bans",body:a.length?"§7Newest first. Expired bans lift themselves.":"§7Nobody is banned.",buttons:[{text:"§cBan someone by name\n§8online or offline",run:d(e,()=>y(e,i))},...a.map(n=>({text:`${n.n} §8(${l(n.until)})\n${t(`§8${n.r}`)}`,run:d(e,()=>function(e,n,t){const i=j().find(e=>e.key===n)
return i?o(e,{title:`Ban: ${i.n}`,body:[`§7Player: §f${i.n}${i.id?"":" §8(name only - has not joined since)"}`,`§7Reason: §f${i.r}`,`§7Banned by: §f${i.by}§7 on §f${u(i.at)}`,`§7Time left: §f${l(i.until)}`].join("\n"),buttons:[{text:"§aUnban",run:d(e,()=>h(e,{key:i.key,id:i.id,name:i.n},t))},i.id&&{text:"Open their card",run:d(e,()=>x(e,i.id,t))}],back:t}):(r(e,"That ban is gone (lifted or expired)."),t())}(e,n.key,i))}))],back:n})}