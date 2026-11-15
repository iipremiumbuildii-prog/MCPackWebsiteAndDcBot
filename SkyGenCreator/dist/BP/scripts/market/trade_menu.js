import{world as e}from"@minecraft/server"
import{fmtMoney as t,getMoney as n}from"../core/money.js"
import{err as o,flow as r,info as i,menu as a,modal as s,ok as d}from"../core/ui.js"
import{parseAmount as c}from"../core/util.js"
import{onlinePlayer as f}from"./box.js"
import{inventoryOf as m,itemLabel as u,snap as l,tradeUnsafeReason as y}from"./items.js"
import{acceptTrade as p,cancelTrade as h,confirmTrade as w,declineTrade as b,incomingRequests as g,offerText as $,requestTrade as v,sessionOf as x,setOffer as k,sidesOf as T}from"./trade.js"
export function openTradeMenu(t,n){if(x(t.id))return openTradeWindow(t,n)
const r=()=>openTradeMenu(t,n),i=g(t.id)
return a(t,{title:"§lTrade",body:"§7Swap items and money safely. Both players see both offers and both confirm; at the moment of the swap everything is checked again, and if anything changed nothing moves.",buttons:[{text:"§aSend a trade request",run:()=>async function(t,n){const r=e.getAllPlayers().filter(e=>e.id!==t.id)
if(!r.length)return o(t,"Nobody else is online."),n()
const i=await s(t,{title:"Trade with",fields:[{key:"who",type:"dropdown",label:"Player",options:r.map(e=>e.name)}]})
return i?sendRequest(t,r[i.who]):n()}(t,r)},...i.map(e=>({text:`§fAccept ${e.fromName}\n§8wants to trade with you`,run:()=>W(t,e.from,n)}))],back:n})}export function sendRequest(e,t){const n=v(e,t)
return n.ok?n.accepted?j(n.session):(d(e,`Trade request sent to ${t.name}.`),i(t,`§f${e.name}§7 wants to trade with you - §f/trade ${e.name}§7 to accept.`),void r(t,t=>async function(e,t,n){return await a(e,{title:"Trade request",body:`§f${n}§r wants to trade with you.`,buttons:[{text:"§aAccept",run:()=>W(e,t)},{text:"§cDecline",run:()=>{b(e,t)}}]})}(t,e.id,e.name))):o(e,n.error)}function W(e,t,n){const r=p(e,t)
return r.ok?j(r.session):(o(e,r.error),n?.())}function j(e){for(const t of[e.a,e.b]){const n=f(t.pid)
if(!n)continue
const o=t===e.a?e.b:e.a
d(n,`Trading with ${o.name}. Add your items and money, then confirm.`),r(n,e=>openTradeWindow(e))}}const q=e=>e.ready?"§aconfirmed":"§7not confirmed"
export function openTradeWindow(e,r){const d=x(e.id)
if(!d)return i(e,"You are not trading with anyone."),r?.()
const[f,p]=T(d,e.id),b=d.version,g=()=>openTradeWindow(e,r)
return a(e,{title:`§lTrade with ${p.name}`,body:`§6You give:\n${$(f)}\n\n§6${p.name} gives:\n${$(p)}\n\n§7You: ${q(f)}§7   ${p.name}: ${q(p)}\n\n§8When both confirm, every item and the money are checked again. If anything changed, the trade is cancelled and nothing moves.`,buttons:[{text:"Edit my offer",run:()=>async function(e,r){const i=x(e.id)
if(!i)return
const[a]=T(i,e.id),d=m(e)
if(!d)return r()
const f=[]
for(let e=0;e<d.size;e++){const t=d.getItem(e)
t&&!y(t)&&f.push({slot:e,label:u(l(t))})}const p=new Set(a.slots.map(e=>e.slot)),h=await s(e,{title:"Your offer",fields:[...f.map((e,t)=>({key:`s${t}`,type:"toggle",label:`§f${e.label} §8(slot ${e.slot+1})`,value:p.has(e.slot)})),{key:"money",type:"text",label:`Money to add (you have ${t(n(e))})`,value:String(a.money||0)}],submit:"Save offer"})
if(!h)return r()
const w=f.filter((e,t)=>h[`s${t}`]).map(e=>e.slot),b=""===h.money?0:c(h.money)
if(!Number.isFinite(b)||b<0)return o(e,`"${h.money}" is not an amount.`),r()
const g=k(e,w,b)
return g.ok||o(e,g.error),r()}(e,g)},f.ready?{text:"§7Waiting for them\n§8tap to refresh",run:g}:{text:"§aConfirm trade",run:()=>function(e,t){const n=w(e,t)
if(!n.ok)return o(e,n.error)
n.done||i(e,"Confirmed. Waiting for the other player to confirm.")}(e,b)},{text:"§cCancel trade",run:()=>function(e){const t=h(e)
t.ok||o(e,t.error)}(e)}],back:r})}