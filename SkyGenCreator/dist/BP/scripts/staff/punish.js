import{world as e}from"@minecraft/server"
import{Store as n}from"../core/db.js"
import{warnThrottled as t}from"../core/events.js"
import{setSetting as a,settings as r}from"../core/settings.js"
import{template as o}from"../core/util.js"
import{fmtDate as i,fmtLeft as s,fmtSeconds as c,isStaff as f,notifyStaff as d,onlineById as u,onlineByName as m,opt as l,parseDuration as p,STAFF_PREFIX as g}from"./config.js"
import{addLog as $}from"./logs.js"
import{bumpBans as b}from"./players.js"
const y=new n("staff_bans",()=>({})),k=new n("staff_warns",()=>({})),w=new n("staff_notes",()=>({})),x=new Map
function v(e,n){const t=String(e??"").split("|").join("\n")
return o(t,{server:r().serverName,...n})}export function kickPlayer(n,a){const r=String(n.name).replace(/"/g,""),o=String(a).replace(/"/g,"'").replace(/\r/g,"")
try{return e.getDimension("minecraft:overworld").runCommand(`kick "${r}" ${o}`).successCount>0}catch(e){return t(`staff.kick ${r}`,e),!1}}const h="The game refused the kick. The host of a locally hosted world cannot be kicked."
export function kickFor(e,n,t){const a=kickPlayer(e,v(l("staffKickScreen"),{reason:n,by:t}))
return $("mod",t,`kicked ${e.name}: ${n}${a?"":" (refused by the game)"}`),a}function S(e){return`name:${String(e).trim().toLowerCase()}`}export function banScreen(e){return v(l("staffBanScreen"),{reason:e.r,left:s(e.until),by:e.by,date:i(e.at)})}export function banPlayer(e,{seconds:n,reason:t,byName:a}){const r=Date.now(),o={id:e.id,n:e.name,r:t,by:a,at:r,until:n>0?r+1e3*n:0}
delete y.data[S(e.name)],y.data[e.id??S(e.name)]=o,y.save(),e.id&&b(e.id),$("mod",a,`banned ${e.name} (${c(n)}): ${t}`),d(`§f${a}§7 banned §f${e.name}§7 (${c(n)}): §f${t}`)
const i=e.id?u(e.id):m(e.name)
return{rec:o,kicked:i?M(i,banScreen(o)):void 0}}function j(e){const n=y.data[e]
delete y.data[e],y.save(),$("mod","system",`ban on ${n.n} expired`)}export function activeBan(e){const n=y.data
let t=n[e.id]?e.id:void 0
const a=S(e.name)
if(!t&&n[a]&&(n[e.id]={...n[a],id:e.id},delete n[a],y.save(),t=e.id),!t)return
const r=n[t]
if(!(r.until&&r.until<=Date.now()))return r
j(t)}export function banOf(e){const n=e?y.data[e]:void 0
return n&&(!n.until||n.until>Date.now())?n:void 0}export function listBans(){return expireBans(),Object.entries(y.data).map(([e,n])=>({key:e,...n})).sort((e,n)=>n.at-e.at)}export function expireBans(){const e=Date.now()
for(const[n,t]of Object.entries(y.data))t.until&&t.until<=e&&j(n)}export function unban(e,n){const t=y.data,a=String(e).trim().toLowerCase(),r=t[e]?e:Object.keys(t).find(e=>t[e].n.toLowerCase()===a)
if(!r)return
const o=t[r]
return delete t[r],y.save(),$("mod",n,`unbanned ${o.n}`),d(`§f${n}§7 unbanned §f${o.n}`),o}export function warningsOf(e){return k.data[e]??[]}export function warnPlayer(e,n,t){const a=k.data[e.id]??=[],r=u(e.id)
a.push({r:n,by:t,t:Date.now(),seen:!!r}),k.save(),r?.sendMessage(`${g}§c§lWARNING§r§7 from §f${t}§7: §f${n}\n§7You now have §f${a.length}§7 warning(s).`),$("mod",t,`warned ${e.name}: ${n}`)
const o=Math.floor(Number(l("staffWarnLimit"))||0)
if(o>0&&a.length%o===0){const t=p(l("staffWarnBan")),r=banPlayer(e,{seconds:Number.isFinite(t)?t:86400,reason:`${a.length} warnings (latest: ${n})`,byName:"auto (warnings)"})
return{count:a.length,ban:r}}return{count:a.length,ban:void 0}}export function removeWarning(e,n){const t=k.data[e]
return!!t?.[n]&&(t.splice(n,1),t.length||delete k.data[e],k.save(),!0)}export function clearWarnings(e){delete k.data[e],k.save()}export function notesOf(e){return w.data[e]??[]}export function addNote(e,n,t){(w.data[e]??=[]).push({x:String(n).slice(0,200),by:t,t:Date.now()}),w.save()}export function removeNote(e,n){const t=w.data[e]
return!!t?.[n]&&(t.splice(n,1),t.length||delete w.data[e],w.save(),!0)}export function maintenanceOn(){return!0===l("staffMaintenance")}export function maintenanceScreen(){return v(l("staffMaintenanceMsg"),{})}export function setMaintenance(n,t){a("staffMaintenance",!!n),e.sendMessage(n?`${g}§e§lMaintenance mode is ON§r§e - only staff can join until it is turned off.`:`${g}§aMaintenance mode is off - everyone can join again.`),$("mod",t,"turned maintenance "+(n?"on":"off"))
let r=0
if(n)for(const n of e.getAllPlayers())!f(n)&&M(n,maintenanceScreen())&&r++
return r}function M(e,n){const t=(x.get(e.id)??0)+1
if(x.set(e.id,t),t>3)return!1
const a=kickPlayer(e,n)
return a||3!==t||d(`§c${e.name} could not be kicked after ${t} tries. ${h}`,"note.bass"),a}export function enforce(e){const n=activeBan(e)
return n?(x.has(e.id)||$("mod","system",`kicked banned player ${e.name} on join`),M(e,banScreen(n)),!0):!(!maintenanceOn()||f(e)||(x.has(e.id)||$("mod","system",`kicked ${e.name} (maintenance)`),M(e,maintenanceScreen()),0))}export function gateOnJoin(e){return!!enforce(e)||(function(e){const n=k.data[e.id],t=n?.filter(e=>!e.seen)??[]
if(t.length){for(const n of t)e.sendMessage(`${g}§c§lWARNING§r§7 (while you were away) from §f${n.by}§7: §f${n.r}`),n.seen=!0
e.sendMessage(`${g}§7You have §f${n.length}§7 warning(s).`),k.save()}}(e),!1)}export function gateSweep(){for(const n of e.getAllPlayers())enforce(n)}export function forgetKickTries(e){x.delete(e)}export{h as REFUSED}
