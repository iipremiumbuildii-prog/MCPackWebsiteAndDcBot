import{system as e,world as t}from"@minecraft/server"
import{loadJSON as r}from"../core/db.js"
import{warnThrottled as o}from"../core/events.js"
import{getModule as n,getModules as i}from"../core/modules.js"
import{getMoney as s}from"../core/money.js"
import{settings as l}from"../core/settings.js"
import{getStat as a,topOf as c}from"../core/stats.js"
import{duration as m,moneyNum as u,prettyId as f}from"../core/util.js"
import{getBoosterSeconds as d}from"../eco/boosters.js"
import{DEFAULT_RANKS as h,getRank as p}from"../eco/ranks.js"
import{getBank as y}from"../social/bank.js"
import{currentStreak as g,dailySettings as k,timeUntilReady as M}from"../social/daily.js"
import{getTeam as v}from"../social/teams.js"
import{regionAt as x}from"../world/regions.js"
import{BY_KEY as $,SCORE_KEY as j}from"./catalog.js"
import{textPx as b}from"./font.js"
export function newContext(t,r){return{player:t,players:r,tick:e.currentTick,memo:new Map,mods:new Map}}let S=-1
const N=new Map
function w(e,t,r){return e.tick!==S&&(S=e.tick,N.clear()),N.has(t)||N.set(t,r()),N.get(t)}function E(e){return e.players??w(e,"players",()=>t.getAllPlayers())}let D={until:-1,name:"none",value:0}
function O(e){if(e.tick>=D.until){const t=c("money",1)[0]
D={until:e.tick+400,name:t?.name??"none",value:t?.value??0}}return D}let z={until:-1,list:h}
function L(e){return W(e,"#nextrank",()=>{const t=function(e){if(e.tick>=z.until){const t=r("eco_ranks",void 0),o=Array.isArray(t?.list)&&t.list.length?t.list:h
z={until:e.tick+200,list:o}}return z.list}(e),o=t.findIndex(t=>t.id===p(e.player).id)
return o>=0?t[o+1]:void 0})}function W(e,t,r){return e.memo.has(t)||e.memo.set(t,r()),e.memo.get(t)}const _=(e,t)=>a(e.player,t),F=e=>W(e,"#loc",()=>e.player.location),K=e=>W(e,"#team",()=>v(e.player)),T=e=>W(e,"#health",()=>e.player.getComponent("minecraft:health"))
export function fmtNum(e){const t=Number(e)||0
return u(t)}export const KD_WIDEST=Object.freeze({killsshort:"1000",deathsshort:"10.0K",kdshort:"0.10"})
const I=/\{(killsshort|deathsshort|kdshort)\}/g
export function fillKd(e,t){return String(e).replace(I,(e,r)=>t[r])}const A=[[1e12,"T"],[1e9,"B"],[1e6,"M"],[1e3,"K"]]
function P(e){for(const[t,r]of A){if(e<t)continue
const o=e<10*t?2:e<100*t?1:0,n=String(Math.floor(e/(t/10**o)))
return(o?`${n.slice(0,-o)}.${n.slice(-o)}`:n)+r}return String(Math.floor(e))}const R=e=>e<1e4?String(e):P(e)
export function kdShort(e,t){const r=Math.max(0,Math.floor(Number(e)||0)),o=Math.max(0,Math.floor(Number(t)||0)),n=R(r),i=R(o),s=function(e,t){if(0===t)return[R(e)]
const r=e/t
return r>=1e3?[P(r),P(r).replace(/\.\d+/,"")]:[r.toFixed(2),(Math.floor(10*e/t)/10).toFixed(1),String(Math.floor(r))]}(r,o),l=71-b(n)-b(i)
return{killsshort:n,deathsshort:i,kdshort:s.find(e=>b(e)<=l)??s[s.length-1]}}const C=e=>W(e,"#kd",()=>kdShort(_(e,"kills"),_(e,"deaths"))),V=e=>String(e).padStart(2,"0"),Y={"minecraft:overworld":"Overworld","minecraft:nether":"Nether","minecraft:the_end":"The End"},B=["S","SW","W","NW","N","NE","E","SE"],G={server:()=>l().serverName,currency:()=>l().currency,player:e=>e.player.name,rankprefix:e=>p(e.player).prefix.trim(),nextrank:e=>L(e)?.name??"none",nextrankcost:e=>{const t=L(e)
return t?fmtNum(t.cost):"none"},health:e=>Math.ceil(T(e)?.currentValue??0),maxhealth:e=>Math.round(T(e)?.effectiveMax??0),level:e=>e.player.level??0,gamemode:e=>String(e.player.getGameMode()),dimension:e=>{const t=e.player.dimension.id
return Y[t]??f(t)},facing:e=>function(e){const t=(e%360+360)%360
return B[Math.round(t/45)%8]}(e.player.getRotation().y),x:e=>Math.floor(F(e).x),y:e=>Math.floor(F(e).y),z:e=>Math.floor(F(e).z),xyz:e=>`${Math.floor(F(e).x)} ${Math.floor(F(e).y)} ${Math.floor(F(e).z)}`,zone:function(e){const t=x(e.player.dimension,{x:Math.floor(F(e).x),y:Math.floor(F(e).y),z:Math.floor(F(e).z)})
return t?t.name.startsWith("plot_")?`Plot #${t.name.slice(5)}`:t.name:"none"},playtime:e=>m(_(e,"playtime")),joins:e=>_(e,"joins"),networth:e=>fmtNum(s(e.player)+y(e.player)),earned:e=>fmtNum(_(e,"earned")),sold:e=>_(e,"sold"),boostertime:e=>{const t=d(e.player)
return t>0?m(t):"none"},daily:e=>{if(!k().enabled)return"off"
const t=M(e.player)
return t>0?m(Math.ceil(t/1e3)):"Ready"},dailystreak:e=>g(e.player)??0,kills:e=>_(e,"kills"),deaths:e=>_(e,"deaths"),kdr:e=>{return t=_(e,"kills"),(r=_(e,"deaths"))>0?(t/r).toFixed(2):String(t)
var t,r},killsshort:e=>C(e).killsshort,deathsshort:e=>C(e).deathsshort,kdshort:e=>C(e).kdshort,streak:e=>_(e,"streak"),beststreak:e=>_(e,"bestStreak"),duelwins:e=>_(e,"duelWins"),duellosses:e=>_(e,"duelLosses"),duels:e=>`${_(e,"duelWins")}W ${_(e,"duelLosses")}L`,bosskills:e=>_(e,"bosskills"),mined:e=>_(e,"mined"),teamtag:e=>K(e)?.tag??"none",teamonline:e=>{const t=K(e)
if(!t)return 0
const r=function(e){return w(e,"onlineIds",()=>new Set(E(e).map(e=>e.id)))}(e)
return t.members.filter(t=>t.id!==e.player.id&&r.has(t.id)).length},online:e=>w(e,"visibleOnline",()=>E(e).filter(e=>!0!==e.getDynamicProperty("sg:vanish")).length),clock:e=>w(e,"clock",()=>{return e=t.getTimeOfDay(),`${V((Math.floor(e/1e3)+6)%24)}:${V(Math.floor(e%1e3*60/1e3))}`
var e}),day:e=>w(e,"day",()=>t.getDay()),date:()=>{const e=new Date
return`${e.getFullYear()}-${V(e.getMonth()+1)}-${V(e.getDate())}`},time:()=>{const e=new Date
return`${V(e.getHours())}:${V(e.getMinutes())}`},richest:e=>O(e).name,richestmoney:e=>fmtNum(O(e).value)}
function H(e,t){if(e.mods.has(t))return e.mods.get(t)
let r=null
const i=n(t)
if(i?.hud)try{r=i.hud(e.player)??null}catch(e){o(`hud.values.${t}`,e)}return e.mods.set(t,r),r}const q=new Map,J=new Map
export const ONLINE_LIST_KEY="onlinelist"
export function resolve(e,r,n){const s=void 0===n?r:`${r}:${n}`
if(e.memo.has(s))return e.memo.get(s)
let l
try{if(r===j&&void 0!==n)l=function(e,r){const o=String(r??"").trim()
if(!o)return""
const n=function(e,r){return w(e,`obj:${r}`,()=>{const e=t.scoreboard.getObjective(r)
return e&&e.isValid?e:null})}(e,o)
if(!n)return""
try{return n.getScore(e.player)??0}catch{return 0}}(e,n)
else if("onlinelist"===r)l=function(e,t){const r=Math.floor(Number(t)),o=Number.isFinite(r)&&r>0?Math.min(20,r):8
return w(e,`onlinelist:${o}`,()=>{const t=E(e).filter(e=>!0!==e.getDynamicProperty("sg:vanish")).map(e=>e.name).sort((e,t)=>e.localeCompare(t)),r=t.slice(0,o).map(e=>`§7 • §f${e}`)
return t.length>o&&r.push(`§8 +${t.length-o} more`),r.length?`\n${r.join("\n")}`:"none"})}(e,n)
else if(void 0!==n)l=void 0
else if(G[r])l=G[r](e)
else{const t=$.get(r)?.mod,o=t?H(e,t)?.[r]:void 0
l=void 0!==o?o:function(e,t){const r=q.get(t)
if(r){const o=H(e,r)?.[t]
if(void 0!==o)return o
q.delete(t)}const o=J.get(t)
if(!(void 0!==o&&e.tick<o)){for(const r of i()){if(!r.hud)continue
const o=H(e,r.id)
if(o&&void 0!==o[t])return q.set(t,r.id),o[t]}J.set(t,e.tick+200)}}(e,r)}}catch(e){o(`hud.value.${r}`,e),l="?"}return e.memo.set(s,l),l}export function isFixed(e){return!0===$.get(e)?.fixed}export const RESOLVED_HERE=Object.keys(G)
export const GLOBAL_KEYS=Object.freeze(["server","currency","online","onlinelist","clock","day","date","time","richest","richestmoney"])
