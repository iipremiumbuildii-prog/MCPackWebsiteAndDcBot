import{world as n}from"@minecraft/server"
import{keepCommandGive as e}from"../anticheat/items_permit.js"
import{warnThrottled as o}from"../core/events.js"
import{addLog as t}from"../staff/logs.js"
import{fmtLeft as r}from"../staff/config.js"
import{banPlayer as a,kickFor as s,REFUSED as i,unban as c}from"../staff/punish.js"
import{now as m,onCommand as d}from"./bridge.js"
import{dset as f}from"./config.js"
import{NEVER_JOINED as l,resolveTarget as u}from"./deliver.js"
import{onLinkResult as p,onUnlink as h}from"./links.js"
import{announcePackages as g}from"./packages.js"
import{cap as k,plain as $}from"./protocol.js"
import{syncBans as y}from"./relay.js"
export const STALE_MS=6e5
export const CHAT_IN_MAX=12
export const CHAT_IN_WINDOW_MS=6e3
const b=n=>({ok:!0,status:"done",detail:n}),w=n=>({ok:!1,status:"failed",detail:n}),j=n=>`Discord (${n.by})`
let D=[]
function v(n){if("number"!=typeof n.at)return
const e=m()-n.at
return e<=6e5?void 0:`not done: it was sent ${Math.round(e/6e4)} minutes ago, while the server was not connected - send it again if it is still wanted`}export function handleBan(n){const e=function(n){const e=u(n)
return e.name?{id:e.id,name:e.name,known:e.known}:void 0}(n.target)
if(!e)return w("no such player")
const{rec:o,kicked:t}=a(e,{seconds:n.seconds,reason:n.reason,byName:j(n)})
let s
return y(!1),s=void 0!==t?t?" and kicked":`, but ${i.toLowerCase()}`:e.known?" (offline - it applies when they join)":` (${e.name} ${l}; it applies if that name ever joins)`,b(`banned ${e.name} (${r(o.until)})${s}`)}export function handleUnban(n){const e=n.target,o=e.playerId&&c(e.playerId,j(n))||e.name&&c(e.name,j(n))
return y(!1),o?b(`unbanned ${o.n}`):w(`${e.name??e.playerId} is not banned`)}export function handleKick(n){const e=v(n)
if(e)return w(e)
const o=u(n.target)
return o.player?s(o.player,n.reason,j(n))?b(`kicked ${o.player.name}`):w(`${o.player.name}: ${i}`):w(`${o.name} is not online`)}export function handleConsole(o){if(!f().console)return w("console commands from Discord are turned off in game (Discord Link > Settings)")
const r=v(o)
if(r)return t("cmd",j(o),k(`/${o.command} (from Discord, NOT run: too old)`,180)),w(r)
t("cmd",j(o),k(`/${o.command} (from Discord)`,180)),console.warn(`[SkyGen] Discord console (${o.by}): /${o.command}`),e(o.command)
try{const e=n.getDimension("minecraft:overworld").runCommand(o.command),t=e?.successCount??0
return b(t>0?`ran: ${t} succeeded`:"ran, but it changed nothing (0 succeeded)")}catch(n){return w(`the game refused it: ${k($(n?.message??n),200)}`)}}export function handleChat(e){if(!f().chatToGame)return b("not shown: Discord chat in game is turned off")
const t=m()
if(D=D.filter(n=>t-n<6e3),D.length>=12)return b("not shown: too much Discord chat at once")
D.push(t)
try{n.sendMessage(`§9[Discord]§r §f${e.author}§7: §f${e.text}`)}catch(n){return o("discord.chat",n),w("could not be shown")}return b("shown in game")}d("mod.ban",handleBan),d("mod.unban",handleUnban),d("mod.kick",handleKick),d("console",handleConsole),d("chat",handleChat),d("link.result",p),d("unlink",h),d("packages.list",()=>b(`sent the list of ${g()} package(s)`))
