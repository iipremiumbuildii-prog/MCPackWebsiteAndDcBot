import{USG_GEN_TYPES as e}from"../gens/defaults_usg.js"
import{PRESET_CRATES as n}from"./presets_data.js"
export const DUST_VALUE=50
export const ITEM_VALUE={"minecraft:cooked_beef":5,"minecraft:experience_bottle":62.5,"minecraft:golden_apple":1250,"minecraft:iron_chestplate":6e3,"minecraft:diamond_chestplate":4e4,"minecraft:diamond_sword":9e3,"minecraft:enchanting_table":2500,"sg:summon_wraith":2e3,"sg:summon_colossus":2500}
export const ENCHANTED_VALUE={"minecraft:iron_pickaxe|efficiency:2,unbreaking:2":6e3,"minecraft:diamond_pickaxe|efficiency:3,unbreaking:2":3e4,"minecraft:diamond_pickaxe|efficiency:5,unbreaking:3":12e4,"minecraft:diamond_pickaxe|efficiency:5,fortune:3,unbreaking:3":4e5,"minecraft:netherite_pickaxe|efficiency:5,mending:1,unbreaking:3":9e5,"minecraft:diamond_axe|efficiency:5,unbreaking:3":9e4,"minecraft:diamond_sword|sharpness:5,unbreaking:3":12e4}
export const PASS_VALUE_PER_HOUR={haste:25e3,autosell:5e4,keepinv:25e4/24}
export function enchantKey(e){const n=(e?.enchants??[]).map(e=>`${String(e.id).replace(/^minecraft:/,"")}:${e.level}`).sort()
return`${e?.typeId}|${n.join(",")}`}const t=n=>e.find(e=>e.id===n)?.price??NaN
export function rewardValue(e,n,r=t){const a=Math.max(1,Math.floor(Number(e?.amount??e?.item?.amount??1)))
switch(e?.type){case"money":return Number(e.amount)
case"egg":return r(e.gen)*a
case"key":return n(e.crate)*a
case"classdust":return 50*a
case"perk":return(PASS_VALUE_PER_HOUR[e.perk]??NaN)*Math.max(1,Math.floor(Number(e.hours)||0))
case"item":{const n=e.item??{}
return n.enchants?.length?ENCHANTED_VALUE[enchantKey(n)]??NaN:(ITEM_VALUE[n.typeId]??NaN)*Math.max(1,Math.floor(Number(n.amount)||1))}default:return NaN}}export function crateEV(e,n,t){const r=e.rewards.reduce((e,n)=>e+Math.max(0,n.weight??1),0)
return r>0?e.rewards.reduce((e,a)=>e+rewardValue(a,n,t)*Math.max(0,a.weight??1)/r,0):0}export function evTable(e=n,t){const r=new Map(e.map(e=>[e.id,e])),a=new Map,i=new Set,c=e=>{if(a.has(e))return a.get(e)
const n=r.get(e)
if(!n||i.has(e))return NaN
i.add(e)
const o=crateEV(n,c,t)
return i.delete(e),a.set(e,o),o}
return Object.fromEntries(e.map(e=>[e.id,c(e.id)]))}export function presetTable(e){const t=evTable(n,e)
return n.map(e=>({id:e.id,name:e.name,keyPrice:e.keyPrice,ev:Math.round(t[e.id]),ratio:e.keyPrice>0?Math.round(e.keyPrice/t[e.id]*100)/100:0}))}