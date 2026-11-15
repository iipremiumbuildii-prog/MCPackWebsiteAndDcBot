import{world as e}from"@minecraft/server"
import{getGenType as t}from"../gens/registry.js"
import{giveEggs as r}from"../gens/place.js"
import{buildItem as n,snapshotItem as o}from"../world/kits.js"
import{warnThrottled as a}from"./events.js"
import{addMoney as i,fmtMoney as m}from"./money.js"
import{commas as c,prettyId as s,roundMoney as u}from"./util.js"
const d=new Map
export function registerRewardType(e,t){d.set(e,t)}export function rewardTypes(){return[...d.entries()].map(([e,t])=>({type:e,...t}))}export function runRewardCommand(t,r){const n=String(r??"").trim().replace(/^\//,"").replaceAll("{player}",function(e){return`"${String(e.name).replace(/"/g,"")}"`}(t))
if(!n)return!1
try{return e.getDimension("overworld").runCommand(n),!0}catch(e){return a(`rewards.command ${n.slice(0,40)}`,e),!1}}export function giveReward(e,o){try{switch(o?.type){case"money":return i(e,Math.max(0,u(o.amount??0)||0),!1),!0
case"item":{const t=n(o.item)
return!!t&&(function(e,t){const r=e.getComponent("minecraft:inventory")?.container,n=r?r.addItem(t):t
n&&e.dimension.spawnItem(n,e.location)}(e,t),!0)}case"egg":return!!t(o.gen)&&(r(e,o.gen,Math.max(1,Math.floor(o.amount??1))),!0)
case"command":return runRewardCommand(e,o.command)
default:{const t=d.get(o?.type)
return!!t&&!1!==t.give(e,o)}}}catch(e){return a(`rewards.give ${o?.type}`,e),!1}}export function giveRewards(e,t){let r=0
for(const n of t??[])giveReward(e,n)&&r++
return r}export function describeReward(e){switch(e?.type){case"money":return`§a${m(u(e.amount??0)||0)}`
case"item":{const t=e.item??{},r=t.nameTag||s(t.typeId??"?")
return`§f${c(t.amount??1)}x ${r}§r`}case"egg":{const r=t(e.gen)
return`§e${c(e.amount??1)}x ${r?r.name:e.gen} Generator`}case"command":return`§d${e.label||`/${String(e.command??"").slice(0,32)}`}`
default:{const t=d.get(e?.type)
return t?t.describe(e):`§8(unknown reward "${e?.type}")`}}}export function describeRewards(e){return(e??[]).map(describeReward).join("§7, ")||"§8nothing"}export function rollReward(e,t=Math.random){const r=(e??[]).filter(e=>(e.weight??1)>0),n=r.reduce((e,t)=>e+(t.weight??1),0)
if(!r.length||n<=0)return
let o=t()*n
for(const e of r)if(o-=e.weight??1,o<0)return e
return r[r.length-1]}export function chanceOf(e,t){const r=(e??[]).reduce((e,t)=>e+Math.max(0,t.weight??1),0)
if(r<=0)return"0%"
const n=Math.max(0,t.weight??1)/r*100
return`${n<10?n.toFixed(1):Math.round(n)}%`}export function itemRewardFromHand(e){const t=e.getComponent("minecraft:inventory")?.container,r=t?.getItem(e.selectedSlotIndex)
if(r)return{type:"item",item:o(r)}}