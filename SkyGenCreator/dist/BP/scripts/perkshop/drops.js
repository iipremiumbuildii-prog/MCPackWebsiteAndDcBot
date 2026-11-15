import{ItemStack as e,world as t}from"@minecraft/server"
import{every as o,warnThrottled as r}from"../core/events.js"
import{fmtMoney as n}from"../core/money.js"
import{commas as a}from"../core/util.js"
import{getPrice as c}from"../eco/prices.js"
import{addTagPriceAlias as i,sellStacks as s}from"../eco/sell.js"
import{addGenDropHandler as m}from"../gens/mine.js"
import{DOUBLE_CHANCE as p}from"./catalog.js"
import{activeLevel as f}from"./perks.js"
export const SMELTS={"minecraft:raw_iron":"minecraft:iron_ingot","minecraft:raw_gold":"minecraft:gold_ingot","minecraft:raw_copper":"minecraft:copper_ingot","minecraft:iron_ore":"minecraft:iron_ingot","minecraft:gold_ore":"minecraft:gold_ingot","minecraft:copper_ore":"minecraft:copper_ingot","minecraft:deepslate_iron_ore":"minecraft:iron_ingot","minecraft:deepslate_gold_ore":"minecraft:gold_ingot","minecraft:deepslate_copper_ore":"minecraft:copper_ingot","minecraft:ancient_debris":"minecraft:netherite_scrap","minecraft:cobblestone":"minecraft:stone","minecraft:cobbled_deepslate":"minecraft:deepslate","minecraft:sand":"minecraft:glass","minecraft:red_sand":"minecraft:glass","minecraft:clay_ball":"minecraft:brick",...Object.fromEntries(["oak","spruce","birch","jungle","acacia","dark_oak","mangrove","cherry","pale_oak"].map(e=>[`minecraft:${e}_log`,"minecraft:charcoal"]))}
i((e,t)=>SMELTS[e]===t)
let l=Math.random
export function setDropRandom(e){l="function"==typeof e?e:Math.random}export function doubleDrops(e,t){const o=p[t]??0
return o<=0||!(l()<o)?e:[...e,...e.map(e=>e.clone())]}function u(t){const o=SMELTS[t.typeId]
if(!o||!function(e,t){const o=c(e)
return o<=0||c(t)>=o}(t.typeId,o))return[t]
const r=[]
let n=t.amount
for(;n>0;){const a=new e(o,1)
a.amount=Math.min(n,a.maxAmount),n-=a.amount,t.nameTag&&(a.nameTag=t.nameTag),a.setLore(t.getLore()),r.push(a)}return r}export function smeltStacks(e){const t=[]
for(const o of e)try{t.push(...u(o))}catch(e){r("perkshop.autosmelt",e),t.push(o)}return t}const d=new Map
function _(){for(const[e,t]of d)if(d.delete(e),t.player.isValid)try{t.player.onScreenDisplay.setActionBar(`§aAuto-sold §f${a(t.count)}§a items for §f${n(t.total)}`)}catch(e){r("perkshop.autosell.summary",e)}}export function startDropPerks(){o(100,"perkshop.autosell.summary",_)}t.afterEvents.playerLeave.subscribe(e=>d.delete(e.playerId))
export function handleGenDrops(e,t){let o=t
const r=f(e,"doubledrops")
return r>0&&(o=doubleDrops(o,r)),f(e,"autosmelt")>0&&(o=smeltStacks(o)),f(e,"autosell")>0&&(o=function(e,t){const o=s(e,t)
if(o.count>0){const t=d.get(e.id)??{player:e,count:0,total:0}
t.player=e,t.count+=o.count,t.total+=o.total,d.set(e.id,t)}return o.kept}(e,o)),o}m(handleGenDrops,function(e){return f(e,"doubledrops")>0||f(e,"autosmelt")>0||f(e,"autosell")>0})
