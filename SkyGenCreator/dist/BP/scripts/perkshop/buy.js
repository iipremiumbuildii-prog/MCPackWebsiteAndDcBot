import{addMoney as e,fmtMoney as r,getMoney as o,takeMoney as n,withMoneyReason as t}from"../core/money.js"
import{duration as a}from"../core/util.js"
import{getRank as s,listRanks as i}from"../eco/ranks.js"
import{levelPrice as u,MAX_PASS_HOURS as l,perkCfg as c,perkDef as f,roman as p}from"./catalog.js"
import{activePass as h,addPass as m,now as k,ownedLevel as d,setOwnedLevel as g}from"./perks.js"
const w="perk shop",$=36e5
function y(e){return{ok:!1,reason:e}}export function rankAllowed(e,r){return!r.ranks.length||r.ranks.includes(s(e).id)}export function rankNames(e){const r=new Map(i().map(e=>[e.id,e.name]))
return e.map(e=>r.get(e)??e).join(", ")}function v(e,r){const o=f(r),n=c(r)
return o&&n?.enabled?rankAllowed(e,n)?{def:o,cfg:n}:{error:`Only these ranks can buy ${o.name}: ${rankNames(n.ranks)}.`}:{error:"That perk is not for sale right now."}}function b(a,s,i){if(!t(w,()=>n(a,s)))return y(`You need ${r(s)} for that - you have ${r(o(a))}.`)
try{i()}catch(r){throw t(w,()=>e(a,s,!1)),r}return{ok:!0}}export function buyLevel(e,o,n,t){const{def:a,cfg:s,error:i}=v(e,o)
if(i)return y(i)
const l=d(e,o)
if(l>=n)return y(`You already own ${a.name} ${p(l)}.`)
if(l!==n-1)return y("Your perk level changed while you were looking - open the shop again.")
if(n>s.maxLevel)return y(`${a.name} ${p(n)} is not for sale.`)
const c=u(s,n)
return c!==t?y(`The price changed to ${r(c)} while you were looking - open the shop again.`):b(e,t,()=>g(e,o,n))}export function passProblem(e,r,o){const n=f(r),t=d(e,r)
if(t>=o.level)return`You already own ${n.name} ${p(t)} for good.`
const s=h(e,r)
if(s&&s.l!==o.level)return`You already have a ${n.name} ${p(s.l)} pass running - let it run out first.`
const i=s?s.u-k():0
return i+o.hours*$>l*$?`A pass can run for at most ${l/24} days at a time (${a(i/1e3)} left now).`:void 0}export function buyPass(e,r,o,n){const{cfg:t,error:a}=v(e,r)
if(a)return y(a)
const s=t.passes[o]
if(!s||s.hours!==n.hours||s.price!==n.price||s.level!==n.level)return y("That pass changed while you were looking - open the shop again.")
const i=passProblem(e,r,s)
return i?y(i):b(e,s.price,()=>{const o=m(e,r,s.level,s.hours)
if(!o.ok)throw new Error(o.reason)})}