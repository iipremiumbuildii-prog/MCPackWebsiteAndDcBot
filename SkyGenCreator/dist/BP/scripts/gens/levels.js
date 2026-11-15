import{world as e}from"@minecraft/server"
import{warnThrottled as t}from"../core/events.js"
import{cleanTier as o,genTitle as r,TIER_MAX as n,tierFactor as a}from"../core/genitem.js"
import{fmtMoney as s}from"../core/money.js"
import{settings as i}from"../core/settings.js"
import{getStat as u}from"../core/stats.js"
import{clamp as c,commas as f,duration as l,prettyId as p,roundMoney as m}from"../core/util.js"
import{getPrice as g}from"../eco/prices.js"
import{defaultDelayTicks as x,getGenType as M,MAX_DELAY_TICKS as d,MIN_DELAY_TICKS as h}from"./registry.js"
import{markDirty as v}from"./storage.js"
const C=h
export const LEVEL_DEFAULTS={genMaxLevel:5,genSpeedFactor:.85,genLevelCostBase:1.25,genLevelCostGrowth:2,genStorageBase:1152,genMaxStorageLevel:3,genStorageCostBase:1.2,genStorageCostGrowth:2,genAutoMinerCostFactor:3,genAutoMinerSlowdown:8,genAutoMinerOffline:!0,genClaimMode:"cash",genMaxTier:5,genTierCostBase:20,genTierCostGrowth:2}
function O(e){const t=Number(i()[e]??LEVEL_DEFAULTS[e])
return Number.isFinite(t)?t:Number(LEVEL_DEFAULTS[e])}export function genOpts(){return{maxLevel:c(Math.floor(O("genMaxLevel")),0,50),speedFactor:c(O("genSpeedFactor"),.05,1),levelCostBase:Math.max(0,O("genLevelCostBase")),levelCostGrowth:c(O("genLevelCostGrowth"),1,100),storageBase:Math.max(1,Math.floor(O("genStorageBase"))),maxStorageLevel:c(Math.floor(O("genMaxStorageLevel")),0,20),storageCostBase:Math.max(0,O("genStorageCostBase")),storageCostGrowth:c(O("genStorageCostGrowth"),1,100),autoMinerCostFactor:Math.max(0,O("genAutoMinerCostFactor")),autoMinerSlowdown:c(O("genAutoMinerSlowdown"),1,1e3),autoMinerOffline:!1!==i().genAutoMinerOffline,claimMode:"items"===i().genClaimMode?"items":"cash",maxTier:c(Math.floor(O("genMaxTier")),1,n),tierCostBase:Math.max(0,O("genTierCostBase")),tierCostGrowth:c(O("genTierCostGrowth"),1,100)}}export function levelOf(e){return Math.max(0,Math.floor(e?.l??0))}export function storageLevelOf(e){return Math.max(0,Math.floor(e?.s??0))}export function hasAutoMiner(e){return!!e?.m}export function minerOn(e){return!!e?.m&&!e?.p}export function storedOf(e){return Math.max(0,Math.floor(e?.c??0))}export function tierOf(e){return o(e?.v)}export function genLabel(e,t=M(e?.t)){return r(t?.name??p(e?.t??"gen"),tierOf(e))}export function capacityOf(e,t=genOpts()){return t.storageBase*Math.pow(2,Math.min(storageLevelOf(e),t.maxStorageLevel))}export function usesStorage(e,t){return!!e?.o&&"drop"!==t?.mode}export function basePrice(e){if(e?.price>0)return e.price
const t=e?.next?M(e.next):void 0
return t?.price>0?m(.97*t.price):1e3}export function levelCost(e,t){const o=genOpts()
return m(basePrice(e)*o.levelCostBase*Math.pow(o.levelCostGrowth,Math.max(0,t)))}export function storageCost(e,t){const o=genOpts()
return m(basePrice(e)*o.storageCostBase*Math.pow(o.storageCostGrowth,Math.max(0,t)))}export function autoMinerCost(e){return m(basePrice(e)*genOpts().autoMinerCostFactor)}export function tierCost(e,t){const r=genOpts()
return m(basePrice(e)*r.tierCostBase*Math.pow(r.tierCostGrowth,Math.max(0,o(t)-1)))}export function canEvolve(e,t=genOpts()){return levelOf(e)>=t.maxLevel&&tierOf(e)<t.maxTier}export function tierBonusText(e){return`+${Math.round(100*(a(e)-1))}%`}export function baseTicks(e){if(!e)return 40
const t="drop"===e.mode?e.interval:e.defaultDelay?x():e.delay
return Math.max(1,Math.floor(t))}export function fmtSecs(e){return String(Math.round(e/20*100)/100)}export function parseSeconds(e){const t=/^\s*(\d+(?:\.\d+)?|\.\d+)\s*s?\s*$/i.exec(String(e??"").replace(",","."))
if(!t)return NaN
const o=parseFloat(t[1])
return!(o>=h/20)||o>d/20?NaN:c(Math.round(20*o),h,d)}export function tickDelay(e,t){const o=genOpts(),r=Math.round(baseTicks(e)*Math.pow(o.speedFactor,c(t,0,o.maxLevel)))
return Math.max(C,r)}export const RESPAWN_TICKS=1
export function delayOf(e,t){return 1}let L={doubleDrops:()=>!1}
export function setGenEventSource(e){L={doubleDrops:e?.doubleDrops??(()=>!1)}}export function genDoubleDrops(){try{return!0===L.doubleDrops()}catch(e){return t("gens.doubleDrops",e),!1}}export function respawnDelay(e,t){return delayOf(e,t)}export function minerSeconds(e,t,o=1){return tickDelay(e,t)/20*genOpts().autoMinerSlowdown/a(o)}export function machineTicks(e,t,o=1){return Math.max(C,Math.round(tickDelay(e,t)/a(o)))}export function productOf(e){return{id:e?.product||e?.block||"minecraft:cobblestone",amount:amountOf(e?.productAmount)}}export function amountOf(e){const t=Number(e??1)
return Number.isFinite(t)&&t>1?Math.round(100*t)/100:1}export function productPrice(e){return g(productOf(e).id)}let S=()=>Date.now()
export function setWallClock(e){S="function"==typeof e?e:()=>Date.now()}export function resetAccrual(e){e&&(delete e.u,delete e.k,delete e.f)}export function accrue(t,o){const r=storedOf(t)
if(!t||!minerOn(t))return r
const n=M(t.t)
if(!n)return r
const a=function(t){if(genOpts().autoMinerOffline)return{k:"w",t:Math.floor(S()/1e3)}
const o=function(t){if(t)for(const o of e.getAllPlayers())if(o.id===t)return o}(t?.o)
return o?{k:"p",t:Math.max(0,Math.floor(u(o,"playtime")))}:void 0}(t)
if(!a)return r
if(t.k!==a.k||"number"!=typeof t.u)return t.u=a.t,t.k=a.k,o&&v(o),r
const s=capacityOf(t)
if(r>=s||a.t<t.u)return t.u!==a.t&&(t.u=a.t,o&&v(o)),Math.min(r,s)
const i=minerSeconds(n,levelOf(t),tierOf(t)),c=Math.floor((a.t-t.u)/i)
if(c<=0)return r
const f=c*productOf(n).amount+function(e){const t=Number(e?.f??0)
return Number.isFinite(t)&&t>0&&t<1?t:0}(t),l=Math.floor(f+1e-9),p=Math.min(s,r+l)
t.c=p
const m=Math.round(1e4*(f-l))/1e4
var g
return p<s&&m>0?t.f=m:delete t.f,t.u=p>=s?a.t:(g=t.u+c*i,Math.round(100*g)/100),o&&v(o),p}export function takeStored(e,t,o){const r=storedOf(e),n=c(Math.floor(t),0,r)
return n<=0?0:(r-n<=0?delete e.c:e.c=r-n,o&&v(o),n)}export function ladderText(e){const t=M(e)
if(!t)return""
const o=genOpts(),r=[]
for(let e=0;e<o.maxLevel;e++)r.push(`L${e+1} ${s(levelCost(t,e))}`)
const n=[]
for(let e=0;e<o.maxStorageLevel;e++)n.push(`L${e+1} ${s(storageCost(t,e))} §7(${f(o.storageBase*Math.pow(2,e+1))})`)
const a=[]
for(let e=1;e<o.maxTier;e++)a.push(`V${e+1} ${s(tierCost(t,e))}`)
const i=productPrice(t)
return[`§f${t.name} §7(egg ${s(t.price)}, each ${i>0?s(i):"§cunsellable§7"})`,`§7Level: §f${r.join(" §7· §f")||"§7none"}`,`§7Storage: §f${n.join(" §7· §f")||"§7none"}`,`§7Evolve (at L${o.maxLevel}): §f${a.join(" §7· §f")||"§7off"}`,`§7Auto Miner §f${s(autoMinerCost(t))}§7, 1 every ${minerSeconds(t,0).toFixed(1)}s at L0 » ${minerSeconds(t,o.maxLevel).toFixed(1)}s at L${o.maxLevel}`,`§7Auto Miner fills L0 storage in §f${l(minerSeconds(t,0)*(o.storageBase/productOf(t).amount))}`,`§7Full storage at L0: §f${f(o.storageBase)} ${p(productOf(t).id)}§7 = §f${s(o.storageBase*i)}`].join("\n")}