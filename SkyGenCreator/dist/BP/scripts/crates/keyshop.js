import{fmtMoney as e,getMoney as o,roundMoney as t,takeMoney as r,withMoneyReason as a}from"../core/money.js"
import{confirm as n,err as y,menu as i,modal as s,ok as c}from"../core/ui.js"
import{commas as u}from"../core/util.js"
import{giveKeys as f}from"./keys.js"
import{displayName as p,getCrate as h,keyName as m,keysForSale as k,listCrates as l,plainName as $}from"./store.js"
export const SHOP_MAX=64
export const KEYSHOP_BUTTONS={open:"§aKey Shop",fromCrate:"§aBuy 1-64 keys"}
export function crateKeysForSale(){return l().filter(k)}function b(o,t,r,a){return o.isValid?t?!Number.isInteger(r)||r<1||r>64?"Pick 1 to 64 keys.":k(t)?t.keyPrice!==a?`The key price changed to ${e(t.keyPrice)}. Look again before you buy.`:void 0:`Keys for the ${$(t)} crate are not for sale right now.`:"That crate no longer exists.":"You left."}export function buyKeyItems(n,i,s,p){const k=h(i),l=b(n,k,s,p)
if(l)return y(n,l),!1
const $=t(k.keyPrice*s)
return a(`crate keys ${k.id}`,()=>r(n,$))?(f(n,k,s),c(n,`Bought §6${u(s)}x ${m(k)}§a for ${e($)}.`),!0):(y(n,`That costs ${e($)} - you have ${e(o(n))}.`),!1)}export async function buyKeysFlow(r,a){const i=h(a),c=i?.keyPrice,f=b(r,i,1,c)
if(f)return y(r,f),!1
const p=await s(r,{title:`Buy ${m(i)}s`,fields:[{key:"n",type:"slider",label:`How many? §a${e(c)}§r each - you have §a${e(o(r))}`,min:1,max:64,value:1}]})
if(!p)return!1
const k=Math.floor(Number(p.n)),l=t(c*k),$=o(r)
return $<l?(y(r,`${u(k)} keys cost ${e(l)} - you have ${e($)}.`),!1):!!await n(r,"Buy crate keys",`Buy §6${u(k)}x ${m(i)}§r for §a${e(l)}§r?\n\n§7You have §a${e($)}§7. The keys go in your inventory (what does not fit drops at your feet). Use one on its crate to open it.`,"Buy")&&buyKeyItems(r,a,k,c)}export function openKeyShop(o,t){const r=crateKeysForSale()
return i(o,{title:"Key Shop",body:r.length?"§7Buy crate keys with your money, 1 to 64 at a time. Tap a crate's preview to see what it can give.":"§7No crate keys are for sale right now.",buttons:r.map(r=>({text:`${p(r)}\n§a${e(r.keyPrice)} §7a key`,run:async()=>(await buyKeysFlow(o,r.id),openKeyShop(o,t))})),back:t})}