import{system as e,world as n}from"@minecraft/server"
import{getPlayerData as o,setPlayerData as t,Store as s}from"../core/db.js"
import{isAdmin as a,requireAdmin as r}from"../core/perm.js"
import{runRewardCommand as i}from"../core/rewards.js"
import{getStat as l}from"../core/stats.js"
import{clip as d,confirm as m,err as c,info as f,menu as u,modal as p,ok as y,sound as v}from"../core/ui.js"
import{commas as b}from"../core/util.js"
import{fill as g,oneLine as j}from"./common.js"
export const JOIN_DEFAULTS={enabled:!0,first:"§e>> §f{player}§e joined {server}§e for the first time - welcome!",back:"§7>> Welcome back, §f{player}§7! §8(visit #{joins})",leave:"§8<< §7{player} left. §8({online} online)",motdOn:!0,motd:["§8--------------------","§7Welcome to {server}§7, §f{player}§7!","§7Open the menu with §f/menu§7.","§8--------------------"],soundOn:!1,sound:"random.levelup",commands:[]}
const h=new s("server_join",()=>({}))
export function joinCfg(){return{...JOIN_DEFAULTS,...h.data}}function O(e){Object.assign(h.data,e),h.save()}export function isFirstJoin(e){return!o(e,"srvseen",!1)&&l(e,"joins")<=1}export function initJoinLeave(){n.afterEvents.playerSpawn.subscribe(o=>{o.initialSpawn&&function(o){const s=joinCfg(),a=isFirstJoin(o)
t(o,"srvseen",!0)
const r={player:o.name,joins:b(Math.max(1,l(o,"joins")))}
if(!s.enabled)return
const d=j(a?s.first:s.back,400)
if(d&&n.sendMessage(g(d,r)),s.soundOn&&s.sound)for(const e of n.getAllPlayers())v(e,s.sound)
s.motdOn&&e.runTimeout(()=>{if(o.isValid)for(const e of s.motd??[])e&&o.sendMessage(g(e,r))},40),a&&s.commands?.length&&e.runTimeout(()=>{if(o.isValid)for(const e of s.commands)i(o,e)},20)}(o.player)}),n.afterEvents.playerLeave.subscribe(e=>{const o=joinCfg(),t=j(o.leave,400)
o.enabled&&t&&n.sendMessage(g(t,{player:e.playerName}))})}function w(e,n){const o=joinCfg().commands??[],t=()=>w(e,n)
return u(e,{title:"First-Join Commands",body:"§7Run once by the server for every brand-new player, a second after they arrive. §f{player}§7 becomes their quoted name. Tap a command to remove it.\n\n"+(o.length?o.map((e,n)=>`§f${n+1}. §7/${e}`).join("\n"):"§8None yet."),buttons:[{text:"§a+ Add command",run:()=>async function(e,n){const o=await p(e,{title:"Add First-Join Command",fields:[{key:"cmd",type:"text",label:"Command run by the server ({player} = the new player)",placeholder:"give {player} bread 16"}]})
if(!o||!o.cmd)return n()
if(!r(e))return
const t=[...joinCfg().commands??[]]
return t.length>=10?c(e,"At most 10 commands."):(t.push(j(o.cmd,256).replace(/^\//,"")),O({commands:t}),y(e,"Command added."),n())}(e,t)},...o.map((n,o)=>({text:d(`§c- §f/${n}`),run:async()=>{if(!await m(e,"Remove command",`/${n}`,"Remove"))return t()
if(!r(e))return
const s=[...joinCfg().commands??[]]
return s.splice(o,1),O({commands:s}),t()}}))],back:n})}export function openJoinAdmin(e,n){if(!a(e))return c(e,"Admins only.")
const o=joinCfg(),t=()=>openJoinAdmin(e,n)
return u(e,{title:"Join & Leave",body:`§7Messages: ${o.enabled?"§aon":"§coff"}§7 · MOTD: ${o.motdOn?"§aon":"§coff"}§7 · first-join commands: §f${o.commands?.length??0}\n\n§8Vanilla's own "joined the game" / "left the game" lines cannot be hidden by a script (the Script API has no way to), so these appear as well as vanilla's.`,buttons:[{text:"Messages & sound",run:()=>async function(e,n){const o=joinCfg(),t=await p(e,{title:"Join & Leave Messages",fields:[{key:"enabled",type:"toggle",label:"Send join / leave messages",value:o.enabled},{key:"first",type:"text",label:"First join ({player} {joins} {online} {server}; empty = none)",value:o.first},{key:"back",type:"text",label:"Returning player",value:o.back},{key:"leave",type:"text",label:"Farewell ({player} {online})",value:o.leave},{key:"soundOn",type:"toggle",label:"Play a sound to everyone when someone joins",value:o.soundOn},{key:"sound",type:"text",label:"Sound id",placeholder:"random.levelup",value:o.sound}]})
return t?r(e)?(O({enabled:!!t.enabled,first:j(t.first,400),back:j(t.back,400),leave:j(t.leave,400),soundOn:!!t.soundOn,sound:j(t.sound,64)||JOIN_DEFAULTS.sound}),y(e,"Join and leave messages saved."),n()):void 0:n()}(e,t)},{text:"Join MOTD",run:()=>async function(e,n){const o=joinCfg(),t=[{key:"motdOn",type:"toggle",label:"Show the MOTD to each player who joins (only they see it)",value:o.motdOn}]
for(let e=0;e<5;e++)t.push({key:`l${e}`,type:"text",label:`Line ${e+1} ({player} {online} {server}; empty = skipped)`,value:o.motd?.[e]??""})
const s=await p(e,{title:"Join MOTD",fields:t})
if(!s)return n()
if(!r(e))return
const a=[]
for(let e=0;e<5;e++)a.push(j(s[`l${e}`],200))
for(;a.length&&!a[a.length-1];)a.pop()
return O({motdOn:!!s.motdOn,motd:a}),y(e,"MOTD saved."),n()}(e,t)},{text:"First-join commands",run:()=>w(e,t)},{text:"Preview (only to me)",run:()=>(f(e,"Preview:"),function(e,n){const o=joinCfg(),t={player:e.name,joins:"7"}
e.sendMessage("§8--- preview (only you see this) ---"),o.first&&e.sendMessage(g(o.first,t)),o.back&&e.sendMessage(g(o.back,t)),o.leave&&e.sendMessage(g(o.leave,t))
for(const n of o.motd??[])n&&e.sendMessage(g(n,t))
return n()}(e,t))}],back:n})}