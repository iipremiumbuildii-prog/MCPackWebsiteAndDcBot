import{system as e,world as t}from"@minecraft/server"
import{getPlayerData as r,setPlayerData as o}from"../core/db.js"
import{warnThrottled as n}from"../core/events.js"
import{fmtMoney as a,getMoney as i,withMoneyReason as f}from"../core/money.js"
import{describeRewards as s,giveRewards as c}from"../core/rewards.js"
import{addStat as d}from"../core/stats.js"
import{floorMoney as m,floorVec as l}from"../core/util.js"
import{clockParts as u,now as p}from"../server/common.js"
import{prestigeLevel as k}from"../server/prestige.js"
import{actionBar as h,canEarn as x}from"./activity.js"
import{rollAfkPrize as y}from"./afk_power.js"
import{AFK_DEFAULTS as M,afkCfg as A,clock as v,inBox as F,listAfkZones as I,secs as w}from"./store.js"
export const AFK_PREFIX="§b§l[AFK]§r "
export const AFK_INTERVAL_LIMITS=[30,3600]
const T=new Map,b=new Map
export function afkIntervalSeconds(e=A()){return w(e.intervalSeconds,M.intervalSeconds,AFK_INTERVAL_LIMITS[0],AFK_INTERVAL_LIMITS[1])}export function afkMultiplier(e,t=A()){const r=Math.max(0,Number(t.perLevel)||0),o=Math.max(1,Number(t.maxMult)||1)
return Math.min(o,1+r*Math.max(0,Math.floor(e)||0))}export function multText(e){return"x"+Math.round(100*e)/100}export function afkZoneAt(e){const t=l(e.location),r=e.dimension.id
return I().find(e=>F(e,r,t))}export function scaledRewards(e,t){return(e??[]).map(e=>"money"===e?.type?{...e,amount:m((Number(e.amount)||0)*t)||0}:e)}export function unlockedTiers(e,t=A()){return t.tiers.filter(t=>e>=t.level)}export function afkRewardsFor(e,t=A()){const r=k(e),o=afkMultiplier(r,t),n=scaledRewards(t.rewards,o)
for(const e of unlockedTiers(r,t))n.push(...e.rewards)
return{level:r,mult:o,list:n}}function K(){return u(p()).key}export function afkPaidToday(e){const t=r(e,"afkday",void 0)
return t&&t.d===K()?Math.max(0,Math.floor(Number(t.n)||0)):0}export function forgetAfk(e){T.delete(e.id),b.delete(e.id),o(e,"afkday",void 0)}export function payAfk(t,r=A()){const n=Math.max(0,Math.floor(Number(r.dailyCap)||0))
if(n>0&&afkPaidToday(t)>=n)return t.sendMessage(`${AFK_PREFIX}§7You have had all ${n} AFK rewards for today. Come back tomorrow!`),!1
const{level:m,mult:l,list:u}=afkRewardsFor(t,r),p=i(t)
let k
f("afk",()=>{c(t,u),k=y(t,r)})
const h=Math.max(0,i(t)-p),x=(k?.given??[]).reduce((e,t)=>e+("money"===t.type&&Number(t.amount)||0),0),M=Math.max(0,h-x)
!function(e){o(e,"afkday",{d:K(),n:afkPaidToday(e)+1})}(t),d(t,"afkpaid",1),h&&d(t,"afkmoney",h),b.set(t.id,e.currentTick)
const v=u.filter(e=>"money"!==e?.type&&"balancepercent"!==e?.type),F=[]
M&&F.push(`§a+${a(M)}`),v.length&&F.push(s(v))
const I=m>0?` §7(Rebirth ${m}: ${multText(l)} money)`:""
return t.sendMessage(`${AFK_PREFIX}§7AFK reward: ${F.join("§7, ")||"§7nothing (the reward list is empty)"}${I}`),k&&t.sendMessage(`${AFK_PREFIX}§7Lucky roll §f(power ${k.score})§7: ${k.text}`),!0}function g(t,r,o){const n=afkZoneAt(t)
let a=T.get(t.id)
if(n&&x(t)){if(a&&a.zoneId===n.id||(a={zoneId:n.id,left:o,time:a?.time??0},T.set(t.id,a)),a.time++,a.left=Math.min(a.left,o)-1,a.left<=0){const n=b.get(t.id),i=void 0===n?0:Math.ceil((n+20*o-e.currentTick)/20)
i>0?a.left=i:(a.left=o,payAfk(t,r))}h(t,`§bAFK reward in §f${v(a.left)}§7 | AFK time §f${v(a.time)}`)}else a&&(T.delete(t.id),n||h(t,"§7You left the AFK zone - the AFK timer was reset"))}export function tickAfk(e){if(!I().length&&!T.size)return
const t=A(),r=afkIntervalSeconds(t)
for(const o of e)try{g(o,t,r)}catch(e){n("koth.afk.player",e)}}export function afkSecondsLeft(e){return T.get(e.id)?.left}export function afkSecondsIn(e){return T.get(e.id)?.time}export function afkHud(e){const t=afkSecondsLeft(e),r=afkSecondsIn(e)
return{afktime:void 0===t?"none":v(t),afkfor:void 0===r?"none":v(r)}}t.afterEvents.playerLeave.subscribe(e=>T.delete(e.playerId))
