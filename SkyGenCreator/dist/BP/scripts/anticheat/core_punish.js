import{system as e,world as n}from"@minecraft/server"
import{warnThrottled as t}from"../core/events.js"
import{addLog as a}from"../staff/logs.js"
import{banPlayer as r,kickFor as o}from"../staff/punish.js"
import{checkCfg as i,isChecked as s,resetVl as c}from"./core.js"
import{tellStaff as m}from"./core_log.js"
export const BY="Anti-Cheat"
const f=new Set,d=/["\\]|[\u0000-\u001f\u007f]/
export function kickByNameIsSafe(e){const t=String(e.name)
if(d.test(t))return!1
const a=t.toLowerCase()
return!n.getAllPlayers().some(n=>n.id!==e.id&&String(n.name).replace(/"/g,"").toLowerCase()===a)}export function punishLater(n,d){const u=`${n.id}|${d.id}`
f.has(u)||(f.add(u),e.run(()=>{f.delete(u)
try{!function(e,n){if(!e.isValid||!s(e,n.id))return
const t=i(n.id)
if("kick"!==t.punish&&"ban"!==t.punish)return
const f=`${BY}: ${n.name}`,d=e.name,u="ban"===t.punish?"temp banned":"kicked"
if(c(e,n.id),!kickByNameIsSafe(e))return m(`§c[AC]§r ${d} §7reached VL ${t.punishAt} on §f${n.name}§7 but was not ${u}: a kick by that name could hit another player. Check them by hand.`),void a("ac",d,`not ${u} for ${n.name}: the name could match another player`)
if("kick"===t.punish){const t=o(e,f,BY)
m(`§c[AC]§r ${d} §7was kicked for §f${n.name}${t?"":" §7(the game refused)"}`)}else{const a=Math.max(1,Math.floor(t.banMinutes))
r({id:e.id,name:d},{seconds:60*a,reason:f,byName:BY}),m(`§c[AC]§r ${d} §7was banned for ${a} min §7(§f${n.name}§7)`)}a("ac",d,`${u} for ${n.name}`)}(n,d)}catch(e){t(`ac.punish ${d.id}`,e)}}))}