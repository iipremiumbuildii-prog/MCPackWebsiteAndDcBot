import{registerRewardType as e}from"../core/rewards.js"
import{err as t,info as s,modal as o,ok as r}from"../core/ui.js"
import{echestCfg as n,setUnlockedCount as a,unlockedCount as i}from"./config.js"
import{SLOTS as l}from"./ids.js"
import{syncPlayer as c}from"./slots.js"
function d(e){const t=Math.floor(Number(e?.slots))
return Number.isFinite(t)?Math.max(1,Math.min(l,t)):1}export function addEchestSlots(e,t){const s=n(),o=i(e,s),r=Math.min(l,o+Math.max(0,Math.floor(t)))
return r>o&&(a(e,r),c(e,s)),{before:o,after:r}}export function giveSlotsReward(e,t){const o=d(t),{before:n,after:a}=addEchestSlots(e,o)
return a===n?(s(e,`You already have all ${l} ender chest slots - the slot reward changed nothing.`),!0):(r(e,`+${a-n} ender chest slot${a-n===1?"":"s"}! You now have ${a}/${l}.${a-n<o?` §7(${l} is the most there is)`:""}`),!0)}export function describeSlotsReward(e){const t=d(e)
return`§b+${t} ender chest slot${1===t?"":"s"}`}e("echestslots",{label:"Ender chest slots",give:giveSlotsReward,describe:describeSlotsReward,pick:async function(e){const s=await o(e,{title:"Add ender chest slots",fields:[{key:"slots",type:"slider",label:`Extra ender chest slots (a player never goes past ${l})`,min:1,max:l,value:2}]})
if(!s)return
const r=Math.floor(Number(s.slots))
if(r>=1&&r<=l)return{slots:r}
t(e,`Pick 1 to ${l} slots.`)}})
