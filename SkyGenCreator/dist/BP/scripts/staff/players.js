import{world as t}from"@minecraft/server"
import{Store as o}from"../core/db.js"
import{warnThrottled as n}from"../core/events.js"
import{getMoney as e}from"../core/money.js"
import{isAdmin as r}from"../core/perm.js"
import{getStat as a}from"../core/stats.js"
import{DIM_IDS as i,dimIndex as s}from"../core/util.js"
import{getRank as c}from"../eco/ranks.js"
import{isStaff as f,onlineById as l,onlineByName as m}from"./config.js"
const d=new o("staff_players",()=>({})),u=["Overworld","Nether","End"]
export function rankName(t){try{return c(t).name}catch(t){return void n("staff.rank",t)}}export function touchPlayer(o,n){const r=Date.now(),i=d.data,c=i[o.id]??={n:o.name,first:r,last:r,pt:0,joins:0,bans:0}
c.n=o.name,c.last=r
const l=o.location
return c.loc=[s(o.dimension),Math.floor(l.x),Math.floor(l.y),Math.floor(l.z)],c.bal=e(o),c.staff=f(o),"leave"!==n&&(c.pt=a(o,"playtime"),c.rank=rankName(o)),"join"===n&&(c.joins=(c.joins??0)+1),d.save(),"join"===n&&function(){const o=Object.keys(d.data)
if(o.length<=4e3)return
const n=new Set(t.getAllPlayers().map(t=>t.id)),e=o.filter(t=>!n.has(t)).sort((t,o)=>d.data[t].last-d.data[o].last)
for(const t of e.slice(0,o.length-4e3))delete d.data[t]
d.save()}(),c}export function refreshOnline(){for(const o of t.getAllPlayers())touchPlayer(o)}export function getKnown(t){const o=t?d.data[t]:void 0
return o?{id:t,...o}:void 0}export function knownCount(){return Object.keys(d.data).length}export function findKnownByName(t){const o=String(t??"").trim().toLowerCase()
let n
for(const[t,e]of Object.entries(d.data))e.n.toLowerCase()===o&&(!n||e.last>n.last)&&(n={id:t,...e})
return n}export function searchKnown(t,o=30){const n=String(t??"").trim().toLowerCase()
if(!n)return[]
const e=t=>t===n?0:t.startsWith(n)?1:2
return Object.entries(d.data).filter(([,t])=>t.n.toLowerCase().includes(n)).map(([t,o])=>({id:t,...o})).sort((t,o)=>e(t.n.toLowerCase())-e(o.n.toLowerCase())||o.last-t.last).slice(0,o)}export function bumpBans(t){const o=d.data[t]
o&&(o.bans=(o.bans??0)+1,d.save())}export function resolveName(t){const o=m(t)
if(o)return{id:o.id,name:o.name,known:!0}
const n=findKnownByName(t)
return n?{id:n.id,name:n.n,known:!0}:{id:void 0,name:String(t).trim(),known:!1}}export function protectionError(t,o){if(t&&o.id&&t.id===o.id)return"You cannot do that to yourself."
if(!t||r(t))return
const n=o.id?l(o.id):m(o.name)
return(n?f(n):o.id&&d.data[o.id]?.staff)?"Only an admin can do that to a staff member.":void 0}export function locText(t){return t?`${u[t[0]]??"?"} ${t[1]}, ${t[2]}, ${t[3]}`:"unknown"}export function locDimension(o){return t.getDimension(i[o?.[0]]??i[0])}export function locOf(t){const o=t.location
return[s(t.dimension),Math.floor(o.x),Math.floor(o.y),Math.floor(o.z)]}