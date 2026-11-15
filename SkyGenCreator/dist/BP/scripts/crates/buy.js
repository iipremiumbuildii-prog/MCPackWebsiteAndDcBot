import{fmtMoney as e,getMoney as o,roundMoney as r,takeMoney as t,withMoneyReason as a}from"../core/money.js"
import{confirm as s,err as n,ok as u}from"../core/ui.js"
import{describeKeys as y}from"./keys.js"
import{addVirtualKeys as i,getCrate as c,keyName as f,keysForSale as h,MAX_VIRTUAL as $,plainName as m,virtualKeys as k}from"./store.js"
export const BUY_AMOUNTS=[1,10]
export function buyButtonText(o,t){return`§aBuy ${o} key${1===o?"":"s"} - ${e(r(t*o))}`}function l(o,r,t,a){return o.isValid?r?BUY_AMOUNTS.includes(t)?h(r)?r.keyPrice!==a?`The key price changed to ${e(r.keyPrice)}. Look again before you buy.`:k(o,r.id)+t>$?"You already have as many virtual keys for this crate as you can hold.":void 0:`Keys for the ${m(r)} crate are not for sale right now.`:"Keys are sold 1 or 10 at a time.":"That crate no longer exists.":"You left."}export function buyKeys(s,f,h,$){const m=c(f),k=l(s,m,h,$)
if(k)return n(s,k),!1
const p=r(m.keyPrice*h)
return a("crate keys",()=>t(s,p))?(i(s,m.id,h),u(s,`Bought ${y(m,h,!0)}§a for ${e(p)}.`),!0):(n(s,`That costs ${e(p)} - you have ${e(o(s))}.`),!1)}export async function buyFlow(t,a,u,y){const i=c(a),h=l(t,i,u,y)
if(h)return n(t,h),!1
const $=r(y*u),m=o(t)
return m<$?(n(t,`That costs ${e($)} - you have ${e(m)}.`),!1):!!await s(t,"Buy crate keys",`Buy ${u} ${f(i)}${1===u?"":"s"} for §a${e($)}§r?\n\n§7You have §a${e(m)}§7.\n§7They arrive as §fvirtual keys§7: open them from this crate's form.`,"Buy")&&buyKeys(t,a,u,y)}