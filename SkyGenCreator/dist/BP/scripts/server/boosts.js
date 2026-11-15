import{world as e}from"@minecraft/server"
import{Store as t}from"../core/db.js"
import{every as n}from"../core/events.js"
import{addMoney as o,fmtMoney as r,withMoneyReason as a}from"../core/money.js"
import{duration as s,roundMoney as i,template as u}from"../core/util.js"
import{addSellMultiplierSource as c}from"../eco/sell.js"
import{setGenEventSource as d}from"../gens/levels.js"
import{clockParts as m,DAY_NAMES as f,now as v}from"./common.js"
export const EVENT_TYPES={drops:{name:"Double Drops",about:"hand-mined gens drop twice",def:2,fixed:!0},sell:{name:"Sell Boost",about:"every sale pays more",def:2,min:1.1,max:10},money:{name:"Money Rain",about:"everyone online is paid every minute",def:100,min:.01,max:1e9}}
export const EVENT_IDS=Object.keys(EVENT_TYPES)
export const EVENT_DEFAULTS={tz:0,startMsg:"§6§l[EVENT]§r §e{event}§7 is live for §f{minutes}m§7 - {about}!",endMsg:"§6§l[EVENT]§r §e{event}§7 has ended. Thanks for playing!"}
const l=new t("server_events",()=>({active:{},schedule:[],fired:{},cfg:{}}))
export function eventsData(){return l.data}export function evCfg(){return{...EVENT_DEFAULTS,...l.data.cfg??{}}}export function setEvCfg(e){l.data.cfg={...l.data.cfg??{},...e},l.save()}export function normalizeValue(e,t){const n=EVENT_TYPES[e]
if(!n)return
if(n.fixed)return n.def
const o=Number(t)
if(void 0===t||""===t||!Number.isFinite(o))return n.def
const r=Math.min(n.max,Math.max(n.min,o))
return"money"===e?i(r):Math.round(100*r)/100}export function describeEvent(e,t){const n=EVENT_TYPES[e]
return n?"money"===e?`${n.name} ${r(t)}/min`:n.fixed?n.name:`${n.name} x${t}`:e}export function eventValue(e){const t=l.data.active[e]
return t&&t.ends>v()?t.value:void 0}export function activeEvents(){const e=v()
return Object.entries(l.data.active).filter(([,t])=>t.ends>e).map(([t,n])=>({type:t,value:n.value,ends:n.ends,left:Math.ceil((n.ends-e)/1e3)})).sort((e,t)=>e.ends-t.ends)}function E(t,n,o,r){const a=EVENT_TYPES[n],s=u(t,{event:describeEvent(n,o),about:a.about,minutes:String(r),value:String(o)})
s&&e.sendMessage(s)}export function startEvent(e,t,n,o="admin"){if(!EVENT_TYPES[e])return{ok:!1,error:`Unknown event "${e}". Types: ${EVENT_IDS.join(", ")}.`}
const r=Math.floor(Number(t))
if(!Number.isFinite(r)||r<1||r>10080)return{ok:!1,error:"Minutes must be between 1 and 10080."}
const a=normalizeValue(e,n),s=v()
return l.data.active[e]={value:a,ends:s+6e4*r,paid:s,by:o},l.save(),E(evCfg().startMsg,e,a,r),{ok:!0,type:e,value:a,minutes:r}}export function stopEvent(e,t=!0){const n=l.data.active[e]
return!!n&&(delete l.data.active[e],l.save(),t&&E(evCfg().endMsg,e,n.value,0),!0)}export function tickEvents(){const t=v(),n=l.data,s=e=>!EVENT_TYPES[e]
if(Object.keys(n.active).some(s)||n.schedule.some(e=>s(e.type))){for(const e of Object.keys(n.active).filter(s))delete n.active[e]
n.schedule=n.schedule.filter(e=>!s(e.type)),l.save()}for(const[e,o]of Object.entries(n.active))o.ends<=t&&stopEvent(e,!0)
const i=n.active.money
var u
i&&t-(i.paid??t)>=6e4&&(i.paid=t,l.save(),u=i.value,a("event",()=>{for(const t of e.getAllPlayers())o(t,u),t.onScreenDisplay.setActionBar(`§a+${r(u)} §7(${EVENT_TYPES.money.name})`)})),function(e){const t=l.data,n=m(e,Number(evCfg().tz)||0),o=60*n.hour+n.minute
for(const e of t.schedule){if(!e.on||!EVENT_TYPES[e.type]||e.day!==n.day)continue
const r=o-(60*e.hour+(e.minute??0))
r<0||r>=e.minutes||t.fired[e.id]!==n.key&&(t.fired[e.id]=n.key,l.save(),startEvent(e.type,e.minutes-r,e.value,"schedule"))}}(t)}export function saveScheduleEntry(e){const t=l.data,n=EVENT_TYPES[e.type]?e.type:EVENT_IDS[0],o={id:e.id??`s${v().toString(36)}${t.schedule.length}`,on:!1!==e.on,day:Math.max(0,Math.min(6,Math.floor(e.day))),hour:Math.max(0,Math.min(23,Math.floor(e.hour))),minute:Math.max(0,Math.min(59,Math.floor(e.minute??0))),type:n,minutes:Math.max(1,Math.min(1440,Math.floor(e.minutes))),value:normalizeValue(n,e.value)},r=t.schedule.findIndex(e=>e.id===o.id)
return r>=0?t.schedule[r]=o:t.schedule.push(o),l.save(),o}export function deleteScheduleEntry(e){const t=l.data,n=t.schedule.findIndex(t=>t.id===e)
return!(n<0||(t.schedule.splice(n,1),delete t.fired[e],l.save(),0))}export function scheduleText(e){const t=e=>String(e).padStart(2,"0")
return`${f[e.day]} ${t(e.hour)}:${t(e.minute??0)} - ${describeEvent(e.type,e.value)} for ${e.minutes}m${e.on?"":" §c(off)"}`}export function boostHud(){const e=activeEvents()
return e.length?{event:e.map(e=>describeEvent(e.type,e.value)).join(", "),eventtime:s(e[0].left)}:{event:"none",eventtime:"none"}}c(()=>eventValue("sell")??1),d({doubleDrops:()=>void 0!==eventValue("drops")})
export function initBoosts(){n(20,"server.events",tickEvents)}