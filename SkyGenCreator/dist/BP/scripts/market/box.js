import{world as e}from"@minecraft/server"
import{Store as t}from"../core/db.js"
import{warnThrottled as o}from"../core/events.js"
import{addMoney as n,fmtMoney as r,MAX_MONEY as i,withMoneyReason as s}from"../core/money.js"
import{info as a}from"../core/ui.js"
import{commas as m,roundMoney as c}from"../core/util.js"
import{now as u}from"./config.js"
import{build as l,inventoryOf as d}from"./items.js"
const f=new t("market_box",()=>({seq:0,boxes:{}}))
function x(e,t){const o=f.data.boxes,n=o[e]??={n:t??"?",money:0,earned:0,items:[],log:[]}
return t&&(n.n=t),n}function y(e){const t=f.data.boxes[e]
!t||t.money||t.items.length||t.log.length||delete f.data.boxes[e]}export function flushBox(){f.flush()}export function peekBox(e){return f.data.boxes[e]}export function allBoxes(){return Object.entries(f.data.boxes).map(([e,t])=>({pid:e,...t}))}export function onlinePlayer(t){return e.getAllPlayers().find(e=>e.id===t)}export function oweMoney(e,t,o,n=!0){const r=c(Number(o))
if(!Number.isFinite(r)||r<=0)return
const s=x(e,t)
s.money=Math.min(i,c(s.money+r)),n&&(s.earned=Math.min(s.money,c((s.earned??0)+r))),f.save()}export function oweItem(e,t,o,n){const r=x(e,t)
f.data.seq=(f.data.seq??0)+1
const i=`c${f.data.seq.toString(36)}`
return r.items.push({id:i,item:o,note:String(n??"").slice(0,60),at:u()}),f.save(),i}export function notify(e,t,o){const n=onlinePlayer(e)
if(n)return void a(n,o)
const r=x(e,t)
r.log.push(o),r.log.length>8&&r.log.splice(0,r.log.length-8),f.save()}export function creditBoxMoney(e){const t=f.data.boxes[e.id]
if(!(t&&t.money>0))return 0
const o=t.money,r=Math.min(t.earned??0,o)
return t.money=0,t.earned=0,y(e.id),f.flush(),s("market payout",()=>{r>0&&n(e,r,!0),o-r>0&&n(e,o-r,!1)}),o}export function settle(e){const t=onlinePlayer(e)
return t?creditBoxMoney(t):0}function p(e,t){const n=d(e)
if(!n)return t
try{return n.addItem(t)}catch(e){return o("market.addItem",e),t}}export function giveOrBox(e,t,o){const n=l(t),r=n?p(e,n):void 0
return n&&!r?"inventory":(oweItem(e.id,e.name,n?{...t,amount:r.amount}:t,o),f.flush(),"box")}export function claimItem(e,t){const o=f.data.boxes[e.id],n=o?o.items.findIndex(e=>e.id===t):-1
if(n<0)return{ok:!1,error:"That item is no longer in your collection box."}
const r=o.items[n],i=l(r.item)
if(!i)return{ok:!1,error:"That item cannot be made any more (its add-on may be gone). Ask an admin."}
const s=d(e)
if((!s||0===s.emptySlotsCount)&&void 0===s?.find(i))return{ok:!1,error:"Your inventory is full."}
const a=r.item.amount
o.items.splice(n,1)
const m=p(e,i)
m&&o.items.splice(n,0,{...r,item:{...r.item,amount:m.amount}}),y(e.id),f.flush()
const c=a-(m?.amount??0)
return c>0?{ok:!0,given:c,left:m?.amount??0}:{ok:!1,error:"Your inventory is full."}}export function claimAll(e){const t=creditBoxMoney(e)
let o=0
const n=(f.data.boxes[e.id]?.items??[]).map(e=>e.id)
for(const t of n){const n=claimItem(e,t)
if(n.ok&&o++,!n.ok||n.left)break}return{money:t,items:o,left:f.data.boxes[e.id]?.items.length??0}}export function onJoin(e){const t=f.data.boxes[e.id]
if(!t)return
const o=t.log.splice(0),n=creditBoxMoney(e)
if(o.length){a(e,"§6While you were away:")
for(const t of o)e.sendMessage(` §8- §7${t}`)}n>0&&a(e,`§a${r(n)}§7 from the market was added to your balance.`)
const i=f.data.boxes[e.id]
i?.items.length&&a(e,`§f${m(i.items.length)}§7 item(s) are waiting in your collection box: §f/ah collect`),y(e.id),f.flush()}export function boxSummary(e){const t=f.data.boxes[e]
return{money:t?.money??0,items:t?.items.length??0}}export function clearBox(e){return!!f.data.boxes[e]&&(delete f.data.boxes[e],f.flush(),!0)}