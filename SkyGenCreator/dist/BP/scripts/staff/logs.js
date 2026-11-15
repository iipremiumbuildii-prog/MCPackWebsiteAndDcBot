import{system as t,world as e}from"@minecraft/server"
import{Store as n}from"../core/db.js"
import{every as o}from"../core/events.js"
import{clamp as r,DIM_IDS as i}from"../core/util.js"
import{isVanished as s,opt as a}from"./config.js"
const m={join:new n("staff_log_join",()=>[]),cmd:new n("staff_log_cmd",()=>[]),mod:new n("staff_log_mod",()=>[]),ac:new n("staff_log_ac",()=>[])}
export const LOG_KINDS=["join","cmd","mod","ac"]
export const LOG_NAMES={join:"Join / Leave",cmd:"Commands",mod:"Staff Actions",ac:"Anti-Cheat"}
export function addLog(t,e,n){const o=m[t],i=o.data
i.push({t:Date.now(),n:String(e??"?"),x:String(n??"").slice(0,180)})
const s=r(Math.floor(Number(a("staffLogSize"))||300),50,2e3)
i.length>s&&i.splice(0,i.length-s),o.save()}export function readLog(t,e){const n="all"===t?LOG_KINDS:[t],o=String(e??"").trim().toLowerCase(),r=[]
for(const t of n)for(const e of m[t].data)(!o||e.n.toLowerCase().includes(o)||e.x.toLowerCase().includes(o))&&r.push({...e,k:t})
return r.sort((t,e)=>e.t-t.t)}function f(t){if(void 0===t)return""
if(Array.isArray(t))return t.map(t=>t?.name??String(t)).join(",")
if(t&&"object"==typeof t){if("string"==typeof t.id)return t.id
if("x"in t&&"y"in t&&"z"in t)return`${Math.floor(t.x)} ${Math.floor(t.y)} ${Math.floor(t.z)}`}const e=String(t)
return/\s/.test(e)?`"${e}"`:e}export function logCommand({name:t,player:e,origin:n,args:o}){addLog("cmd",e?.name??`(${n?.sourceType??"server"})`,`/${t} ${(o??[]).map(f).join(" ")}`.trim())}const c=[]
let l=Date.now()
export function initStatus(){l=Date.now(),o(20,"staff.tps",()=>{c.push([t.currentTick,Date.now()]),c.length>16&&c.shift()})}export function measureTps(){if(c.length<2)return 20
const[t,e]=c[0],[n,o]=c[c.length-1],i=(o-e)/1e3
return i<=0?20:r((n-t)/i,0,20)}const p={"minecraft:overworld":"Overworld","minecraft:nether":"Nether","minecraft:the_end":"End"}
export function serverStatus(){const n=e.getAllPlayers(),o=i.map(t=>{const o=e.getDimension(t),r=o.getEntities().length,i=o.getEntities({type:"minecraft:item"}).length,s=o.getEntities({families:["mob"],excludeTypes:["minecraft:player"]}).length,a=n.filter(e=>e.dimension.id===t).length
return{name:p[t],items:i,mobs:s,other:Math.max(0,r-i-s-a)}})
return{tps:measureTps(),online:n.length,vanished:n.filter(s).length,uptime:Math.floor((Date.now()-l)/1e3),dims:o,tick:t.currentTick,bytes:e.getDynamicPropertyTotalByteCount()}}export function statusLines(t){const e=t.tps>=18?"§a":t.tps>=14?"§e":"§c",n=t.uptime>=60?`${Math.floor(t.uptime/3600)}h ${Math.floor(t.uptime%3600/60)}m`:`${t.uptime}s`
return[`§7TPS: ${e}${t.tps.toFixed(1)}§7 / 20`,`§7Players online: §f${t.online}§7 (${t.vanished} vanished)`,`§7Uptime: §f${n}§7 (since the scripts started)`,...t.dims.map(t=>`§7${t.name}: §f${t.items}§7 items, §f${t.mobs}§7 mobs, §f${t.other}§7 other`),`§7Saved pack data: §f${Math.round(t.bytes/1024)} KB`]}