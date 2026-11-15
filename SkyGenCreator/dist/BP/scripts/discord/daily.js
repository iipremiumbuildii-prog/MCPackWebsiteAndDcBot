import{system as e,world as t}from"@minecraft/server"
import{getPlayerData as r,setPlayerData as i}from"../core/db.js"
import{warnThrottled as o}from"../core/events.js"
import{sound as n}from"../core/ui.js"
import{commas as a}from"../core/util.js"
import{getCrate as l,keyName as d,listCrates as s,plainName as y}from"../crates/store.js"
import{now as c}from"./bridge.js"
import{dset as f}from"./config.js"
import{JOIN_DELAY_TICKS as u}from"./deliver.js"
import{giveKeysKept as p}from"./give.js"
import{linkOf as m}from"./links.js"
export const DAILY_DATA="discordDaily"
export const DAILY_KEYS_MAX=10
const D=new Map,k=e=>String(e).padStart(2,"0")
export function today(e=c()){const t=new Date(e)
return`${t.getFullYear()}-${k(t.getMonth()+1)}-${k(t.getDate())}`}export function dailyCrate(){const e=f().dailyCrate,t=e?l(e):void 0
if(t)return t
const r=s()
return r.find(e=>y(e).toLowerCase().includes("daily"))??r[0]}export function dailyKeyCount(){const e=Math.floor(Number(f().dailyKeys))
return Number.isFinite(e)?Math.min(10,Math.max(1,e)):1}export function dailyActive(){return!0===f().dailyKey&&!!dailyCrate()}export function dailyStatusLine(){if(!0!==f().dailyKey)return"§7Daily key for linked players: §coff"
const e=dailyCrate()
return e?`§7Daily key for linked players: §aon§7 - §f${a(dailyKeyCount())}x ${d(e)}§7 a day`:"§7Daily key for linked players: §eidle§7 - there are no crates yet (Admin > Rewards & Events > Crates)"}export function lastDaily(e){const t=r(e,DAILY_DATA,"")
return"string"==typeof t?t:""}export function claimDaily(e){if(!e?.isValid)return{ok:!1,why:"gone"}
if(!0!==f().dailyKey)return{ok:!1,why:"off"}
if(!m(e.id))return{ok:!1,why:"unlinked"}
const t=dailyCrate()
if(!t)return{ok:!1,why:"no crate"}
const r=today()
if(lastDaily(e)===r)return{ok:!1,why:"claimed"}
i(e,DAILY_DATA,r)
const l=dailyKeyCount(),s=p(e,t,l),y=`${a(l)}x ${d(t)}`
try{e.sendMessage(`§b[Discord]§r §7Daily Discord reward: §f${y}§7 - thanks for linking!`),s>0&&e.sendMessage(`§e${a(s)} key${1===s?"":"s"} didn't fit and dropped at your feet (inventory full) - pick them up!`),n(e,"random.levelup")}catch(e){o("discord.daily.tell",e)}return{ok:!0,what:y,dropped:s}}export function dailySoon(t){D.set(t.id,e.currentTick),e.runTimeout(()=>{D.delete(t.id)
try{claimDaily(t)}catch(e){o("discord.daily",e)}},u+5)}export function sweepDaily(){if(!0!==f().dailyKey)return
const r=e.currentTick
for(const e of t.getAllPlayers())r-(D.get(e.id)??-1/0)<=u+5||claimDaily(e)}export function forgetDaily(e){i(e,DAILY_DATA,void 0)}