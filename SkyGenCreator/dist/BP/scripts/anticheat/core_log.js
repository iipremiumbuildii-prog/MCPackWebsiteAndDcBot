import{system as t,world as e}from"@minecraft/server"
import{Store as r}from"../core/db.js"
import{warnThrottled as n}from"../core/events.js"
import{isStaff as a}from"../staff/config.js"
import{addLog as o}from"../staff/logs.js"
import{acCfg as c,alertsOn as i,getCheck as s}from"./core.js"
export const LOG_CAP=200
const f=new r("anticheat_log",()=>[]),l=new Map
export function startRecorder(){f.data}function m(){const t=f.data
return Array.isArray(t)?t:f.data=[]}export function recordFlag(e,r,a,i){const s=c(),p=`${e.id}|${r.id}`,d=t.currentTick,g=20*Math.max(0,s.alertCooldownSec),u=l.get(p)
if(u&&g>0&&d-u.tick<g)return u.entry.k=(u.entry.k??1)+1,u.entry.v=i,u.entry.d=a,u.entry.t=Date.now(),s.logFlags&&f.save(),!1
const y={t:Date.now(),n:String(e.name),p:e.id,c:r.id,d:a,v:i,k:1}
if(function(t,e){if(!(l.size<400))for(const[r,n]of l)t-n.tick>=e&&l.delete(r)}(d,g),l.set(p,{tick:d,entry:y}),s.logFlags){const e=m()
e.push(y),e.length>200&&e.splice(0,e.length-200),f.save()
const c=`failed ${r.name}${a?` (${a})`:""} VL ${i}`
t.run(()=>{try{o("ac",y.n,c)}catch(t){n("ac.log",t)}})}return!0}export function alertLine(t,e,r,n){return`§c[AC]§r ${String(t).replace(/§[\s\S]?/g,"")} §7failed §f${e.name}§7${r?` (${r})`:""} §8VL ${n}`}export function tellStaff(r){c().alerts&&t.run(()=>{try{for(const t of e.getAllPlayers())a(t)&&i(t)&&t.sendMessage(r)}catch(t){n("ac.alert",t)}})}export function notifyFlag(t,e,r,n){tellStaff(alertLine(t.name,e,r,n))}export function recentFlags(t=20){return m().slice(-Math.max(0,t)).reverse().map(t=>({...t,name:s(t.c)?.name??t.c}))}export function flagsOf(t,e=20){return m().filter(e=>e.p===t).slice(-Math.max(0,e)).reverse().map(t=>({...t,name:s(t.c)?.name??t.c}))}export function clearFlags(t){if(void 0===t)return f.data=[],void l.clear()
f.data=m().filter(e=>e.p!==t)
for(const e of l.keys())e.startsWith(`${t}|`)&&l.delete(e)}