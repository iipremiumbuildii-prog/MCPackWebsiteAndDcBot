import{clip as e,confirm as n,err as t,menu as o,modal as r,ok as a}from"../core/ui.js"
import{fmtMoney as i,getMoney as s}from"../core/money.js"
import{isAdmin as l}from"../core/perm.js"
import{getStat as m}from"../core/stats.js"
import{duration as u}from"../core/util.js"
import{adminAct as f,ago as c,fmtDate as d,fmtLeft as p,isVanished as y,onlineById as $,opt as b,parseDuration as h,requireStaff as w,roleText as x,staffAct as g,STAFF_PREFIX as v}from"./config.js"
import{freezePlayer as k,isFrozen as j,isGod as N,startSpectate as T,unfreezePlayer as R}from"./control.js"
import{openInventory as B}from"./inv.js"
import{openInvseeChest as C}from"./invsee_chest.js"
import{addLog as F}from"./logs.js"
import{getKnown as S,locDimension as I,locOf as U,locText as W,protectionError as D,rankName as O,resolveName as P}from"./players.js"
import{addNote as A,banOf as L,banPlayer as z,kickFor as K,notesOf as M,REFUSED as E,removeNote as _,removeWarning as G,unban as H,warningsOf as Y,warnPlayer as Z,clearWarnings as q}from"./punish.js"
import{openReportsAbout as J,reportsAbout as Q}from"./reports.js"
import{openRoleMember as V}from"./roles.js"
import{openLogView as X,openPlayerTools as ee}from"./tools.js"
import{acExempt as ne}from"../anticheat/movement_exempt.js"
export const DURATIONS=[{label:"1 hour",s:3600},{label:"1 day",s:86400},{label:"7 days",s:604800},{label:"30 days",s:2592e3},{label:"Permanent",s:0}]
function te(){return[{key:"reason",type:"dropdown",label:"Reason",options:[...b("staffReasons"),"Custom - type it below"]},{key:"custom",type:"text",label:"Custom reason, or extra detail for a preset",placeholder:"optional with a preset"}]}function oe(){return[{key:"len",type:"dropdown",label:"Length",options:[...DURATIONS.map(e=>e.label),"Custom - type it below"],value:1},{key:"customLen",type:"text",label:"Custom length, e.g. 3d, 12h, 2w, 90m, perm",placeholder:"3d"}]}function re(e){const n=b("staffReasons"),t=String(e.custom??"").slice(0,120)
return e.reason>=n.length?t||void 0:t?`${n[e.reason]} - ${t}`:n[e.reason]}function ae(e,n){const o=D(e,n)
return o&&t(e,o),!!o}function ie(e,n,o,r){if(!w(e))return
if(ae(e,n))return r()
const i=re(o)
if(!i)return t(e,"Pick a reason, or choose Custom and type one."),r()
const s=function(e){return e.len<DURATIONS.length?DURATIONS[e.len].s:h(e.customLen)}(o)
if(!Number.isFinite(s))return t(e,`"${o.customLen}" is not a length. Try 3d, 12h, 2w, 90m or perm.`),r()
const{rec:l,kicked:m}=z(n,{seconds:s,reason:i,byName:e.name}),u=void 0===m?"They are offline and will be turned away when they join.":m?"They have been kicked.":E
return a(e,`${n.name} is banned (${p(l.until)}). ${u}`),r()}export async function banFlow(e,n,t){const o=await r(e,{title:`Ban ${n.name}`,fields:[...te(),...oe()],submit:"Ban"})
return o?ie(e,n,o,t):t()}export async function banByNameFlow(e,o){const a=await r(e,{title:"Ban by Name",fields:[{key:"name",type:"text",label:"Player name (exact, any case)"},...te(),...oe()],submit:"Ban"})
if(!a)return o()
if(!w(e))return
if(!a.name)return t(e,"Type the player's name."),o()
const i=P(a.name)
return i.known||await n(e,"Unknown name",`§7Nobody called §f${i.name}§7 has joined this world. Ban the name anyway? They will be turned away if they ever join.`,"Ban the name")?ie(e,i,a,o):o()}export async function warnFlow(e,n,o){const i=await r(e,{title:`Warn ${n.name}`,fields:te(),submit:"Warn"})
if(!i)return o()
if(!w(e))return
if(ae(e,n))return o()
const s=re(i)
if(!s)return t(e,"Pick a reason, or choose Custom and type one."),o()
const l=Z(n,s,e.name),m=l.ban?` That reached the warning limit: banned automatically (${p(l.ban.rec.until)}).`:""
return a(e,`${n.name} warned - ${l.count} warning(s).${m}`),o()}export async function unbanFlow(e,o,r){return await n(e,`Unban ${o.name}?`,`§7Lift the ban on §f${o.name}§7 now?`,"Unban")?w(e)?(H(o.key??o.id??o.name,e.name)?a(e,`${o.name} is no longer banned.`):t(e,`${o.name} was not banned (it may have just expired).`),r()):void 0:r()}function se(t,r,i){const s=Y(r.id),l=()=>se(t,r,i)
return o(t,{title:`${r.name}: Warnings`,body:s.length?`§7${s.length} warning(s), oldest first. Tap one to remove it.`:"§7No warnings.",buttons:[...s.map((o,i)=>({text:`${e(o.r)}\n§8${o.by}, ${c(o.t)}`,run:g(t,async()=>{if(!await n(t,"Remove warning?",`§7Remove "${o.r}" from ${r.name}?`,"Remove"))return l()
if(!w(t))return
const e=Y(r.id).findIndex(e=>e.t===o.t&&e.r===o.r)
return e>=0&&G(r.id,e)&&(F("mod",t.name,`removed a warning from ${r.name}: ${o.r}`),a(t,"Warning removed.")),l()})})),s.length>1&&{text:"§cClear all warnings",run:g(t,async()=>await n(t,"Clear warnings?",`§7Remove all ${s.length} warnings from ${r.name}?`,"Clear all")?w(t)?(q(r.id),F("mod",t.name,`cleared the warnings of ${r.name}`),a(t,"Warnings cleared."),l()):void 0:l())}],back:i})}function le(t,i,s){const l=M(i.id),m=()=>le(t,i,s)
return o(t,{title:`${i.name}: Notes`,body:l.length?"§7Private staff notes. Tap one to delete it.":"§7No notes yet. Notes are only visible to staff.",buttons:[{text:"§aAdd a note",run:g(t,async()=>{const e=await r(t,{title:"New Note",fields:[{key:"x",type:"text",label:`Note about ${i.name}`}]})
return e?.x?w(t)?(A(i.id,e.x,t.name),a(t,"Note saved."),m()):void 0:m()})},...l.map((o,r)=>({text:`${e(o.x)}\n§8${o.by}, ${c(o.t)}`,run:g(t,async()=>{if(!await n(t,"Delete note?",`§7${o.x}`,"Delete"))return m()
if(!w(t))return
const e=M(i.id).findIndex(e=>e.t===o.t&&e.x===o.x)
return e>=0&&_(i.id,e),m()})}))],back:s})}function me(e,n,t){const o=L(e.id)
return[n?`§a§lOnline§r§7 - ${W(U(n))}`:`§7Offline - last seen §f${t?c(t.last):"never"}`,`§7Role: ${n?x(n):t?.staff?"§6staff §8(when last seen)":"§7player"}`,`§7Rank: §f${(n?O(n):t?.rank)??"?"}`,`§7Balance: §f${i(n?s(n):t?.bal??0)}${n?"":" §8(last known)"}`,`§7Playtime: §f${u(n?m(n,"playtime"):t?.pt??0)}`,t&&`§7First joined: §f${d(t.first)}§7, joins: §f${t.joins??0}`,!n&&t?.loc&&`§7Last location: §f${W(t.loc)}`,`§7Warnings: §f${Y(e.id).length}§7, bans ever: §f${t?.bans??0}§7, notes: §f${M(e.id).length}§7, reports: §f${Q(e.id).length}`,o?`§c§lBANNED§r§7 (${p(o.until)}) by §f${o.by}§7: §f${o.r}`:"§7Not banned",n&&j(e.id)&&"§b§lFROZEN",n&&y(n)&&"§7[vanished]",n&&N(n)&&"§e[god mode]"].filter(Boolean).join("\n")}function ue(e,n){const o=$(n.id)
return o||t(e,`${n.name} left.`),o}export function openCard(e,n,i){if(!w(e))return
const s=S(n),m=$(n),u={id:n,name:m?.name??s?.n??"?"},c=()=>openCard(e,n,i),d=n=>g(e,n),p=!!m,y=L(n)
return o(e,{title:`§l${u.name}`,body:me(u,m,s),buttons:[{text:"§eWarn",run:d(()=>warnFlow(e,u,c))},{text:`Warnings §8(${Y(n).length})`,run:d(()=>se(e,u,c))},p&&{text:"§6Kick",run:d(()=>async function(e,n,o){const i=await r(e,{title:`Kick ${n.name}`,fields:te(),submit:"Kick"})
if(!i)return o()
if(!w(e))return
if(ae(e,n))return o()
const s=$(n.id)
if(!s)return t(e,`${n.name} already left.`),o()
const l=re(i)
return l?(K(s,l,e.name)?a(e,`${n.name} was kicked.`):t(e,E),o()):(t(e,"Pick a reason, or choose Custom and type one."),o())}(e,u,c))},y?{text:"§aUnban",run:d(()=>unbanFlow(e,u,c))}:{text:"§cBan",run:d(()=>banFlow(e,u,c))},(p||j(n))&&{text:j(n)?"§bUnfreeze":"§bFreeze",run:d(()=>function(e,n,t){if(j(n.id))return R(n.id,e.name),a(e,`${n.name} is unfrozen.`),t()
if(!w(e))return
if(ae(e,n))return t()
const o=ue(e,n)
return o?(k(o,e),a(e,`${n.name} is frozen. They are released automatically if you leave.`),t()):t()}(e,u,c))},p&&l(e)&&m.id!==e.id&&{text:"Inventory\n§8open as a chest",run:f(e,()=>function(e,n){const o=C(e,n)
o&&t(e,o)}(e,u))},p&&{text:l(e)?"Inventory list\n§8take, copy, clear":"Inventory",run:d(()=>B(e,u,c))},p&&m.id!==e.id&&{text:"Spectate",run:d(()=>function(e,n){const o=ue(e,n)
if(o){if(o.id===e.id)return t(e,"You cannot spectate yourself.")
T(e,o),a(e,`Spectating ${o.name}. Staff Menu > My Tools > Stop spectating puts you back.`)}}(e,u))},{text:p?"Teleport to them":"Teleport to last spot",run:d(()=>function(e,n){ne(e,"move",40)
const o=$(n.id)
if(o)return e.teleport(o.location,{dimension:o.dimension}),void F("mod",e.name,`teleported to ${o.name}`)
const r=S(n.id)?.loc
if(!r)return t(e,"No location is known for them.")
e.teleport({x:r[1]+.5,y:r[2],z:r[3]+.5},{dimension:I(r)}),F("mod",e.name,`teleported to the last location of ${n.name}`)}(e,u))},p&&m.id!==e.id&&{text:"Bring them to me",run:d(()=>function(e,n,t){if(!w(e))return
if(ae(e,n))return t()
const o=ue(e,n)
return o?(ne(o,"move",40),o.teleport(e.location,{dimension:e.dimension}),F("mod",e.name,`brought ${o.name} to them`),a(e,`Brought ${o.name} to you.`),t()):t()}(e,u,c))},p&&{text:"Health & Game Mode",run:d(()=>ee(e,u,c))},p&&l(e)&&m.id!==e.id&&{text:"Staff Roles\n§8admins only",run:f(e,()=>V(e,m,c))},{text:`Notes §8(${M(n).length})`,run:d(()=>le(e,u,c))},{text:`Reports about them §8(${Q(n).length})`,run:d(()=>J(e,n,c,openCard))},{text:"Their log entries",run:d(()=>X(e,"all",u.name,c))}],back:i})}