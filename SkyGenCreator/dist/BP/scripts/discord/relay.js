import{system as t,world as e}from"@minecraft/server"
import{warnThrottled as n}from"../core/events.js"
import{isVanished as r}from"../staff/config.js"
import{measureTps as o}from"../staff/logs.js"
import{listBans as a}from"../staff/punish.js"
import{linkState as i,now as s,sendEvent as c}from"./bridge.js"
import{dset as f}from"./config.js"
import{asciiJson as u}from"./frames.js"
import{botHeardName as p,botNameStale as d}from"./links.js"
import{BOT_BAN_MAX_SECONDS as m,forDiscord as l}from"./protocol.js"
export const CHAT_BURST=5
export const CHAT_WINDOW_MS=1e4
export const STATUS_NAMES_MAX=400
let h=()=>0,y=()=>{}
const b=new Map,g=new Map
export function watchMutes(){import("../anticheat/chat.js").then(t=>{"function"==typeof t.muteLeft&&(h=t.muteLeft),"function"==typeof t.chatVerdict&&(y=t.chatVerdict)}).catch(()=>{})}export function relayChat(t,e){if(!f().chatToDiscord||!i().present)return!1
if(!t?.isValid||r(t))return!1
let o=e
try{const n=y(t,e)
if(!0===n||h(t)>0)return!1
"string"==typeof n&&(o=n)}catch(t){n("discord.mute",t)}const a=l(o)
return!(!a||!function(t,e){const n=s(),r=(b.get(t.id)??[]).filter(t=>n-t<1e4)
if(b.set(t.id,r),r.length>=5)return!1
const o=g.get(t.id)
return!(o&&o.text===e&&n-o.at<1e4||(r.push(n),g.set(t.id,{text:e,at:n}),0))}(t,a))&&c("chat",{name:t.name,text:a})}function x(e){if(e.targets)return
const{sender:n,message:r}=e
t.run(()=>relayChat(n,r))}export function watchChat(){const t=e.beforeEvents.chatSend
t&&t.subscribe(x),e.afterEvents.playerLeave.subscribe(t=>{b.delete(t.playerId),g.delete(t.playerId)})}export function announceJoin(t){if(r(t))return!1
const e=!0===f().joinLeave
if(!e&&!d(t))return!1
const n=c("join",{name:t.name,playerId:t.id,...e?{}:{quiet:!0}})
return n&&p(t.id,t.name),n}export function watchLeaves(){e.beforeEvents.playerLeave.subscribe(e=>{const n=e.player,o={name:n.name,playerId:n.id,hidden:r(n)}
t.run(()=>{f().joinLeave&&!o.hidden&&c("leave",{name:o.name,playerId:o.playerId})})})}export function sendStatus(){if(!i().present)return!1
const t=e.getAllPlayers().filter(t=>!r(t)).map(t=>t.name),n=[]
let a=0
for(const e of t.slice(0,400)){if(a+=u(e).length+1,a>14e3)break
n.push(e)}const s=Math.round(10*o())/10
return c("status",{online:n,count:t.length,tps:s})}let j
const v=t=>`${String(t.n).toLowerCase()}|${t.at}`
export function syncBans(t=!0){let e
try{e=a()}catch(t){return void n("discord.bans",t)}const r=new Map(e.map(t=>[v(t),{n:t.n,id:t.id,by:t.by,r:t.r,at:t.at,until:t.until}]))
if(j&&t&&f().banLog){for(const[t,e]of r){if(j.has(t)||String(e.by).startsWith("Discord"))continue
const n=e.until?Math.min(m,Math.max(1,Math.round((e.until-e.at)/1e3))):0
c("ban",{name:e.n,playerId:e.id,by:e.by,reason:l(e.r,200),seconds:n},{keep:!0})}for(const[t,e]of j){if(r.has(t))continue
const n=!!e.until&&e.until<=Date.now()
c("unban",{name:e.n,playerId:e.id,expired:n},{keep:!0})}}j=r}