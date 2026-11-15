import{world as e}from"@minecraft/server"
import{Store as n}from"../core/db.js"
import{err as t,info as o,ok as r}from"../core/ui.js"
import{getKnown as i}from"../staff/players.js"
import{linkState as a,now as s,sendEvent as c}from"./bridge.js"
import{normaliseCode as d}from"./protocol.js"
export const LINK_GAP_MS=5e3
export const LINK_TRIES=5
export const LINK_WINDOW_MS=6e5
export const LINK_TIMEOUT_MS=3e4
export const NOT_SET_UP="Discord link isn't set up on this server."
export const NOT_YOU="§7Not your Discord account? Unlink it now: menu > Money & Ranks > Link Discord (or /link)."
const u=new n("discord_links",()=>({})),l=new Map,p=new Map
export function linkOf(e){const n=e?u.data[e]:void 0
return n?{id:e,...n}:void 0}export function listLinks(){return Object.entries(u.data).map(([e,n])=>({id:e,...n})).sort((e,n)=>String(e.n).localeCompare(String(n.n)))}export function linkCount(){return Object.keys(u.data).length}export function waitingFor(e){return l.get(e)}function f(n){return e.getAllPlayers().find(e=>e.id===n)}function m(e){return f(e)?.name??i(e)?.n??u.data[e]?.n??"?"}export function requestLink(e,n){const r=n=>(t(e,n),!1),i=a()
if(!i.present)return r(NOT_SET_UP)
if(!i.ok)return r("The Discord bot can't be reached right now. Try again in a few minutes.")
const u=d(n)
if(!u)return r("That isn't a link code. Codes are 6 letters and numbers - use /connect on Discord to get one.")
const f=l.get(e.id)
if(f&&s()-f.at<3e4)return r("Still checking your last code - one moment.")
const m=function(e){const n=s(),t=(p.get(e)??[]).filter(e=>n-e<6e5)
return p.set(e,t),t.length&&n-t[t.length-1]<5e3?"Wait a few seconds before trying again.":t.length>=5?"Too many tries. Wait a few minutes, then get a new code with /connect on Discord.":void t.push(n)}(e.id)
return m?r(m):(l.set(e.id,{code:u,at:s(),name:e.name}),c("link.request",{code:u,playerId:e.id,name:e.name},{keep:!0}),o(e,`Checking code §f${u}§7 with Discord...`),!0)}export function expireRequests(){const e=s()
for(const[n,o]of l){if(e-o.at<3e4)continue
l.delete(n)
const r=f(n)
r&&t(r,"Discord didn't answer in time. Try /link again in a minute.")}}export function onLinkResult(e){const n=l.get(e.playerId),o=n&&n.code===e.code
o&&l.delete(e.playerId)
const i=f(e.playerId)
if(!e.ok){const n=function(e){const n=String(e??"").trim()
return n?/[.!?]$/.test(n)?n:`${n}.`:"That code is wrong or has expired. Get a new code with /connect on Discord."}(e.error)
return i&&t(i,`Linking didn't work. ${n}`),{ok:!0,status:"done",detail:`not linked (${n})${i?"":" - player offline"}`}}const a=e.discordTag||"a Discord user"
return u.data[e.playerId]={n:m(e.playerId),tag:a,at:s(),bn:o&&n.name||m(e.playerId)},u.flush(),i&&(r(i,`Linked! Your account is connected to Discord as §f${a}§a.`),i.sendMessage(NOT_YOU)),{ok:!0,status:"done",detail:`linked ${m(e.playerId)} to ${a}`}}export function removeLink(e,n,t=!0){const o=u.data[e]
return!!o&&(delete u.data[e],u.flush(),t&&c("unlink",{playerId:e,name:o.n,by:String(n??"game")},{keep:!0}),!0)}export function onUnlink(e){const n=removeLink(e.playerId,e.by,!1)
l.delete(e.playerId)
const t=f(e.playerId)
return n&&t&&o(t,"Your Discord link was removed."),{ok:!0,status:"done",detail:n?"unlinked":"was not linked here"}}export function refreshLinkName(e){const n=u.data[e.id]
n&&n.n!==e.name&&(n.bn??=n.n,n.n=e.name,u.save())}export function botNameStale(e){const n=u.data[e.id]
return!!n&&(n.bn??n.n)!==e.name}export function botHeardName(e,n){const t=u.data[e]
t&&t.bn!==n&&(t.bn=n,u.save())}export function dropLink(e,n){return l.delete(e),p.delete(e),removeLink(e,n,!0)}