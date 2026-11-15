import{ENCHANTED_VALUE as e,ITEM_VALUE as t,enchantKey as n}from"../crates/presets_ev.js"
import{USG_GEN_TYPES as r}from"../gens/defaults_usg.js"
import{PRESET_KITS as a}from"./kits_presets_data.js"
const o=(e,t)=>({id:`minecraft:${e}`,level:t}),i=(e,t)=>({[`minecraft:${e}_pickaxe`]:t,[`minecraft:${e}_axe`]:t,[`minecraft:${e}_sword`]:t,[`minecraft:${e}_shovel`]:t/2,[`minecraft:${e}_hoe`]:t/2})
export const KIT_ITEM_VALUE={...t,...i("wooden",40),...i("stone",120),...i("iron",1200),...i("diamond",9e3),"minecraft:bow":1500,"minecraft:arrow":10,"minecraft:bread":2.5,"minecraft:oak_planks":60/64,"minecraft:glass":1.875,"minecraft:scaffolding":1.25,"minecraft:sand":.625,"minecraft:dirt":30/64,"minecraft:iron_helmet":3e3,"minecraft:iron_leggings":5e3,"minecraft:iron_boots":2500}
export const KIT_ENCHANTED_VALUE={...e,[n({typeId:"minecraft:diamond_shovel",enchants:[o("efficiency",5),o("unbreaking",3)]})]:6e4}
export const STARTER_ONLY_VALUE={"minecraft:leather_helmet":0,"minecraft:leather_chestplate":0,"minecraft:leather_leggings":0,"minecraft:leather_boots":0}
const c=e=>r.find(t=>t.id===e)?.price??NaN
export function entryValue(e,t=c,r=!1){const a=Math.max(1,Math.floor(Number(e?.amount)||1))
return e?.egg?t(e.egg)*a:e?.enchants?.length?(KIT_ENCHANTED_VALUE[n(e)]??NaN)*a:(KIT_ITEM_VALUE[e?.typeId]??(r?STARTER_ONLY_VALUE[e?.typeId]:void 0)??NaN)*a}export function kitEntries(e){return[...e?.items??[],...Object.values(e?.armor??{})]}export function kitValue(e,t){const n="starter"===e?.id
return kitEntries(e).reduce((e,r)=>e+entryValue(r,t,n),0)}export function kitTable(e){return a.map(t=>{const n=kitValue(t,e)
return{id:t.id,name:t.name,cost:t.cost,value:Math.round(n),ratio:t.cost>0?Math.round(t.cost/n*100)/100:0,cooldown:t.cooldown,about:t.about}})}