import{world as e}from"@minecraft/server"
import{permitGameMode as t}from"../anticheat/items_permit.js"
import{requireAdmin as n}from"../core/perm.js"
import{setSetting as a}from"../core/settings.js"
import{confirm as o,err as r,menu as s,modal as i,ok as l}from"../core/ui.js"
import{isStaff as f,isVanished as c,onlineById as m,onlineStaff as u,opt as d,parseDuration as p,requireStaff as y,staffAct as g}from"./config.js"
import{endSpectate as h,feedPlayer as b,healPlayer as k,isGod as w,isSpectating as S,MODES as x,setGod as $,setVanish as v,startSpectate as M}from"./control.js"
import{addLog as T,LOG_KINDS as L,LOG_NAMES as N,readLog as j,serverStatus as G,statusLines as O}from"./logs.js"
import{maintenanceOn as P,maintenanceScreen as V,setMaintenance as B}from"./punish.js"
export const VANISH_NOTE="§7Vanish makes you invisible (no particles), removes your name tag and leaves you out of this pack's own player lists and counts. §8Like any invisibility, armour and held items still show. The vanilla player list (pause menu) still shows you, and the game still announces your joins and leaves."
function C(e){return x.find(t=>t.mode===e)?.label??String(e)}export function openMyTools(e,t){if(!y(e))return
const n=()=>openMyTools(e,t),a=t=>g(e,t),o=c(e),r=w(e)
return s(e,{title:"My Tools",body:VANISH_NOTE,buttons:[{text:o?"§aVanish: ON\n§8tap to be seen again":"Vanish: off\n§8tap to vanish",run:a(()=>(v(e,!o),l(e,o?"You are visible again.":"You are vanished."),n()))},{text:r?"§aGod mode: ON\n§8Resistance V, hidden":"God mode: off\n§8Resistance V, hidden",run:a(()=>($(e,!r,e.name),l(e,r?"God mode off.":"God mode on. The void and /kill still kill."),n()))},{text:"Heal me",run:a(()=>(k(e),l(e,"Healed."),n()))},{text:"Feed me",run:a(()=>(b(e),l(e,"Fed."),n()))},{text:`Game mode §8(now ${C(e.getGameMode())})`,run:a(()=>openGameMode(e,{id:e.id,name:e.name},n))},S(e)?{text:"§eStop spectating\n§8back where you started",run:a(()=>{h(e),l(e,"You are back where you started.")})}:{text:"Spectate a player",run:a(()=>openSpectatePicker(e,n))}],back:t})}export function openSpectatePicker(t,n){const a=e.getAllPlayers().filter(e=>e.id!==t.id)
return a.length?s(t,{title:"Spectate",body:"§7You switch to spectator and jump to them. My Tools > Stop spectating (or /spectate) puts you back where you were.",buttons:a.map(e=>({text:e.name,run:g(t,()=>{const n=m(e.id)
return n?(M(t,n),l(t,`Spectating ${n.name}.`)):r(t,`${e.name} left.`)})})),back:n}):(r(t,"Nobody else is online."),n?.())}export function openGameMode(e,n,a){const o=m(n.id)
return o?s(e,{title:`Game Mode: ${o.name}`,body:`§7Now: §f${C(o.getGameMode())}`,buttons:x.map(o=>({text:o.label,run:g(e,()=>{const s=m(n.id)
return s?(t(s,o.mode),s.setGameMode(o.mode),s.id!==e.id&&T("mod",e.name,`set ${s.name} to ${o.label}`),l(e,`${s.id===e.id?"You are":`${s.name} is`} now in ${o.label}.`),a()):r(e,`${n.name} left.`)})})),back:a}):(r(e,`${n.name} is offline.`),a())}export function openPlayerTools(e,t,n){if(!y(e))return
const a=m(t.id)
if(!a)return r(e,`${t.name} is offline.`),n()
const o=()=>openPlayerTools(e,t,n),i=a=>g(e,()=>{const o=m(t.id)
return o?a(o):(r(e,`${t.name} left.`),n())}),f=w(a)
return s(e,{title:`${a.name}: Health & Mode`,buttons:[{text:"Heal\n§8full health, cured",run:i(t=>(k(t),T("mod",e.name,`healed ${t.name}`),l(e,`Healed ${t.name}.`),o()))},{text:"Feed\n§8full hunger, saturated",run:i(t=>(b(t),T("mod",e.name,`fed ${t.name}`),l(e,`Fed ${t.name}.`),o()))},{text:f?"§aGod mode: ON":"God mode: off",run:i(t=>($(t,!f,e.name),l(e,`God mode ${f?"off":"on"} for ${t.name}.`),o()))},{text:`Game mode §8(now ${C(a.getGameMode())})`,run:i(()=>openGameMode(e,t,o))}],back:n})}export function openLogs(e,t){if(!y(e))return
const n=()=>openLogs(e,t)
return s(e,{title:"Logs",body:`§7Newest first. The last §f${d("staffLogSize")}§7 entries of each log are kept (Staff Settings).\n§8Chat is not logged yet.`,buttons:[...L.map(t=>({text:N[t],run:g(e,()=>openLogView(e,t,"",n))})),{text:"Search logs by name",run:g(e,()=>F(e,"all",n))}],back:t})}export function openLogView(e,t,n,a,o=0){if(!y(e))return
const r=j(t,n),i=Math.max(1,Math.ceil(r.length/25)),l=Math.min(o,i-1),f=r.slice(25*l,25*(l+1)).map(e=>{return`§8${n=e.t,new Date(n).toISOString().slice(5,16).replace("T"," ")} ${"all"===t?`§3${e.k} `:""}§f${e.n} §7${e.x}`
var n}),c=o=>g(e,()=>openLogView(e,t,n,a,o))
return s(e,{title:`${"all"===t?"All Logs":N[t]}${n?`: "${n}"`:""}`,body:f.length?`§7Page ${l+1}/${i}, newest first.\n${f.join("\n")}`:`§7Nothing logged${n?" for that name":" yet"}.`,buttons:[l>0&&{text:"« Newer",run:c(l-1)},l<i-1&&{text:"Older »",run:c(l+1)},{text:"Search by player name",run:g(e,()=>F(e,t,a))}],back:a})}async function F(e,t,n){const a=await i(e,{title:"Search Logs",fields:[{key:"q",type:"text",label:"Player name (or part of it)"}]})
return a?y(e)?openLogView(e,t,a.q,n):void 0:n()}export function openStatus(e,t){if(y(e))return s(e,{title:"Server Status",body:O(G()).join("\n")+"\n\n§8TPS = game ticks run per real second over the last ~15 seconds. Entity counts only cover loaded chunks.",buttons:[{text:"Refresh",run:g(e,()=>openStatus(e,t))}],back:t})}export function openMaintenance(t,n){if(!y(t))return
const c=P(),m=()=>openMaintenance(t,n)
return s(t,{title:"Maintenance",body:`§7Status: ${c?"§c§lON§r§7 - only staff can join":"§aoff§7 - everyone can join"}\n\n§7Players turned away see:\n§r${V()}`,buttons:[{text:c?"§aTurn maintenance OFF":"§cTurn maintenance ON",run:g(t,()=>async function(t,n){const a=P(),r=e.getAllPlayers().filter(e=>!f(e)).length,s=a?"§7Let everyone join again? Everyone online is told.":`§7Only staff will be able to join. §f${r}§7 non-staff player(s) online now will be kicked, and everyone online is told.`
if(!await o(t,a?"Maintenance off?":"Maintenance on?",s,a?"Turn off":"Turn on"))return n()
if(!y(t))return
const i=B(!a,t.name)
return l(t,a?"Maintenance is off.":`Maintenance is on${i?` - ${i} player(s) kicked`:""}.`),n()}(t,m))},{text:"Edit the message",run:g(t,()=>async function(e,t){const n=await i(e,{title:"Maintenance Message",fields:[{key:"msg",type:"text",label:"Shown to players who are kicked or turned away.\n§7| starts a new line, {server} is the server name.",value:d("staffMaintenanceMsg")}]})
return n?y(e)?n.msg?(a("staffMaintenanceMsg",n.msg),T("mod",e.name,"edited the maintenance message"),l(e,"Maintenance message saved."),t()):(r(e,"The message cannot be empty."),t()):void 0:t()}(t,m))}],back:n})}export function sendStaffChat(e,t){const n=String(t??"").trim().slice(0,300)
if(!n)return r(e,"Type a message.")
const a=`§8[§cStaff Chat§8] §f${e.name}§7: §f${n}`
for(const e of u())e.sendMessage(a)}export async function staffChatFlow(e,t){const n=await i(e,{title:"Staff Chat",fields:[{key:"msg",type:"text",label:'Message to every online staff member\n§7Quicker: /sc "your message"'}]})
return n?y(e)?(n.msg&&sendStaffChat(e,n.msg),t?.()):void 0:t?.()}export function openChatInfo(e,t){return s(e,{title:"Mute & Chat Tools",body:"§c§lMute, chat filters and chat logs are not built yet.§r\n\n§7What you can do now: warn, freeze, kick or ban (Staff Menu > Online Players), talk to staff with §f/sc§7, and read every command players ran (Staff Menu > Logs).",buttons:[],back:t})}export async function openStaffSettings(e,t){if(!n(e))return
const o=await i(e,{title:"Staff Settings",fields:[{key:"reasons",type:"text",label:"Reason presets for warn, kick and ban (comma separated)",value:d("staffReasons").join(", ")},{key:"ban",type:"text",label:"Ban screen. | = new line.\n§7{reason} {left} {by} {date} {server}",value:d("staffBanScreen")},{key:"kick",type:"text",label:"Kick screen. | = new line.\n§7{reason} {by} {server}",value:d("staffKickScreen")},{key:"warnLimit",type:"slider",label:"Every Nth warning bans automatically (0 = never)",min:0,max:10,value:d("staffWarnLimit")},{key:"warnBan",type:"text",label:"Length of that automatic ban (1d, 12h, 7d, perm...)",value:d("staffWarnBan")},{key:"cooldown",type:"slider",label:"Seconds between two reports from one player",min:0,max:600,step:10,value:d("staffReportCooldown")},{key:"logSize",type:"slider",label:"Entries kept per log",min:50,max:1e3,step:50,value:d("staffLogSize")}]})
if(!o)return t()
if(!n(e))return
const s=o.reasons.split(",").map(e=>e.trim()).filter(Boolean)
if(!s.length||!o.ban||!o.kick)return r(e,"The reasons and both screens need some text. Nothing was saved."),t()
if(!Number.isFinite(p(o.warnBan)))return r(e,`"${o.warnBan}" is not a length. Try 1d, 12h, 7d or perm. Nothing was saved.`),t()
const f={staffReasons:s,staffBanScreen:o.ban,staffKickScreen:o.kick,staffWarnLimit:o.warnLimit,staffWarnBan:o.warnBan,staffReportCooldown:o.cooldown,staffLogSize:o.logSize}
for(const[e,t]of Object.entries(f))JSON.stringify(t)!==JSON.stringify(d(e))&&a(e,t)
return T("mod",e.name,"changed the staff settings"),l(e,"Staff settings saved."),t()}