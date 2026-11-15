import{world as e}from"@minecraft/server"
import{fmtMoney as o,getMoney as t,MAX_MONEY as r,roundMoney as n,takeMoney as s,withMoneyReason as i}from"../core/money.js"
import{confirm as c,err as l,info as a,menu as f,modal as u,ok as p}from"../core/ui.js"
import{parseAmount as d}from"../core/util.js"
import{combatSecondsLeft as m}from"../world/combat.js"
import{closedUntilOf as h,displayName as $,isPlotOwner as P,isTeamKey as k,membersOf as y,ownerNameOf as v,roleOn as x,setClosedUntil as b}from"./keys.js"
import{cfg as g,inBox as w,setCfg as M,slotOf as L}from"./plots.js"
import{manifestOf as T}from"./saves.js"
export const STEP_MIN=5
export const MAX_MIN=480
export const DEFAULT_PRICE_PER_HOUR=15e3
export const DEFAULT_STEEPNESS=1.2
const C=[5,30,60,120,240,480],S=6e4,N="visitors can still walk in and look, but every click is refused (doors, buttons, levers, containers, gens) and nothing can be shot or thrown from inside.",D="PvP is off for everyone on it while it is closed, you and your team too: melee does no damage there, not even to mobs. An open plot is always PvP on.",E="§8The game cannot stop pressure plates, or an arrow or wind charge sent in from outside the plot."
export function lockPrices(){const e=g(),o=e.lockPricePerHour,t=e.lockSteepness
return{pricePerHour:"number"==typeof o&&Number.isFinite(o)&&o>=0?o:15e3,steepness:"number"==typeof t&&t>=1&&t<=3?t:1.2}}export function setLockPrices(e,o){return!Number.isFinite(e)||e<0||e>r?{ok:!1,error:"The price of an hour must be a number of dollars, 0 or more."}:!Number.isFinite(o)||o<1||o>3?{ok:!1,error:"The steepness must be between 1 and 3."}:(M("lockPricePerHour",n(e)),M("lockSteepness",Math.round(100*o)/100),{ok:!0})}export function closePrice(e){if(!(e>0))return 0
const{pricePerHour:o,steepness:t}=lockPrices()
return Math.min(r,n(o*Math.pow(e/60,t)))}export function fmtLeft(e){const o=Math.max(0,Math.ceil(e/S)),t=Math.floor(o/60),r=o%60
return t?r?`${t}h ${r}m`:`${t}h`:`${r}m`}export function priceTable(){return C.map(e=>`${fmtLeft(e*S)} §f${o(closePrice(e))}§7`).join(", ")}export function formulaText(){const{pricePerHour:e,steepness:t}=lockPrices()
return`§7Price = §f${o(e)}§7 x (hours) ^ §f${t}`}export function closedLeftMs(e,o=Date.now()){return e?Math.max(0,h(e)-o):0}export function isClosed(e,o=Date.now()){return closedLeftMs(e,o)>0}export function lockStatus(e){const o=closedLeftMs(e)
return o>0?`§cClosed for ${fmtLeft(o)}`:"§aOpen"}export function quoteClose(e,o,t=Date.now()){const r=h(e),s=closedLeftMs(e,t),i=s/S,c=5*Math.floor((480-i)/5+1e-9),l=Math.max(5,5*Math.round((Number(o)||0)/5)),a=Math.min(c,l)
return a<5?{ok:!1,room:c,error:`It is already closed for ${fmtLeft(s)} - ${fmtLeft(288e5)} is the most at a time.`}:{ok:!0,from:r,leftMs:s,add:a,price:n(closePrice(i+a)-closePrice(i)),room:c,capped:a<l}}function O(e,o){return L(o)||T(o)?P(e.id,o)?void 0:`Only the team owner (§f${v(o)}§c) can do that.`:"You have no plot yet. TP to Plot places one."}export function closeDenied(e,o){const t=O(e,o)
if(t)return t
if(!1===g().visitsEnabled)return"Plot visiting is turned off on this server, so nobody can visit your plot anyway."
const r=isClosed(o)?0:m(e)
return r>0?`You are in combat — you can close your plot in §f${r}s§c.`:void 0}function Y(o,t,r,n){const s=new Set(y(t).map(e=>e.id)),i=L(t)
for(const t of e.getAllPlayers())t.id!==o.id&&(s.has(t.id)?a(t,r):n&&i&&t.dimension.id===i.dim&&"visitor"===x(i,t.id)&&w(i,j(t))&&a(t,n))}function j(e){return{x:Math.floor(e.location.x),y:Math.floor(e.location.y),z:Math.floor(e.location.z)}}export function closePlot(e,r,n,c){const l=closeDenied(e,r)
if(l)return{ok:!1,error:l}
if(c&&!c.ok)return c
const a=Date.now(),f={ok:!1,error:"The plot's closing changed while you were choosing. Try again."}
if(c&&h(r)!==c.from)return f
const u=quoteClose(r,c?c.add:n,a)
if(!u.ok)return u
if(c&&u.add!==c.add)return f
const p=c?Math.min(c.price,u.price):u.price,d=Math.max(a,u.from)+u.add*S
if(d-a>28801e3)return{ok:!1,error:`${fmtLeft(288e5)} is the most a plot can be closed for.`}
if(!i("plot closing",()=>s(e,p)))return{ok:!1,error:`You need ${o(p)} to close it for ${fmtLeft(u.add*S)} - you have ${o(t(e))}.`}
b(r,d)
const m=fmtLeft(d-a),P=$(r)
return Y(e,r,`§f${e.name}§7 closed ${k(r)?"the team plot":"the plot"} to visitors: closed for §f${m}§7.`,`§f${P}§7's plot is now closed for §f${m}§7: visitors can look, but not touch.`),{ok:!0,add:u.add,price:p,left:m}}export function openNow(e,o){const t=O(e,o)
return t?{ok:!1,error:t}:isClosed(o)?(b(o,0),Y(e,o,`§f${e.name}§7 opened ${k(o)?"the team plot":"the plot"} to visitors again.`),{ok:!0}):{ok:!1,error:"Your plot is already open to visitors."}}export async function openClosePlot(e,r,n){const s=closeDenied(e,r)
if(s)return l(e,s),n()
const i=quoteClose(r,5)
if(!i.ok)return l(e,i.error),n()
const a=closedLeftMs(r),f=i.room,d=a?`§7Closed for §f${fmtLeft(a)}§7 now. More time costs the price of the new total minus the price of the time left (${fmtLeft(288e5)} at most).`:`§7While it is closed, ${N} Your team and trusted players can still use everything. ${D}\n${E}`,m=await u(e,{title:a?"Add Closing Time":"Close Plot",fields:[{key:"minutes",type:"slider",label:`${d}\n${formulaText()}\n§7${priceTable()}\n\n§fMinutes to ${a?"add":"close"} (steps of 5)`,min:5,max:f,step:5,value:Math.min(60,f)}]})
if(!m)return n()
const h=quoteClose(r,m.minutes)
if(!h.ok)return l(e,h.error),n()
if(!await c(e,a?"Add closing time?":"Close your plot?",`§7Close it to visitors for §f${fmtLeft(h.add*S)}§7${a?" more":""}${h.capped?` (the most you can add: ${fmtLeft(288e5)} in all)`:""}.\n§7Price: §f${o(h.price)}\n§7You have: §f${o(t(e))}\n§8Opening it early gives nothing back.`,`Pay ${o(h.price)}`,"Cancel"))return n()
const $=closePlot(e,r,h.add,h)
return $.ok?p(e,`Paid ${o($.price)}. Your plot is closed to visitors for ${$.left}.`):l(e,$.error),n()}export async function confirmOpenNow(e,o,t){const r=O(e,o)
if(r)return l(e,r),t()
if(!await c(e,"Open it now?",`§7Your plot is closed for §f${fmtLeft(closedLeftMs(o))}§7 more. Opening it now lets visitors use doors, buttons and levers again, and PvP is back on.\n§cThe time left is not refunded.`,"Open now","Keep closed"))return t()
const n=openNow(e,o)
return n.ok?p(e,"Your plot is open to visitors again."):l(e,n.error),t()}export function openLockPrices(e,t){const r=()=>openLockPrices(e,t)
return f(e,{title:"Plot closing prices",body:`§7Plots are always open to visitors. Owners may pay to close theirs for 5 minutes to 8 hours: ${N} ${D}\n${E}\n${formulaText()}\n§7${priceTable()}\n§8Steepness 1 = every hour costs the same; higher = long closes cost more per hour.`,buttons:[{text:"Change prices\n§7price of 1h, steepness",run:()=>async function(e,o){const t=lockPrices(),r=await u(e,{title:"Plot closing prices",fields:[{key:"pph",type:"text",label:"Price of closing a plot for 1 hour",value:String(t.pricePerHour)},{key:"steep",type:"text",label:"Steepness, 1 to 3\n§7price = hour price x (hours) ^ steepness",value:String(t.steepness)}]})
if(!r)return o()
const n=setLockPrices(d(r.pph),Number(String(r.steep).replace(",",".")))
return n.ok?p(e,`Closing prices saved: ${priceTable().replace(/§./g,"")}.`):l(e,n.error),o()}(e,r)},{text:`Reset to defaults\n§7${o(15e3)} an hour, 1.2`,run:()=>(setLockPrices(15e3,1.2),p(e,"Plot closing prices are back to the defaults."),r())}],back:t})}