import{registerRewardType as s}from"../core/rewards.js"
import{info as o,modal as r}from"../core/ui.js"
import{classById as e}from"./data.js"
import{paidClasses as a}from"./prices.js"
import{unlockPaidClass as n}from"./shrines.js"
function t(s){const o=e(String(s?.class??"").toLowerCase())
return o?.paid?o:void 0}export function giveClassUnlock(s,r){const e=t(r)
if(!e)return!1
const a=n(s,e)
return a.already&&o(s,`You already have the ${e.color}${e.name}§7 unlock - swear its oath at its shrine or from My Class.`),a.ok}export function describeClassUnlock(s){const o=t(s)
return o?`${o.color}${o.name}§d class unlock`:`§8(unknown paid class "${s?.class}")`}s("classunlock",{label:"Class unlock",give:giveClassUnlock,describe:describeClassUnlock,pick:async function(s){const o=a()
if(!o.length)return
const e=await r(s,{title:"Add a class unlock",fields:[{key:"c",type:"dropdown",label:"Paid class (the player still swears the oath at its shrine)",options:o.map(s=>`${s.color}${s.name}`)}]}),n=e?o[e.c]:void 0
return n?{class:n.id}:void 0}})
