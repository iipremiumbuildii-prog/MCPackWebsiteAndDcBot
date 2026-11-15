import{addMoney as o,fmtMoney as e,getMoney as r,takeMoney as t,withMoneyReason as n}from"../core/money.js"
import{echestCfg as s,setUnlockedCount as i,slotPrice as c,unlockedCount as a}from"./config.js"
import{SLOTS as l}from"./ids.js"
import{clearLockAt as h,syncPlayer as u}from"./slots.js"
export const REASON="ender chest slot"
const f=o=>({ok:!1,reason:o})
export function buySlot(d,m,p){const g=s()
if(!g.enabled)return f("Ender chest slots are not for sale right now.")
const y=a(d,g)
if(y>=l)return f(`You already have all ${l} ender chest slots.`)
if(m!==y+1)return f("Your ender chest changed while you were looking - open it again.")
const w=c(m,g)
if(w!==p)return f(`The price changed to ${e(w)} while you were looking - open it again.`)
if(!n(REASON,()=>t(d,p)))return f(`Slot ${m} costs ${e(p)} - you have ${e(r(d))}.`)
try{i(d,m)}catch(e){throw n(`${REASON} refund`,()=>o(d,p,!1)),e}return h(d,m-1),u(d,g),{ok:!0,slot:m}}