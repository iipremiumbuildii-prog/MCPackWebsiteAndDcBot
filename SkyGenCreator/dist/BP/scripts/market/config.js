import{Store as t}from"../core/db.js"
import{prettyId as e}from"../core/util.js"
import{getRank as n}from"../eco/ranks.js"
import{isGenEgg as o}from"../gens/registry.js"
export const MARKET_DEFAULTS={ahEnabled:!0,listingFee:0,commissionPct:5,maxListings:5,rankLimits:{},durations:[1,6,12,24,48],defaultDuration:24,minPrice:.01,maxPrice:1e12,bidsEnabled:!0,minBidStep:10,minBidStepPct:5,antiSnipeSeconds:30,maxTotalListings:500,excluded:["sg:*"],allowGenEggs:!0,cfEnabled:!0,cfMin:100,cfMax:1e9,cfTaxPct:5,cfExpireMinutes:30,cfBroadcastAt:1e4,cfMaxOpen:3,tradeEnabled:!0,tradeCooldown:15,tradeRequestSeconds:60,tradeIdleMinutes:5}
const r=new t("market_cfg",()=>({}))
let i
export function mcfg(){return i||(i={...MARKET_DEFAULTS,...r.data}),i}export function setMcfg(t,e){mcfg()[t]=e,r.data[t]=e,r.flush()}let a=()=>Date.now(),s=()=>Math.random()
export function now(){return a()}export function random(){return s()}export function setMarketTestHooks(t={}){a=t.now??(()=>Date.now()),s=t.random??(()=>Math.random())}export function matchesPattern(t,e){const n=String(e??"").trim().toLowerCase()
if(!n)return!1
const o=String(t??"").toLowerCase()
return n.endsWith("*")?o.startsWith(n.slice(0,-1)):o===(n.includes(":")?n:`minecraft:${n}`)}export function excludedReason(t){return o(t)?mcfg().allowGenEggs?void 0:"Gen eggs cannot be sold on the auction house.":(mcfg().excluded??[]).find(e=>matchesPattern(t.typeId,e))?`${e(t.typeId)} cannot be sold on the auction house.`:void 0}export function listingLimit(t){const e=mcfg()
let o
try{o=n(t).id}catch{o=void 0}const r=Number(e.rankLimits?.[o])
return Number.isFinite(r)&&r>=0?Math.floor(r):Math.max(0,Math.floor(Number(e.maxListings)||0))}export function durationChoices(){const t=(Array.isArray(mcfg().durations)?mcfg().durations:MARKET_DEFAULTS.durations).map(t=>Math.floor(Number(t))).filter(t=>t>=1&&t<=720)
return t.length?t:MARKET_DEFAULTS.durations}export function defaultDurationIndex(){const t=durationChoices(),e=t.indexOf(Math.floor(Number(mcfg().defaultDuration)))
return e<0?t.length-1:e}export function parseRankLimits(t){const e={}
for(const n of String(t??"").split(",")){const t=n.trim()
if(!t)continue
const o=/^([a-z0-9_]+)\s*=\s*(\d+)$/i.exec(t)
if(!o)return{ok:!1,error:`"${t}" is not rank=number.`}
e[o[1].toLowerCase()]=Number(o[2])}return{ok:!0,value:e}}export function formatRankLimits(t){return Object.entries(t??{}).map(([t,e])=>`${t}=${e}`).join(", ")}export function parseHours(t){const e=String(t??"").split(",").map(t=>t.trim()).filter(Boolean).map(Number)
return!e.length||e.some(t=>!Number.isInteger(t)||t<1||t>720)?{ok:!1,error:"Durations must be whole hours between 1 and 720, separated by commas."}:{ok:!0,value:[...new Set(e)].sort((t,e)=>t-e)}}