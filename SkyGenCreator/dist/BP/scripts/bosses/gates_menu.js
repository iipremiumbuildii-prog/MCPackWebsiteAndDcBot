import{isAdmin as e,requireAdmin as o}from"../core/perm.js"
import{confirm as t,flow as n,menu as s,ok as r}from"../core/ui.js"
import{fmtMoney as a,getMoney as i}from"../core/money.js"
import{commas as l}from"../core/util.js"
import{classById as m}from"../classes/data.js"
import{getClassId as c}from"../classes/state.js"
import{bossConfig as u}from"./config.js"
import{bossById as d,MIN_SHARE as f}from"./data.js"
import{readyArena as p}from"./gates_arena.js"
import{canJoin as h,challengeGate as $,challengeStatus as g,cooldownLeft as y,costText as b,joinGateFight as j}from"./gates_challenge.js"
import{gateOfBoss as x,totalHp as w}from"./gates_data.js"
import{removeGate as k}from"./gates_remove.js"
import{costOf as v,gateById as _}from"./gates_store.js"
import{slayerKills as M,topSlayers as C}from"./slayers.js"
function T(e){const o=e.hp.length,t=l(w(e))
return o>1?`§c${t}§7 over ${o} forms (${e.hp.join(" + ")})`:`§c${t}`}export function dropsLine(e,o){const t=u(o.id)
if(!t?.on)return"§cThis boss's drops are switched off right now."
const n=m(c(e)),s=`Under ${Math.round(100*f)}% of the damage gets nothing.`
return n?`${n.color}${n.name} Dust§7 (your share of ${t.pool} a fight) and ${n.color}${n.name}§7 beginner items, shared by damage. ${s}`:`§a${a(t.money)}§7 shared by damage. ${s} §eChoose a class in My Class§7 and it drops class dust and gear for you instead.`}function G(e,o){const t=v(o).price
return t>0?`§a${a(t)}§7 (you have ${a(i(e))})`:"§afree"}function S(e,o){const t=C(e,o)
return t.length?t.map(e=>`§f${e.rank}. ${e.name} §7- ${e.kills} ${1===e.kills?"kill":"kills"}`):["§7Nobody yet - be the first!"]}export function gateMenuBody(e,o){const t=x(o.boss),n=d(o.boss),s=v(o),r=p(o.boss)?"§7you are teleported to its arena and it comes out after a short countdown":"§cno arena set yet - an admin has to set one up"
return[`§7${t.lore}`,"",`§fHealth: ${T(t)}`,`§fDrops: §7${dropsLine(e,n)}`,`§fChallenge price: ${G(e,o)}`,`§fThe fight: ${r}`,`§fCooldown: §7${s.cooldown}s between challenges${y(o)?` (§e${y(o)}s left§7)`:""}`,"","§6Top slayers:",...S(n.id,3)].join("\n")}export function openGateMenu(n,a,i){const l=x(a?.boss),m=d(a?.boss)
if(!l||!m)return
const c=()=>_(a.id)?openGateMenu(n,a,i):void 0,u=g(n,a),f=e(n)&&!!_(a.id)
return s(n,{title:l.name,body:gateMenuBody(n,a),buttons:[{text:`Challenge: ${b(a)}\n${u.line}`,icon:m.icon,run:()=>$(n,a)},h(n,a)&&{text:"Join Fight\n§afree, opt in",icon:"textures/ui/FriendsIcon",run:()=>j(n,a)},{text:"Top Slayers\n§7the top 10",icon:"textures/ui/permissions_op_crown",run:()=>openTopSlayers(n,a,c)},f&&i&&{text:"Gate Settings\n§7admin: price, arena",icon:"textures/ui/settings_glyph_color_2x",run:()=>i(n,a,c)},f&&{text:"Remove Gate\n§7admin: take it away",icon:"textures/ui/trash_default",run:()=>o(n)?async function(e,n,s){const a=x(n.boss),i=`Remove the ${a.name}? It is taken away for good (place one again from Admin > Classes & PvP > Bosses > Boss Gates).`
if(!await t(e,a.name,i,"Remove"))return s()
o(e)&&(k(n.id),r(e,`Removed the ${a.name}.`))}(n,a,c):void 0}],closeText:"Close"})}export function openTopSlayers(e,o,t){const n=d(o.boss),r=M(e,n.id),a=C(n.id,1e3).find(o=>o.id===e.id)?.rank
return s(e,{title:`${n.name}: Top Slayers`,body:`§7Counted when the boss falls: every player who is paid for the fight (at least ${Math.round(100*f)}% of the damage) gets one kill.\n\n${S(n.id,10).join("\n")}\n\n§fYou: §e${r}§7 ${1===r?"kill":"kills"}${a?` (#${a})`:""}`,buttons:[],back:t})}export function showGateMenu(e,o,t){n(e,()=>openGateMenu(e,o,t))}