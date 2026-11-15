import{ItemStack as t}from"@minecraft/server"
import{warnThrottled as e}from"../core/events.js"
import{registerRewardType as r}from"../core/rewards.js"
import{err as o,modal as n}from"../core/ui.js"
import{clamp as a,commas as i,parseCount as s}from"../core/util.js"
import{addVirtualKeys as m,DEFAULT_KEY_ITEM as u,getCrate as c,ID_RE as f,keyName as l,listCrates as y,plainName as p}from"./store.js"
export const KEY_TAG="§8#key:"
export const MAX_GIVE=1e3
const d=["§7Use it on its crate to open it.","§7Sneak + use: open up to 10."]
export function keyCrateOf(t){if(!t)return
let e
try{e=t.getLore()}catch{return}const r=e[e.length-1]
if("string"!=typeof r||!r.startsWith(KEY_TAG))return
const o=r.slice(7)
return f.test(o)?o:void 0}export function makeKey(r,o=1){const n=function(r){try{return new t(r.key?.item||u,1)}catch(o){return e(`crates.keyitem.${r.key?.item}`,o),new t(u,1)}}(r)
return n.amount=a(Math.floor(Number(o))||1,1,Math.max(1,n.maxAmount)),n.nameTag=`§6${l(r)}`,n.setLore([...d,KEY_TAG+r.id]),n}export function giveKeys(t,e,r){const o=t.getComponent("minecraft:inventory")?.container
let n=Math.max(0,Math.floor(Number(r)||0))
for(;n>0;){const r=makeKey(e,n)
n-=r.amount
const a=o?o.addItem(r):r
a&&t.dimension.spawnItem(a,t.location)}}export function takeHeldKeys(t,e,r,o,n=1){if(t.selectedSlotIndex!==r)return 0
const a=t.getComponent("minecraft:inventory")?.container,i=a?.getItem(r)
if(!i||keyCrateOf(i)!==e)return 0
if(o&&(i.typeId!==o.typeId||i.amount!==o.amount))return 0
const s=Math.min(Math.max(1,Math.floor(n)),i.amount)
if(i.amount>s){const t=i.clone()
t.amount=i.amount-s,a.setItem(r,t)}else a.setItem(r,void 0)
return s}export function grantKeys(t,e,r,o){const n=a(Math.floor(Number(r))||1,1,1e3)
return o?m(t,e.id,n):giveKeys(t,e,n),n}export function describeKeys(t,e,r){return`§6${i(e)}x ${l(t)}${r?" §7(virtual)":""}`}r("key",{label:"Crate key",give(t,e){const r=c(e.crate)
return!!r&&(grantKeys(t,r,e.amount??1,!0===e.virtual),!0)},describe(t){const e=c(t.crate),r=Math.max(1,Math.floor(Number(t.amount)||1))
return e?describeKeys(e,r,!0===t.virtual):`§8${r}x key of a deleted crate`},pick:async function(t){const e=y()
if(!e.length)return void o(t,"Create a crate first (Admin > Rewards & Events > Crates).")
const r=await n(t,{title:"Add crate keys",fields:[{key:"crate",type:"dropdown",label:"Crate",options:e.map(t=>p(t))},{key:"amount",type:"text",label:"How many keys (1 - 1000)",value:"1"},{key:"virtual",type:"toggle",label:"Virtual keys (a count, no item)",value:!1}]})
if(!r)return
const a=e[r.crate],i=s(r.amount)
if(!(!a||!Number.isFinite(i)||i<1||i>1e3))return{type:"key",crate:a.id,amount:i,...r.virtual?{virtual:!0}:{}}
o(t,"The amount must be a whole number from 1 to 1000.")}})
