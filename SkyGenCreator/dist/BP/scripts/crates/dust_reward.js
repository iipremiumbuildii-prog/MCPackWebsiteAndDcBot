import{addMoney as s,fmtMoney as o}from"../core/money.js"
import{registerRewardType as t}from"../core/rewards.js"
import{info as r}from"../core/ui.js"
import{commas as e}from"../core/util.js"
import{dustStack as n}from"../classes/forge.js"
import{getClassId as a}from"../classes/state.js"
import{DUST_VALUE as m}from"./presets_ev.js"
export const DUST_REWARD_MAX=640
function i(s){return Math.max(1,Math.min(640,Math.floor(Number(s?.amount)||1)))}export function giveClassDust(t,i){const c=a(t)
if(!c){const n=i*m
return s(t,n,!1),r(t,`You have no class yet, so your ${e(i)} class dust became §a${o(n)}§7.`),!0}const u=t.getComponent("minecraft:inventory")?.container
let l=i
for(;l>0;){const s=n(c,Math.min(64,l))
l-=s.amount
const o=u?u.addItem(s):s
o&&t.dimension.spawnItem(o,t.location)}return!0}t("classdust",{label:"Class dust",give:(s,o)=>giveClassDust(s,i(o)),describe:s=>`§b${e(i(s))}x Class Dust §7(your class)`})
