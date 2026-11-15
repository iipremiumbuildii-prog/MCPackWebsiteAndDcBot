import{warnThrottled as e}from"../core/events.js"
import{addMoney as t,canAfford as n,fmtMoney as o,getMoney as r,roundMoney as i,takeMoney as a,withMoneyReason as d}from"../core/money.js"
import{info as s,ok as c}from"../core/ui.js"
import{bumpStat as f,flushAh as u}from"./ah.js"
import{flushBox as m,onlinePlayer as l,oweItem as h}from"./box.js"
import{mcfg as p,now as y}from"./config.js"
import{creativeBlocked as g,enchantText as $,inventoryOf as b,itemLabel as v,sameItem as T,snap as x,tradeUnsafeReason as w}from"./items.js"
const N=new Map,k=new Map,M=new Map
let q=1
const j=e=>({ok:!1,error:e}),I=(e,t)=>`${e}>${t}`,Y=e=>d("trade",e)
function O(e,t,n=!1){const o=l(e)
o&&(n?c(o,t):s(o,t))}function S(e,t){return{pid:e,name:t,slots:[],money:0,ready:!1}}export function sessionOf(e){return k.get(e)}export function sidesOf(e,t){return e.a.pid===t?[e.a,e.b]:[e.b,e.a]}export function incomingRequests(e){const t=y()
return[...N.values()].filter(n=>n.to===e&&n.expires>t)}export function offerText(e){const t=e.slots.map(({snap:e})=>{const t=$(e)
return`§f${v(e)}${t?` §d(${t})`:""}${e.damage?" §c(used)":""}`})
return e.money>0&&t.push(`§a${o(e.money)}`),t.length?t.join("\n"):"§8nothing yet"}export function requestTrade(e,t){const n=p()
if(!n.tradeEnabled)return j("Trading is turned off on this server.")
if(!t||!t.isValid)return j("That player is not online.")
if(e.id===t.id)return j("You cannot trade with yourself.")
if(g(e))return j("Switch to survival to trade.")
if(k.has(e.id))return j("You are already trading. Finish or cancel that trade first (/trade).")
if(k.has(t.id))return j(`${t.name} is already trading with someone.`)
const o=N.get(I(t.id,e.id))
if(o&&o.expires>y())return acceptTrade(e,t.id)
const r=M.get(e.id),i=1e3*Math.max(0,Number(n.tradeCooldown)||0)
if(void 0!==r&&y()-r<i)return j(`Wait ${Math.ceil((i-(y()-r))/1e3)}s before sending another trade request.`)
M.set(e.id,y())
const a={from:e.id,fromName:e.name,to:t.id,toName:t.name,expires:y()+1e3*Math.max(10,Number(n.tradeRequestSeconds)||60)}
return N.set(I(e.id,t.id),a),{ok:!0,request:a}}export function acceptTrade(e,t){const n=I(t,e.id),o=N.get(n)
if(N.delete(n),!o||o.expires<=y())return j("That trade request has expired.")
if(!p().tradeEnabled)return j("Trading is turned off on this server.")
if(g(e))return j("Switch to survival to trade.")
if(!l(t))return j(`${o.fromName} is no longer online.`)
if(k.has(e.id)||k.has(t))return j("One of you is already trading.")
for(const[n,o]of N)[o.from,o.to].some(n=>n===t||n===e.id)&&N.delete(n)
const r={id:q++,a:S(t,o.fromName),b:S(e.id,e.name),version:1,touched:y()}
return k.set(t,r),k.set(e.id,r),{ok:!0,session:r,accepted:!0}}export function declineTrade(e,t){return N.get(I(t,e.id))?(N.delete(I(t,e.id)),O(t,`${e.name} declined your trade request.`),{ok:!0}):j("That trade request is gone.")}export function setOffer(e,t,a){const d=k.get(e.id)
if(!d)return j("You are not trading with anyone.")
const[s,c]=sidesOf(d,e.id),f=b(e)
if(!f)return j("Your inventory could not be read.")
const u=[]
for(const e of[...new Set(t)].sort((e,t)=>e-t)){if(!Number.isInteger(e)||e<0||e>=f.size)return j("That is not an inventory slot.")
const t=f.getItem(e)
if(!t)return j(`Slot ${e+1} is empty now.`)
const n=w(t)
if(n)return j(n)
u.push({slot:e,snap:x(t)})}const m=i(Number(a)||0)
return!Number.isFinite(m)||m<0?j("Enter an amount of money of 0 or more."):m>0&&!n(e,m)?j(`You only have ${o(r(e))}.`):(s.slots=u,s.money=m,d.a.ready=!1,d.b.ready=!1,d.version++,d.touched=y(),O(c.pid,`§f${s.name}§7 changed their offer - look again before confirming (§f/trade§7).`),{ok:!0})}export function confirmTrade(e,t){const n=k.get(e.id)
if(!n)return j("You are not trading with anyone.")
if(t!==n.version)return j("The trade changed since you looked at it. Check it again, then confirm.")
const[o,r]=sidesOf(n,e.id)
return o.slots.length||o.money||r.slots.length||r.money?(o.ready=!0,n.touched=y(),r.ready?executeTrade(n):(O(r.pid,`§f${o.name}§7 confirmed the trade. Open §f/trade§7 to check it and confirm.`),{ok:!0,done:!1})):j("Nobody has offered anything yet.")}function C(e,t){const r=b(e)
if(!r)return`${t.name}'s inventory could not be read.`
if(g(e))return`${t.name} is in creative mode.`
for(const{slot:e,snap:n}of t.slots){const o=r.getItem(e)
if(!o||!T(x(o),n)||w(o))return`${t.name}'s offer changed (slot ${e+1} no longer holds ${v(n)}§r).`}return t.money>0&&!n(e,t.money)?`${t.name} no longer has ${o(t.money)}.`:void 0}function E(e,t,n){const o=b(e),r=(o?.emptySlotsCount??0)+t.slots.length
if(!(r>=n.slots.length))return`${t.name} needs ${n.slots.length-r} more free inventory slot(s).`}function B(e,t){const n=e.getItem(t)
return e.setItem(t,void 0),n}function F(t,n,o){const r=b(t)
let i=n
try{i=r?r.addItem(n):n}catch(t){e("market.trade.addItem",t),i=n}i&&(h(t.id,t.name,x(i),`Trade with ${o}`),m())}export function executeTrade(e){const n=l(e.a.pid),o=l(e.b.pid)
if(!n||!o)return R(e,"The other player left - the trade was cancelled. Nothing moved."),j("The other player left.")
const r=C(n,e.a)??C(o,e.b)??E(n,e.a,e.b)??E(o,e.b,e.a)
if(r)return R(e,`§c${r} The trade was cancelled and nothing moved.`),j(r)
if(e.a.money>0&&!Y(()=>a(n,e.a.money)))return R(e,"§cThe trade was cancelled and nothing moved."),j("Money check failed.")
if(e.b.money>0&&!Y(()=>a(o,e.b.money)))return e.a.money>0&&Y(()=>t(n,e.a.money,!1)),R(e,"§cThe trade was cancelled and nothing moved."),j("Money check failed.")
const i=b(n),d=b(o),s=e.a.slots.map(({slot:e})=>B(i,e)).filter(Boolean),c=e.b.slots.map(({slot:e})=>B(d,e)).filter(Boolean)
for(const t of c)F(n,t,e.b.name)
for(const t of s)F(o,t,e.a.name)
return e.b.money>0&&Y(()=>t(n,e.b.money,!1)),e.a.money>0&&Y(()=>t(o,e.a.money,!1)),R(e),f("trades"),u(),O(n.id,`Trade with ${o.name} complete.`,!0),O(o.id,`Trade with ${n.name} complete.`,!0),{ok:!0,done:!0}}function R(e,t){k.get(e.a.pid)===e&&k.delete(e.a.pid),k.get(e.b.pid)===e&&k.delete(e.b.pid),t&&(O(e.a.pid,t),O(e.b.pid,t))}export function cancelTrade(e){const t=k.get(e.id)
return t?(R(t,`§c${e.name} cancelled the trade. Nothing moved.`),{ok:!0}):j("You are not trading with anyone.")}export function onTradeLeave(e,t,n="left"){for(const[t,n]of N)n.from!==e&&n.to!==e||N.delete(t)
M.delete(e)
const o=k.get(e)
o&&R(o,`§c${t??"The other player"} ${n} - the trade was cancelled. Nothing moved.`)}export function sweepTrades(){const e=y()
for(const[t,n]of N)n.expires>e||(N.delete(t),O(n.from,`Your trade request to ${n.toName} expired.`))
const t=6e4*Math.max(1,Number(p().tradeIdleMinutes)||5)
for(const n of new Set(k.values()))e-n.touched>=t&&R(n,"The trade timed out. Nothing moved.")}