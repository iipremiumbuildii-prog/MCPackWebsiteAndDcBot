import{EquipmentSlot as t,system as e}from"@minecraft/server"
import{warnThrottled as n}from"../core/events.js"
import{isGenItem as o}from"../core/genitem.js"
import{prettyId as s,withNamespace as i}from"../core/util.js"
import{LOCK_ITEM as r}from"../echest/ids.js"
import{isGenEgg as m}from"../gens/registry.js"
import{isInvseeItem as c}from"../staff/invsee_ids.js"
import{addLog as a}from"../staff/logs.js"
import{checkCfg as f,flag as l,isChecked as u,isExempt as p}from"./core.js"
import{CATEGORIES as d}from"./items_families.js"
import{packHas as h,packHasCached as g,PACK_STORES as I,refreshPackItems as x}from"./items_pack.js"
import{keptItems as y}from"./items_permit.js"
import{recordTaken as v}from"./items_taken.js"
export{d as CATEGORIES,I as PACK_STORES,x as refreshPackItems}
export const ILLEGAL="items.illegal"
export const ENCHANT="items.enchant"
export const STACK="items.stack"
export const EQUIP_SLOTS=[t.Head,t.Chest,t.Legs,t.Feet,t.Offhand]
const A=t=>String(t??"").replace(/^minecraft:/,"")
let L={cfg:void 0,ids:new Set,suffixes:[],allow:new Set,removed:new Set}
function $(){const t=f(ILLEGAL)
if(L.cfg===t)return L
const e=new Set,n=[]
for(const o of d)if(t[o.key]){for(const t of o.ids??[])e.add(`minecraft:${t}`)
o.suffix&&n.push(o.suffix)}const o=new Set((t.extra??[]).map(t=>i(t)))
for(const t of o)e.add(t)
const s=new Set((t.allow??[]).map(t=>i(t)))
return L={cfg:t,ids:e,suffixes:n,allow:s,removed:o},L}export function isIllegalId(t){const e=String(t??"")
if(e===r)return!1
if(c(e))return!1
const n=$()
return!n.allow.has(e)&&(!!n.ids.has(e)||e.startsWith("minecraft:")&&n.suffixes.some(t=>e.endsWith(t)))}export function isPackItemId(t){return h(t,{removed:$().removed})}export function isPackItem(t,e=!1){if(o(t))return!0
try{if(m(t))return!0}catch{}const n=$().removed
return!!h(t.typeId,{removed:n})||e&&h(t.typeId,{fresh:!0,removed:n})}export function overEnchants(t){let e
try{if(e=t.getComponent("minecraft:enchantable"),!e)return[]
const n=[]
for(const t of e.getEnchantments()){const e=Number(t?.type?.maxLevel)
Number.isFinite(e)&&e>0&&t.level>e&&n.push({type:t.type,level:t.level,max:e})}return n}catch{return[]}}export function worthAScan(t,e){return!!t&&(t.amount>t.maxAmount||!(!isIllegalId(t.typeId)||e?.typeId===t.typeId||o(t)||g(t.typeId,$().removed))||1===t.maxAmount&&e?.typeId!==t.typeId&&overEnchants(t).length>0)}function E(t){const e=[],n=t.getComponent("minecraft:inventory")?.container
if(n)for(let t=0;t<n.size;t++)e.push({get:()=>n.getItem(t),set:e=>n.setItem(t,e)})
const o=t.getComponent("minecraft:equippable")
if(o)for(const t of EQUIP_SLOTS)e.push({get:()=>o.getEquipment(t),set:e=>o.setEquipment(t,e)})
return e}export function carriedItems(t){const e=[]
for(const n of E(t)){const t=n.get()
t&&e.push(t)}return e}const S=new Map
function C(t,n,o,s){if(p(t,"all"))return!1
const i=`${t.id}|${n}`,r=o.map(t=>`${t.item.typeId}:${t.note??""}`).join(","),m=S.get(i),c=e.currentTick
if(m&&m.sig===r&&c-m.tick<1200)return!1
const a=l(t,n,o.length>1?`${s} +${o.length-1} more`:s)
return a||"block"===f(n).action?S.delete(i):S.set(i,{sig:r,tick:c}),a}export function forgetScanState(t){for(const e of S.keys())e.startsWith(`${t}|`)&&S.delete(e)}function k(t,e){const o=t.getComponent("minecraft:enchantable")
for(const t of e){o.removeEnchantment(t.type)
try{o.addEnchantment({type:t.type,level:t.max})}catch(t){n("ac.items.enchant.lower",t)}}}function j(t,e,n){const o=t.getComponent("minecraft:inventory")?.container,s=Math.max(1,e.maxAmount)
for(;n>0;){const i=e.clone()
i.amount=Math.min(s,n),n-=i.amount
const r=o?o.addItem(i):i
r&&t.dimension.spawnItem(r,t.location)}}function w(t,e,n){return!(!isIllegalId(t.typeId)||e().has(t.typeId)||isPackItem(t,n))}export function scanInventory(t,e={}){const o={illegal:0,enchant:0,stack:0,removed:[]},i={ill:!e.trusted&&u(t,ILLEGAL),en:u(t,ENCHANT),st:u(t,STACK)}
if(!i.ill&&!i.en&&!i.st)return o
const r={ill:[],en:[],st:[]}
let m
const c=()=>m??=y(t),l=i.ill&&"block"===f(ILLEGAL).action
for(const e of E(t)){const t=e.get()
if(t)if(i.ill&&w(t,c,l))r.ill.push({slot:e,item:t})
else{if(i.en){const n=overEnchants(t)
n.length&&r.en.push({slot:e,item:t,bad:n,note:n.map(t=>`${t.type.id}${t.level}`).join("")})}i.st&&t.amount>t.maxAmount&&r.st.push({slot:e,item:t})}}o.illegal=r.ill.length,o.enchant=r.en.length,o.stack=r.st.length
const p=new Set,d=new Map,h={[ILLEGAL]:[],[ENCHANT]:[],[STACK]:[]},g=(t,e,n)=>{h[t].push({stack:e,amount:n})
const s=o.removed.find(t=>t.id===e.typeId)
s?s.count+=n:o.removed.push({id:e.typeId,count:n})}
if(r.ill.length){const e=r.ill[0]
if(C(t,ILLEGAL,r.ill,`${A(e.item.typeId)} x${e.item.amount}`))for(const t of r.ill)t.slot.set(void 0),g(ILLEGAL,t.item,t.item.amount)}if(r.en.length){const e=r.en[0],n=e.bad[0]
if(C(t,ENCHANT,r.en,`${A(n.type.id)} ${n.level}/${n.max} on ${A(e.item.typeId)}`)){const t="delete"===f(ENCHANT).fix
for(const e of r.en)t?(e.slot.set(void 0),p.add(e.slot),g(ENCHANT,e.item,e.item.amount)):(k(e.item,e.bad),d.set(e.slot,e.item))}}const I=[]
if(r.st.length){const e=r.st[0]
if(C(t,STACK,r.st,`${A(e.item.typeId)} ${e.item.amount}/${e.item.maxAmount}`)){const t="split"===f(STACK).fix
for(const e of r.st){if(p.has(e.slot))continue
const n=e.item.amount-e.item.maxAmount
t||g(STACK,e.item.clone(),n),e.item.amount=e.item.maxAmount,d.set(e.slot,e.item),t&&I.push({item:e.item,extra:n})}}}for(const[t,e]of d)t.set(e)
for(const e of I)j(t,e.item,e.extra)
return o.removed.length&&function(t,e,o){for(const[e,s]of Object.entries(o))if(s.length)try{v(t,e,s,e===ILLEGAL)}catch(t){n("ac.items.taken",t)}const i=e.map(t=>`${t.id} x${t.count}`).join(", ")
try{a("ac",t.name,`items removed: ${i}`)}catch(t){n("ac.items.log",t)}try{t.sendMessage(`§c[AC]§r §7Removed from your inventory: §f${e.map(t=>`${s(t.id)} x${t.count}`).join(", ")} §7(staff can give it back)`)}catch{}}(t,o.removed,h),o}