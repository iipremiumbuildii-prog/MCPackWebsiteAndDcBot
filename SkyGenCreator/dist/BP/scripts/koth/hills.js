import{world as e}from"@minecraft/server"
import{warnThrottled as t}from"../core/events.js"
import{fmtMoney as o,getMoney as n,withMoneyReason as r}from"../core/money.js"
import{describeRewards as s,giveRewards as i}from"../core/rewards.js"
import{addStat as a}from"../core/stats.js"
import{floorVec as c}from"../core/util.js"
import{now as d}from"../server/common.js"
import{getTeam as f}from"../social/teams.js"
import{actionBar as p,canPlayHill as u,sampleLook as l}from"./activity.js"
import{captureSecondsOf as m,clock as h,getEvent as g,inBox as y,kothCfg as $,listHills as v,payoutSecondsOf as k,save as K,setEvent as H}from"./store.js"
export const KOTH_PREFIX="§6§l[KOTH]§r "
const x=new Map
export function forgetHill(e){x.delete(e)}export function groupOf(e){const t=f(e)
return t?{key:`t:${t.id}`,kind:"team",id:t.id,name:t.name}:{key:`p:${e.id}`,kind:"player",id:e.id,name:e.name}}function M(e){return"team"===e.kind?`Team ${e.name}`:e.name}export function scheduleActive(){if("event"!==$().mode)return!0
const e=g()
return!!e&&e.ends>d()}export function eventSecondsLeft(){const e=g()
return e?Math.max(0,Math.ceil((e.ends-d())/1e3)):0}export function clearHolders(){for(const e of v())e.holder=void 0
x.clear(),K()}export function resetHolder(e){e.holder=void 0,x.delete(e.id),K()}export function startKothEvent(t,o="admin"){const n=$()
if("event"!==n.mode)return{ok:!1,error:'King of the Hill is always on. Set its schedule to "Only during events" first (Admin > Classes & PvP > King of the Hill > KOTH Settings).'}
const r=v()
if(!r.length)return{ok:!1,error:"There are no hills yet - make one first."}
const s=Math.floor(Number(t??n.eventMinutes))
return!Number.isFinite(s)||s<1||s>1440?{ok:!1,error:"Minutes must be a whole number from 1 to 1440."}:(clearHolders(),H({ends:d()+6e4*s,by:o}),e.sendMessage(`${KOTH_PREFIX}§eKing of the Hill§7 is live for §f${s}m§7! Hold §6${r.map(e=>e.name).join("§7, §6")}§7 to get paid.`),{ok:!0,minutes:s})}export function stopKothEvent(){if(!g())return{ok:!1,error:"No King of the Hill event is running."}
const t=v().filter(e=>e.holder).map(e=>`§6${e.name}§7: §e${e.holder.name}`)
return H(void 0),clearHolders(),e.sendMessage(`${KOTH_PREFIX}§7King of the Hill is over.${t.length?` Final kings - ${t.join("§7, ")}`:""}`),{ok:!0}}export function setScheduleMode(e){const t="event"===e?"event":"always"
return $().mode!==t&&(g()&&H(void 0),clearHolders(),!0)}export function tickHills(e,o){const n=g()
n&&n.ends<=d()&&stopKothEvent()
for(const t of o)l(t,e)
const r=$(),s=scheduleActive(),i=Math.max(0,Math.floor(Number(r.idleSeconds)||0))
for(const n of v())try{O(n,e,o,s,r,i)}catch(e){t(`koth.hill ${n.id}`,e)}}function O(t,o,n,r,s,i){const a=function(e){let t=x.get(e.id)
return t||(t={capKey:void 0,capName:"",progress:0,payLeft:k(e),contested:!1,present:new Map,msgContest:-1e9,msgCapture:-1e9},x.set(e.id,t)),t}(t)
if(!r)return a.capKey=void 0,a.progress=0,a.contested=!1,void a.present.clear()
const d=function(e,t,o,n){const r=new Map
for(const s of o){if(!y(e,s.dimension.id,c(s.location)))continue
if(!u(s,t,n))continue
const o=groupOf(s),i=r.get(o.key)??{group:o,players:[]}
i.players.push(s),r.set(o.key,i)}return r}(t,o,n,i)
if(function(e,t,o){const n=new Set
for(const r of t.values())for(const t of r.players)n.add(t.id),e.present.has(t.id)||e.present.set(t.id,o)
for(const t of[...e.present.keys()])n.has(t)||e.present.delete(t)}(a,d,o),t.holder&&!1!==t.mustStay&&!d.has(t.holder.key)&&function(e,t,o){const n=e.holder
e.holder=void 0,K(),t.payLeft=k(e)
for(const t of o)groupOf(t).key===n.key&&t.sendMessage(`${KOTH_PREFIX}§cYou left §6${e.name}§c - it is up for grabs.`)}(t,a,n),d.size>=2)return function(t,o,n,r,s){o.contested||(o.contested=!0,s.announce&&r-o.msgContest>=600&&(o.msgContest=r,e.sendMessage(`${KOTH_PREFIX}§6${t.name}§c is contested!`)))
for(const e of n.values())for(const o of e.players)p(o,`§c${t.name} is contested! §7Nobody is paid until one side is left.`)}(t,a,d,o,s)
if(a.contested=!1,!d.size)return a.capKey=void 0,void(a.progress=0)
const[f]=d.values()
if(t.holder?.key===f.group.key)return a.capKey=void 0,a.progress=0,function(e,t,o,n){const r=k(e)
t.payLeft=Math.min(t.payLeft,r)-1,t.payLeft<=0&&(t.payLeft=r,function(e,t,o,n){const r="team"===o.group.kind?Math.max(1,Math.floor(Number(n.teamPaidMax)||1)):1,s=[...o.players].sort((e,o)=>(t.present.get(e.id)??0)-(t.present.get(o.id)??0)).slice(0,r)
for(const t of s)w(e,t)}(e,t,o,n))
for(const n of o.players)p(n,`§6King of ${e.name}§7 - next reward in §f${h(t.payLeft)}`)}(t,a,f,s)
a.capKey!==f.group.key&&(a.capKey=f.group.key,a.capName=M(f.group),a.progress=0),a.progress+=1
const l=m(t)
if(a.progress>=l)return function(t,o,n,r,s){const i=t.holder
t.holder={...n.group},K(),o.capKey=void 0,o.progress=0,o.payLeft=k(t),s.announce&&r-o.msgCapture>=200&&(o.msgCapture=r,e.sendMessage(`${KOTH_PREFIX}§e${M(n.group)}§7 captured §6${t.name}§7${i?` from §f${i.name}`:""}!`))
for(const e of n.players)p(e,`§aYou hold §6${t.name}§a!`),e.sendMessage(`${KOTH_PREFIX}§aYou hold ${t.name}. Stay on it: rewards every ${k(t)}s.`)}(t,a,f,o,s)
for(const e of f.players)p(e,`§eCapturing §6${t.name}§e: §f${a.progress}/${l}s`)}function w(e,t){const c=n(t)
r("koth",()=>i(t,e.rewards))
const d=n(t)-c
a(t,"kothpaid",1)
const f=(e.rewards??[]).filter(e=>"money"!==e?.type&&"balancepercent"!==e?.type),p=[]
d>0&&p.push(`§a+${o(d)}`),f.length&&p.push(s(f)),t.sendMessage(`${KOTH_PREFIX}§7${e.name}: ${p.join("§7, ")||"§8nothing (the reward list is empty)"}`)}export function payLeftOf(e){return Math.min(x.get(e.id)?.payLeft??k(e),k(e))}export function isContested(e){return!0===x.get(e.id)?.contested}export function labelText(e){const t=x.get(e.id),o=[`§6§l${e.name}§r`,e.holder?`§7King: §e${e.holder.name}`:"§7Uncaptured"]
return scheduleActive()?t?.contested?o.push("§cContested!"):t?.capKey&&t.progress>0?o.push(`§eCapturing: §f${t.capName} ${t.progress}/${m(e)}s`):e.holder?o.push(`§7Next reward in §f${h(payLeftOf(e))}`):o.push(`§7Stand here ${m(e)}s to capture`):o.push("§8Opens with the next KOTH event"),o.join("\n")}export function kothHud(){const e=v()[0]
return e?.holder&&scheduleActive()?{koth:e.holder.name,kothtime:h(payLeftOf(e))}:{koth:"none",kothtime:"none"}}