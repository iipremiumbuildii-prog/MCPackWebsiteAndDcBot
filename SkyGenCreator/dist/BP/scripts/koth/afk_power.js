import{getCrate as e,listCrates as t}from"../crates/store.js"
import{PRESET_KEY_TIERS as r}from"../crates/presets_data.js"
import{evTable as o,rewardValue as n}from"../crates/presets_ev.js"
import{TIER_MAX as a}from"../core/genitem.js"
import{describeReward as i,giveReward as m}from"../core/rewards.js"
import{floorMoney as s}from"../core/util.js"
import{genShopTypes as c}from"../eco/genshop.js"
import{getRank as f,listRanks as y}from"../eco/ranks.js"
import{basePrice as u,genOpts as p,levelOf as d,minerSeconds as h,productOf as l,productPrice as g,tierOf as M}from"../gens/levels.js"
import{countGens as x,getGenType as k}from"../gens/registry.js"
import{gensOf as b}from"../gens/storage.js"
import{prestigeCfg as w,prestigeLevel as S}from"../server/prestige.js"
import{afkCfg as E,setAfkCfg as P}from"./store.js"
export const RARITIES=[{name:"Common",colour:"§f"},{name:"Uncommon",colour:"§a"},{name:"Rare",colour:"§b"},{name:"Epic",colour:"§d"},{name:"Legendary",colour:"§6"}]
export const GEN_TARGET=25
export const KEY_SLOTS=[{id:"common",label:"Common key prize",def:r.common},{id:"rare",label:"Rare key prize",def:r.rare},{id:"epic",label:"Epic key prize",def:r.epic},{id:"legendary",label:"Legendary key prize",def:r.legendary},{id:"jackpot",label:"Jackpot key (with the money)",def:r.legendary}]
export const POWER_DEFAULTS={enabled:!0,moneyMult:1,minMoney:25,maxMoney:25e4,maxShift:1,keyAfford:2}
export const POWER_LIMITS={moneyMult:[0,20],minMoney:[0,1e9],maxMoney:[1,1e12],maxShift:[0,5],keyAfford:[0,1e4]}
export const PRIZES=[{id:"pay",name:"Payday",rarity:0,base:52,money:1},{id:"key1",name:"Common Key",rarity:0,base:18,key:"common",amount:1},{id:"pay3",name:"Bonus Pay",rarity:1,base:10,money:3},{id:"key2",name:"2 Common Keys",rarity:1,base:7,key:"common",amount:2},{id:"rare",name:"Rare Key",rarity:2,base:6,key:"rare",amount:1},{id:"gen",name:"Gen Upgrade",rarity:2,base:3,gen:!0},{id:"epic",name:"Epic Key",rarity:3,base:2.5,key:"epic",amount:1},{id:"legend",name:"Legendary Key",rarity:4,base:1,key:"legendary",amount:1},{id:"jackpot",name:"JACKPOT",rarity:4,base:.5,money:20,key:"jackpot",amount:1}]
let O,A=Math.random
export function setAfkRandom(e){A="function"==typeof e?e:Math.random}function R(e,t,r){const o=Number(e)
return Number.isFinite(o)?Math.min(r[1],Math.max(r[0],o)):t}export function powerCfg(e=E()){const t=e.power&&"object"==typeof e.power?e.power:{},r={},o=t.keys&&"object"==typeof t.keys?t.keys:{}
for(const e of KEY_SLOTS)r[e.id]="string"==typeof o[e.id]?o[e.id]:e.def
return{enabled:!1!==t.enabled,moneyMult:R(t.moneyMult,POWER_DEFAULTS.moneyMult,POWER_LIMITS.moneyMult),minMoney:R(t.minMoney,POWER_DEFAULTS.minMoney,POWER_LIMITS.minMoney),maxMoney:R(t.maxMoney,POWER_DEFAULTS.maxMoney,POWER_LIMITS.maxMoney),maxShift:R(t.maxShift,POWER_DEFAULTS.maxShift,POWER_LIMITS.maxShift),keyAfford:R(t.keyAfford,POWER_DEFAULTS.keyAfford,POWER_LIMITS.keyAfford),keys:r}}export function setPowerCfg(e){const t=E().power
P({power:{...t&&"object"==typeof t?t:{},...e}})}function I(e,t){if(t.length<2)return t.length?1:0
const r=u(e)
let o=0
for(const e of t)e.price<r&&o++
const n=t.findIndex(t=>t.id===e.id)
return(n>=0?n:Math.min(t.length-1,o))/(t.length-1)}export function genSummary(e){const t=c(),r=Math.max(1,p().maxLevel)
let o,n=0
for(const{rec:i}of b(e.id)){const e=k(i.t)
if(!e)continue
const m=d(i),s=M(i),c=.7*I(e,t)+.15*Math.min(1,m/r)+(s-1)/(a-1)*.15;(!o||c>o.q)&&(o={q:c,type:e,level:m,tier:s})
const f=h(e,m,s)
f>0&&(n+=g(e)*l(e).amount*60/f)}return{count:x(e.id),best:o,incomePerMin:Math.max(0,n)||0,shop:t}}export function powerScore(e,t=genSummary(e)){const r=y(),o=f(e),n=Math.max(0,r.findIndex(e=>e.id===o.id)),a=S(e),i=Math.floor(Number(w().max))>0?Math.floor(Number(w().max)):10,m={rank:r.length>1?25*n/(r.length-1):0,rebirth:25*Math.min(1,a/i),gens:15*Math.min(1,t.count/25),best:t.best?35*t.best.q:0}
for(const e of Object.keys(m))m[e]=Math.round(10*m[e])/10
return{score:Math.max(0,Math.min(100,Math.round(m.rank+m.rebirth+m.gens+m.best))),parts:m,rankName:o.name,level:a,gens:t.count}}export function genPrice(e){const t=k(e)
return t?u(t):NaN}export function keyValuer(){const e=new Map(t().map(e=>[e.id,e])),r=new Map,a=new Set,i=e=>Math.max(0,Number(e?.weight??1)||0),m=t=>{if(r.has(t))return r.get(t)
const s=e.get(t)
if(!s||a.has(t))return 0
a.add(t)
const c=Array.isArray(s.rewards)?s.rewards:[],f=c.reduce((e,t)=>e+i(t),0)
let y=0
if(f>0)for(const e of c){const t=n(e,m,genPrice)
Number.isFinite(t)&&t>0&&(y+=t*i(e)/f)}return a.delete(t),y>0||(y=function(e){if(!O)try{O=o()}catch{O={}}const t=Number(O[e])
return Number.isFinite(t)&&t>0?t:0}(t)||(s.keyPrice>0?s.keyPrice:0)),r.set(t,y),y}
return m}export function affordOf(t,r,o,n){const a=function(t,r){const o=r.key?t.keys[r.key]:""
return o&&e(o)?o:void 0}(o,t)
if(!a)return 1
const i=n(a)*(t.amount??1)
return i>0?Math.max(0,Math.min(1,o.keyAfford*r/i)):1}export function oddsAt(e,t=powerCfg(),r=e=>1){const o=1+t.maxShift*(Math.max(0,Math.min(100,e))/100),n=[]
for(const e of PRIZES){const t=e.base*Math.pow(o,e.rarity),a=e.key?r(e):1
e.key&&e.money?(n.push({prize:e,weight:t*a,afford:a,withKey:!0,pct:0}),n.push({prize:e,weight:t*(1-a),afford:a,withKey:!1,pct:0})):n.push({prize:e,weight:t*a,afford:a,withKey:!!e.key,pct:0})}const a=n.reduce((e,t)=>e+t.weight,0)
for(const e of n)e.pct=a>0?e.weight/a*100:0
return n}export function rarityOf(e){const t=RARITIES.map(()=>0)
for(const r of e)t[r.prize.rarity]+=r.pct
return t}export function rarityOdds(e,t=powerCfg()){return rarityOf(oddsAt(e,t))}export function pctText(e){return e>0&&e<.05?"<0.1%":`${e<10?(Math.round(10*e)/10).toFixed(1):Math.round(e)}%`}export function baseMoney(e,t=E(),r=powerCfg(t)){const o=Math.max(30,Number(t.intervalSeconds)||300)/60,n=e.incomePerMin*o*r.moneyMult
return s(Math.min(r.maxMoney,Math.max(r.minMoney,n)))||0}export function luckyOdds(e,t=E(),r=powerCfg(t)){const o=genSummary(e),n=powerScore(e,o),a=baseMoney(o,t,r),i=keyValuer(),m=oddsAt(n.score,r,e=>affordOf(e,a,r,i))
return{summary:o,ps:n,score:n.score,money:a,value:i,rows:m,rarity:rarityOf(m)}}export function upgradeGenFor(e){const t=e.shop
if(!t.length)return
if(!e.best)return t[0]
const r=u(e.best.type)
return t.find(e=>e.price>r)??t[t.length-1]}export function rewardsOfPrize(t,r,o=E(),n=powerCfg(o),a=!0){const i=baseMoney(r,o,n),m=[]
if(t.money&&m.push({type:"money",amount:s(i*t.money)}),t.key&&a){const r=function(t,r,o){const n=t.keys[r]
return n&&e(n)?{type:"key",crate:n,amount:o}:void 0}(n,t.key,t.amount??1)
r?m.push(r):t.money||m.push({type:"money",amount:s(2*i*(t.amount??1))})}if(t.gen){const e=upgradeGenFor(r)
m.push(e?{type:"egg",gen:e.id,amount:1}:{type:"money",amount:s(3*i)})}return m}export function rollValue(e,t=E(),r=powerCfg(t)){let o=0
for(const n of e.rows){if(!(n.pct>0))continue
let a=0
for(const o of rewardsOfPrize(n.prize,e.summary,t,r,n.withKey)){const t=Math.max(1,Math.floor(Number(o.amount)||1))
"money"===o.type?a+=Number(o.amount)||0:"key"===o.type?a+=e.value(o.crate)*t:"egg"===o.type&&(a+=(genPrice(o.gen)||0)*t)}o+=n.pct/100*a}return o}export function rollAfkPrize(e,t=E()){const r=powerCfg(t)
if(!r.enabled)return
const o=luckyOdds(e,t,r),n=function(e){const t=e.reduce((e,t)=>e+t.weight,0)
let r=A()*t
for(const t of e)if(t.weight>0&&(r-=t.weight,r<0))return t
return[...e].reverse().find(e=>e.weight>0)??e[0]}(o.rows),a=n.prize,s=rewardsOfPrize(a,o.summary,t,r,n.withKey).filter(t=>m(e,t)),c=RARITIES[a.rarity],f=`${c.colour}${a.name}§7 (${c.name}): ${s.map(i).join("§7, ")||"§7nothing"}`
return{prize:a,row:n,score:o.score,given:s,text:f}}