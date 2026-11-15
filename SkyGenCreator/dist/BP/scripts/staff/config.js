import{world as e}from"@minecraft/server"
import{isAdmin as t,requireAdmin as n}from"../core/perm.js"
import{settings as r}from"../core/settings.js"
import{PREFIX as o,sound as a}from"../core/ui.js"
import{duration as s}from"../core/util.js"
export const STAFF_PREFIX="§8[§cStaff§8]§r "
export const STAFF_DEFAULTS={modTag:"sgmod",staffReasons:["Cheating / hacking","Griefing","Stealing","Harassment","Spamming","Bad language","Inappropriate build or name","Scamming","Exploiting a bug"],staffBanScreen:"§c§lYou are banned from {server}§r|§7Reason: §f{reason}|§7Time left: §f{left}|§7Banned by §f{by}§7 on §f{date}",staffKickScreen:"§c§lYou were kicked from {server}§r|§7Reason: §f{reason}|§7By: §f{by}",staffMaintenance:!1,staffMaintenanceMsg:"§e§l{server}§r§e is under maintenance.|§7Only staff can join right now - please try again later.",staffWarnLimit:3,staffWarnBan:"1d",staffReportCooldown:120,staffLogSize:300}
export function opt(e){const t=r()[e]
return void 0===t?STAFF_DEFAULTS[e]:t}export function isStaff(e){return!!e?.isValid&&(t(e)||e.hasTag(String(opt("modTag"))))}export function requireStaff(e){if(isStaff(e))return!0
try{e?.sendMessage(`${o}§cThat is a staff tool and you are not staff.`)}catch{}return!1}export function staffAct(e,t){return(...n)=>requireStaff(e)?t(...n):void 0}export function adminAct(e,t){return(...r)=>n(e)?t(...r):void 0}export function roleText(e){return t(e)?"§cadmin":isStaff(e)?"§6moderator":"§7player"}export const VANISH_FLAG="sg:vanish"
export function isVanished(e){return!0===e.getDynamicProperty("sg:vanish")}export function visiblePlayers(){return e.getAllPlayers().filter(e=>!isVanished(e))}export function onlineStaff(){return e.getAllPlayers().filter(isStaff)}export function onlineById(t){if(t)return e.getAllPlayers().find(e=>e.id===t)}export function onlineByName(t){const n=String(t??"").toLowerCase()
return e.getAllPlayers().find(e=>e.name.toLowerCase()===n)}export function notifyStaff(e,t="note.pling"){for(const n of onlineStaff())n.sendMessage(`${STAFF_PREFIX}§7${e}`),a(n,t)}const i={s:1,m:60,h:3600,d:86400,w:604800,mo:2592e3,y:31536e3},f=/(\d+(?:\.\d+)?)\s*(months?|mo|years?|yrs?|y|weeks?|wks?|w|days?|d|hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)/g
export function parseDuration(e){const t=String(e??"").trim().toLowerCase()
if(/^(perm|permanent|forever|0)$/.test(t))return 0
let n=0,r=""
for(const e of t.matchAll(f)){const t=e[2].startsWith("mo")?"mo":e[2][0]
n+=parseFloat(e[1])*i[t],r+=e[0]}return n>0&&r.replace(/\s/g,"")===t.replace(/\s/g,"")?Math.round(n):NaN}export function fmtSeconds(e){return e>0?s(e):"permanent"}export function fmtLeft(e){return e?s(Math.max(0,Math.ceil((e-Date.now())/1e3))):"permanent"}export function fmtDate(e){return new Date(e).toISOString().slice(0,16).replace("T"," ")+" UTC"}export function ago(e){return`${s(Math.max(0,(Date.now()-e)/1e3))} ago`}