import{world as t}from"@minecraft/server"
import{Store as n}from"../core/db.js"
import{safe as e}from"../core/events.js"
import{addMoney as o,fmtMoney as a,takeMoney as u,withMoneyReason as r}from"../core/money.js"
import{err as i,info as s,menu as c,modal as d,ok as l}from"../core/ui.js"
import{clamp as m,floorMoney as f,moneyNum as y,parseAmount as p,roundMoney as b}from"../core/util.js"
import{pvp as h}from"./config.js"
import{inDuel as B}from"./duels.js"
import{sameTeam as $}from"../social/teams.js"
import{isVanished as x}from"../staff/config.js"
const g=new n("bounties",()=>({}))
export function getBounty(t){const n=g.data[t]
return n&&n.total>0?n.total:0}export function listBounties(){return Object.entries(g.data).map(([t,n])=>({id:t,...n})).filter(t=>t.total>0).sort((t,n)=>n.total-t.total)}export function topContributor(t){let n
for(const e of Object.values(t.by??{}))(!n||e.amount>n.amount)&&(n=e)
return n}export function clearBounty(t){return!!g.data[t]&&(delete g.data[t],g.save(),!0)}const M=new n("bounty_refunds",()=>({}))
function j(t,n){n>0&&(r("bounty refund",()=>o(t,n,!1)),s(t,`§6${a(n)}§7 of bounty money was refunded to you.`))}export function bountyRefunds(){return M.data}export function payBountyRefunds(t){const n=M.data[t.id]
if(!n)return 0
delete M.data[t.id],M.flush()
const e=b(n.m)||0
return j(t,e),e}export function refundBountiesOf(n){const e=[],o=g.data[n]
if(o){delete g.data[n]
for(const[t,n]of Object.entries(o.by??{}))e.push([t,n.name,n.amount])}for(const[t,e]of Object.entries(g.data)){const o=e?.by?.[n]
o&&(delete e.by[n],e.total=b(e.total-o.amount),e.total>0&&Object.keys(e.by).length||delete g.data[t])}if(M.data[n]&&(delete M.data[n],M.flush()),g.flush(),!e.length)return 0
const a=new Map(t.getAllPlayers().map(t=>[t.id,t])),u=[]
for(const[t,n,o]of e){const e=b(o)||0
if(e>0)if(a.has(t))u.push([a.get(t),e])
else{const o=M.data[t]??={n,m:0}
o.m=b(o.m+e)}}M.flush()
for(const[t,n]of u)j(t,n)
return e.length}t.afterEvents.playerSpawn.subscribe(e("pvp.bounty.refunds",t=>{t.initialSpawn&&payBountyRefunds(t.player)}))
export function placeBounty(n,e,o){const r=h()
if(!r.bountiesEnabled)return i(n,"Bounties are turned off.")
if(!e?.isValid)return i(n,"That player is not online.")
if(e.id===n.id)return i(n,"You cannot put a bounty on your own head.")
const s=p(o)
if(!Number.isFinite(s)||s<=0)return i(n,`"${o}" is not a valid amount.`)
if(s<r.bountyMinimum)return i(n,`The smallest bounty is ${a(r.bountyMinimum)}.`)
if(!u(n,s))return i(n,"You do not have that much money.")
const c=function(t,n,e){const o=g.data[n.id]??={name:n.name,total:0,by:{}}
o.name=n.name,o.total=b(o.total+e)
const a=o.by[t.id]??={name:t.name,amount:0}
return a.name=t.name,a.amount=b(a.amount+e),g.save(),o.total}(n,e,s)
t.sendMessage(`§6${n.name} put ${a(s)} on ${e.name}'s head§7. Total: §6${a(c)}§7.`)}export function payBounty(n,e,u){if(!n?.isValid||!e)return 0
if(!h().bountiesEnabled)return 0
const r=getBounty(e)
if(r<=0)return 0
if(n.id===e)return 0
if(B(e)||B(n))return 0
if($(n,{id:e}))return 0
const i=u||g.data[e]?.name||"someone"
clearBounty(e)
const s=m(h().bountyTaxPercent,0,100),c=Math.max(0,f(r*(1-s/100))||0)
c>0&&o(n,c)
const d=s>0?` §7(§6${a(c)}§7 after ${s}% tax)`:""
return t.sendMessage(`§6${n.name} claimed the ${a(r)} bounty on ${i}'s head§7!${d}`),c}t.afterEvents.entityDie.subscribe(e("pvp.bounty.die",t=>{const n=t.deadEntity
if("minecraft:player"!==n?.typeId)return
const e=t.damageSource.damagingEntity
"minecraft:player"===e?.typeId&&payBounty(e,n.id,n.name)}))
export function openBountiesMenu(n,e){const o=h(),u=listBounties(),r=getBounty(n.id),i=o.bountiesEnabled?`§7On your head: §6${r?a(r):"nothing"}\n§7Smallest bounty: §f${a(o.bountyMinimum)}${o.bountyTaxPercent?`\n§7Payout tax: §f${o.bountyTaxPercent}%`:""}\n`+(u.length?`§7Heads with a price: §f${u.length}`:"§7Nobody has a price on their head."):"§cBounties are turned off on this server."
return c(n,{title:"Bounties",body:i,buttons:[o.bountiesEnabled&&{text:"§aPlace a bounty",icon:"textures/ui/color_plus",run:()=>function(n,e){const o=t.getAllPlayers().filter(t=>t.id!==n.id&&!x(t))
return c(n,{title:"Place a Bounty",body:o.length?"§7Pick whose head to price.":"§7Nobody else is online.",buttons:o.map(t=>({text:`${t.name}${getBounty(t.id)?`\n§r§8already ${a(getBounty(t.id))}`:""}`,run:()=>async function(t,n,e){const o=await d(t,{title:`Bounty on ${n.name}`,fields:[{key:"amount",type:"text",label:`Amount §7(at least ${a(h().bountyMinimum)})`,placeholder:String(h().bountyMinimum)}]})
return o?(placeBounty(t,n,o.amount),openBountiesMenu(t,e)):openBountiesMenu(t,e)}(n,t,e)})),back:()=>openBountiesMenu(n,e)})}(n,e)},...u.map(t=>{const o=topContributor(t)
return{text:`${t.name}\n§r§8${a(t.total)}${o?` · top: ${o.name}`:""}`,run:()=>openBountiesMenu(n,e)}})],back:e})}export function openBountyAdmin(t,n){const e=listBounties()
return c(t,{title:"Clear a Bounty",body:e.length?"§7Tap a head to wipe its bounty. The money is not refunded.":"§7No bounties are active.",buttons:e.map(e=>({text:`${e.name}\n§r§8${a(e.total)}`,run:()=>(clearBounty(e.id),l(t,`Cleared the bounty on ${e.name}.`),openBountyAdmin(t,n))})),back:n})}export const bountiesPlayerMenu={text:"Bounties",icon:"textures/items/iron_sword",group:"pvp",open:openBountiesMenu}
export function bountyHud(t){return{bounty:y(getBounty(t.id))}}