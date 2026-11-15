import{system as n,world as e}from"@minecraft/server"
import{Store as t}from"../core/db.js"
import{warnThrottled as i}from"../core/events.js"
import{fmtMoney as o,getMoney as a,takeMoney as r,withMoneyReason as f}from"../core/money.js"
import{confirm as p,err as c,info as l,menu as u,modal as s,ok as d}from"../core/ui.js"
import{clamp as m,duration as $,floorMoney as x,parseAmount as w,roundMoney as h}from"../core/util.js"
import{flushBox as b,notify as y,onlinePlayer as N,oweMoney as g,settle as k}from"./box.js"
import{mcfg as j,now as F,random as M}from"./config.js"
const C=new t("market_cf",()=>({seq:0,open:{},flipping:{},stats:{played:0,volume:0,tax:0}})),v=new Map,T=n=>({ok:!1,error:n})
function S(){C.flush(),b()}export function openFlips(){return Object.values(C.data.open).sort((n,e)=>n.created-e.created)}export function getFlip(n){return C.data.open[n]}export function flippingNow(){return Object.values(C.data.flipping)}export function coinflipStats(){return{open:openFlips().length,...C.data.stats??{}}}function Y(n){return x(n*m(Number(j().cfTaxPct)||0,0,100)/100)}export function createFlip(n,e){const t=j()
if(!t.cfEnabled)return T("Coinflips are turned off on this server.")
const i=h(Number(e))
if(!Number.isFinite(i)||i<t.cfMin||i>t.cfMax)return T(`A coinflip must be between ${o(t.cfMin)} and ${o(t.cfMax)}.`)
const a=openFlips().filter(e=>e.pid===n.id).length
if(a>=t.cfMaxOpen)return T(`You already have ${a} open coinflip(s). Cancel one first.`)
if(!f("coinflip",()=>r(n,i)))return T(`You need ${o(i)} to start that coinflip.`)
C.data.seq=(C.data.seq??0)+1
const p=`f${C.data.seq.toString(36)}`,c={id:p,pid:n.id,name:n.name,amount:i,created:F()}
return C.data.open[p]=c,C.flush(),{ok:!0,flip:c}}export function joinFlip(e,t,a){if(!j().cfEnabled)return T("Coinflips are turned off on this server.")
const p=C.data.open[t]
if(!p)return T("Too late - that coinflip was already taken or cancelled.")
if(p.pid===e.id)return T("You cannot join your own coinflip.")
if(void 0!==a&&p.amount!==a)return T("That coinflip changed. Have another look.")
if(!f("coinflip",()=>r(e,p.amount)))return T(`You need ${o(p.amount)} to join.`)
delete C.data.open[t]
const c=M()<.5,l={...p,joiner:e.id,joinerName:e.name,winner:c?p.pid:e.id,winnerName:c?p.name:e.name,loserName:c?e.name:p.name,payAt:F()+4e3}
return C.data.flipping[t]=l,C.flush(),function(e){let t=0
const a=()=>{try{if(!C.data.flipping[e.id])return
if(t++,t<10){const i=t%2?e.name:e.joinerName,r=`§6§lCOINFLIP §r§7${o(2*e.amount)} pot  §f${t%2?"§e» ":""}${i}${t%2?" «":""}`
return A(e.pid,r),A(e.joiner,r),void n.runTimeout(a,3)}const i=`§6§lCOINFLIP §r§a${e.winnerName} wins ${o(2*e.amount-Y(2*e.amount))}!`
A(e.pid,i),A(e.joiner,i),settleFlip(e.id)}catch(n){i("market.cf.animate",n)}}
n.runTimeout(a,3)}(l),{ok:!0,flip:l}}export function cancelFlip(n,e,t=!1){const i=C.data.open[e]
return i?t||i.pid===n.id?(delete C.data.open[e],g(i.pid,i.name,i.amount,!1),t&&y(i.pid,i.name,`An admin cancelled your ${o(i.amount)} coinflip - it was refunded.`),S(),k(i.pid),{ok:!0,flip:i}):T("That is not your coinflip."):T("That coinflip is no longer open.")}export function settleFlip(n){const t=C.data.flipping[n]
if(!t)return!1
delete C.data.flipping[n]
const a=h(2*t.amount),r=Y(a),f=h(a-r)
g(t.winner,t.winnerName,f,!1)
const p=t.winner===t.pid?t.joiner:t.pid
y(t.winner,t.winnerName,`§aYou won the ${o(t.amount)} coinflip against ${t.loserName}! §7+${o(f)}${r?` (${o(r)} tax)`:""}`),y(p,t.loserName,`§cYou lost the ${o(t.amount)} coinflip against ${t.winnerName}.`)
const c=C.data.stats??={played:0,volume:0,tax:0}
if(c.played++,c.volume+=a,c.tax+=r,S(),k(t.winner),a>=Number(j().cfBroadcastAt))try{e.sendMessage(`§8[§6Coinflip§8] §f${t.winnerName}§7 beat §f${t.loserName}§7 and won §a${o(f)}§7!`)}catch(n){i("market.cf.broadcast",n)}return!0}export function sweepFlips(){const n=F(),e=6e4*Math.max(1,Number(j().cfExpireMinutes)||30),t=new Set
for(const i of openFlips())n-i.created<e||(delete C.data.open[i.id],g(i.pid,i.name,i.amount,!1),y(i.pid,i.name,`Nobody joined your ${o(i.amount)} coinflip in time - it was refunded.`),t.add(i.pid))
if(t.size){S()
for(const n of t)k(n)}for(const e of flippingNow())n>=e.payAt&&settleFlip(e.id)
return t.size}function A(n,e){const t=N(n)
if(t)try{t.onScreenDisplay.setActionBar(e)}catch(n){i("market.cf.actionbar",n)}}export function openCoinflipMenu(n,e){const t=()=>openCoinflipMenu(n,e),i=j(),r=openFlips(),f=r.filter(e=>e.pid!==n.id),l=r.filter(e=>e.pid===n.id),m=n=>$(Math.max(0,(n.created+6e4*Number(i.cfExpireMinutes)-F())/1e3))
return u(n,{title:"§lCoinflip",body:`§7Two players put in the same stake, one takes the pot${i.cfTaxPct?` (minus ${i.cfTaxPct}% tax)`:""}.\n§7Stakes: §f${o(i.cfMin)} - ${o(i.cfMax)}§7. Balance: §a${o(a(n))}`+(i.cfEnabled?"":"\n§cCoinflips are turned off."),buttons:[{text:"§aStart a coinflip",run:()=>async function(n,e){const t=j(),i=await s(n,{title:"Start a coinflip",fields:[{key:"amount",type:"text",label:`Stake (${o(t.cfMin)} - ${o(t.cfMax)}; 1.5k and 2m work)`,placeholder:String(t.cfMin)}]})
return i?startCoinflip(n,i.amount):e()}(n,t)},...f.map(t=>({text:`§f${t.name}\n§a${o(t.amount)} §8${m(t)} left`,run:()=>async function(n,e,t,i){const r=2*t
if(!await p(n,"Join coinflip",`Put in §a${o(t)}§r for a 50/50 chance at §a${o(r-Y(r))}§r?\n\n§7Your balance: §f${o(a(n))}`,"Flip!"))return i?.()
const f=joinFlip(n,e,t)
f.ok?y(f.flip.pid,f.flip.name,`§f${n.name}§7 joined your ${o(t)} coinflip - flipping...`):c(n,f.error)}(n,t.id,t.amount,e)})),...l.map(e=>({text:`§7Your flip: §a${o(e.amount)}\n§8tap to cancel`,run:()=>async function(n,e,t){const i=getFlip(e)
if(!i)return t()
if(await p(n,"Cancel coinflip",`Cancel your ${o(i.amount)} coinflip and get the stake back?`,"Cancel it","Keep it")){const t=cancelFlip(n,e)
t.ok?d(n,`Coinflip cancelled - ${o(i.amount)} refunded.`):c(n,t.error)}return t()}(n,e.id,t)}))],back:e})}export function startCoinflip(n,t){const i=w(t)
if(!Number.isFinite(i))return c(n,`"${t}" is not an amount.`)
const a=createFlip(n,i)
if(!a.ok)return c(n,a.error)
if(d(n,`Coinflip for ${o(a.flip.amount)} is open. Your stake is held until someone joins or it expires.`),!(2*a.flip.amount<Number(j().cfBroadcastAt)||F()-(v.get(n.id)??-1/0)<6e4)){v.set(n.id,F())
for(const t of e.getAllPlayers())t.id!==n.id&&l(t,`§f${n.name}§7 started a §a${o(a.flip.amount)}§7 coinflip - §f/coinflip§7 to join.`)}}