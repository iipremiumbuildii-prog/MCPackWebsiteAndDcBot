import{world as e}from"@minecraft/server"
import{addMoney as t,fmtMoney as r,getMoney as n,MAX_MONEY as i}from"../core/money.js"
import{registerRewardType as a}from"../core/rewards.js"
import{err as c,modal as o}from"../core/ui.js"
import{floorMoney as p,parseAmount as m,roundMoney as s}from"../core/util.js"
import{getPrice as u,setPrice as l}from"../eco/prices.js"
import{addSellExemption as f}from"../eco/sell.js"
import{PERCENT_DEFAULT as b,PULSE_DUST as h,PULSE_PRICE as y}from"./store.js"
const x="sg:koth_pulse_price_set"
function d(e,t){const r=Number(e)
return Number.isFinite(r)?r:t}export function percentAmount(e,t){const r=Math.min(100,Math.max(0,d(t?.percent,b.percent))),n=Math.max(0,s(d(t?.cap,b.cap))||0),a=Math.max(0,s(d(t?.min,b.min))||0)
let c=p(Math.max(0,e)*r/100)
return c=Math.max(c,a),n>0&&(c=Math.min(c,n)),Math.min(i,c)}export function describePercent(e){const t=s(d(e?.cap,b.cap))||0,n=s(d(e?.min,b.min))||0
return`§a${function(e){const t=d(e,b.percent)
return Math.round(100*t)/100+"%"}(e?.percent)} of your balance §7(${r(n)} - ${t>0?r(t):"no cap"})`}a("balancepercent",{label:"% of balance",give:(e,r)=>(t(e,percentAmount(n(e),r),!1),!0),describe:describePercent,pick:async function(e){const t=await o(e,{title:"Add % of balance",fields:[{key:"percent",type:"text",label:"Percent of the player's wallet (0.01 - 100)",value:String(b.percent)},{key:"cap",type:"text",label:"Most it can pay at once (e.g. 250k)",value:"250k"},{key:"min",type:"text",label:"Least it pays, even to a player with nothing",value:String(b.min)}]})
if(!t)return
const r=parseFloat(String(t.percent).replace(",",".").replace("%","")),n=m(t.cap),a=m(t.min)
if(!Number.isFinite(r)||r<.01||r>100)c(e,"The percent must be between 0.01 and 100.")
else{if(!(!Number.isFinite(n)||n<.01||n>i||!Number.isFinite(a)||a<0||a>n))return{percent:Math.round(100*r)/100,cap:n,min:a}
c(e,"The cap must be at least 0.01, and the minimum between 0 and the cap.")}}}),f(e=>e?.typeId===h)
export function pulsePrice(){return u(h)}export function setPulsePrice(e){l(h,Math.max(0,s(e)||0))}export function ensurePulsePrice(){return!0!==e.getDynamicProperty(x)&&(u(h)<=0&&l(h,y),e.setDynamicProperty(x,!0),!0)}