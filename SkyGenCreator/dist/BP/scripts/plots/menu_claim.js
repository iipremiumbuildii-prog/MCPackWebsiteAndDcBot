import{fmtMoney as e}from"../core/money.js"
import{confirm as t,err as o,info as r,menu as n,modal as i,ok as a}from"../core/ui.js"
import{world as l}from"@minecraft/server"
import{goToPlot as s,loadError as c,nearestFreePlot as p,requestLoad as u}from"./claim.js"
import{isBusy as d}from"./jobs.js"
import{displayName as f,plotKeyOf as $,visitsOpen as m}from"./keys.js"
import{closedLeftMs as g,fmtLeft as h}from"./lock.js"
import{goLoad as b,onTheWay as v}from"./nearplot.js"
import{saveMismatch as w}from"./restore.js"
import{hasSave as y,manifestOf as x}from"./saves.js"
import{batchCost as k,checkUpgrades as C,openBatchOf as M,requestUpgrade as j,requestUpgrades as P,upgradeInfo as S}from"./upgrade_plot.js"
import{cfg as U,listPlots as I,plotName as N,slotOf as Y}from"./plots.js"
export const PAGE_SIZE=18
export function clip(e,t){const o=String(e??"").replace(/§./g,"")
return o.length>t?`${o.slice(0,t-1)}…`:o}export function spaceStatus(e,t,o=$(e.id)){if(t.ownerId===o)return{line:"§aYours - tap to go",tap:"go"}
if(t.ownerId){const e=f(t.ownerId,t.ownerName),o=g(t.ownerId)
return o>0?{line:`§cClosed · ${clip(e,15)}`,tap:"visit",closed:o}:{line:`§eclaimed by ${clip(e,13)}`,tap:"visit"}}return t.reserved||d(t.id)?{line:"§eBeing claimed…",tap:"none"}:t.noClaim?{line:"§7Not open to claims",tap:"none"}:w(x(o),t)?{line:"§7Free - can't hold yours",tap:"none"}:{line:"§aFree - tap to claim",tap:"claim"}}export function claimSpace(t,n){const i=u(t,n,e=>{if(t.isValid){if(!e.ok)return o(t,c(e))
a(t,`${N(n)} is yours.`),s(t,n)}})
return i.ok?r(t,`${i.moving?"Moving your plot to":y(i.key)?"Placing your plot in":"Claiming"} §e${N(n)}§7…`+(i.price>0?` Charged ${e(i.price)}.`:"")):o(t,i.error)}export function visitSpace(e,t){if(!1===U().visitsEnabled)return o(e,"Plot visiting is turned off on this server.")
if(!m(t))return o(e,`${N(t)} does not take visitors right now.`)
const n=g(t.ownerId)
return n>0&&r(e,`§f${f(t.ownerId,t.ownerName)}§7's plot is closed for ${h(n)}: you can only look.`),s(e,t,`${f(t.ownerId,t.ownerName)}'s plot`)}export function openClaimMenu(e,t,o=0){const i=$(e.id),a=Y(i),l=I(),c=Math.max(1,Math.ceil(l.length/18)),u=Math.min(Math.max(0,o),c-1),d=l.slice(18*u,18*(u+1)),f=p(e,i),m=l.filter(t=>"claim"===spaceStatus(e,t,i).tap).length,g=y(i)?"§7Your saved plot is loaded into the space you pick.":"§7A free space is yours as it is."
return n(e,{title:c>1?`Claim a Plot (${u+1}/${c})`:"Claim a Plot",body:l.length?`§7${l.length} plots, §a${m}§7 free. ${g}${a?`\n§eYours is in ${N(a)}: claiming another moves it.`:""}\n§7Tap a claimed plot to visit it.`:"§7There are no plot spaces yet.",buttons:[0===u&&f&&{text:`§aNearest free plot\n§7${clip(N(f),24)}`,run:()=>claimSpace(e,f)},...d.map(t=>({text:`${clip(N(t),24)}\n${spaceStatus(e,t,i).line}`,run:()=>function(e,t){const o=spaceStatus(e,t)
return"claim"===o.tap?claimSpace(e,t):"visit"===o.tap?visitSpace(e,t):"go"===o.tap?s(e,t):r(e,`${N(t)}: ${o.line.replace(/§./g,"")}.`)}(e,t)})),u>0&&{text:"Previous page",run:()=>openClaimMenu(e,t,u-1)},u<c-1&&{text:"Next page",run:()=>openClaimMenu(e,t,u+1)}],back:t})}const A=e=>`${e.w}x${e.d}`,E=e=>`${e} upgrade${1===e?"":"s"}`
export async function confirmUpgrade(t,a){const l=S(t)
if(l.error)return o(t,l.error)
const s={w:l.width,d:l.depth}
if(l.left<1)return r(t,`Your plot is already as big as it can get (${A(s)}).`)
if(M(l.key))return r(t,"Your plot is being upgraded right now. Open this again when it is done.")
const c=l.steps[0],p=l.steps[l.afford-1]
return n(t,{title:"Upgrade Plot",body:`§7Build area: §f${A(s)}§7 (§f${l.left}§7 more to §f${A(l.steps[l.left-1])}§7)\n§7Upgrades done: §f${l.level}§7 of §f${l.level+l.left}\n§7Your balance: §f${e(l.balance)}\n§7Each upgrade lays a new ring of ground round the edge; nothing you built is touched.`,buttons:[{text:`§aUpgrade once\n§7${clip(`${A(c)} for ${e(c.cost)}`,24)}`,run:()=>F(t,1,l.level)},l.afford>=2&&{text:`§eMax affordable\n§7${clip(`${E(l.afford)} → ${A(p)}`,24)}`,run:()=>B(t,l,l.afford)},l.left>=2&&{text:`§bChoose how many\n§71 to ${l.left} at once`,run:()=>async function(t,o){const r=A({w:o.width,d:o.depth}),n=o.steps.map((t,n)=>{const i=k(o.steps,n+1)
return`${i<=o.balance?"§f":"§c"}${E(n+1)}: ${r} → ${A(t)} for ${e(i)}`}),a=await i(t,{title:"Upgrade Plot",fields:[{key:"n",type:"slider",label:`§7Your balance: §f${e(o.balance)}\n${n.join("\n")}\n§7How many upgrades?`,min:1,max:o.left,value:Math.min(o.left,Math.max(1,o.afford))}],submit:"Continue"})
return a?B(t,o,Math.min(o.left,Math.max(1,Math.round(Number(a.n)||1)))):void 0}(t,l)}],back:a})}async function B(r,n,i){const a=C(r,i,{level:n.level})
if(!a.ok)return o(r,a.error)
const l=n.steps[i-1],s=k(n.steps,i),c=1===i?`Upgrade §f${n.level+1}`:`Upgrades §f${n.level+1}-${n.level+i}`
return await t(r,"Upgrade Plot?",`§f${E(i)}: ${A({w:n.width,d:n.depth})} → §a${A(l)}§f for ${e(s)}\n§7${c}§7 of §f${n.level+n.left}§7, each at its own price. Your balance: §f${e(n.balance)}\n§7Charged once, then the rings are laid one by one; nothing you built is touched. An upgrade that cannot be built is refunded.`,1===i?"Upgrade":`Upgrade x${i}`,"Cancel")?F(r,i,n.level):void 0}function F(t,n=1,i=void 0,s=!1){if(!s&&v(t))return
const c=()=>F(t,n,i,!0)
if(n<=1){const r=j(t,{level:i})
if(!s&&b(t,r,"upgrade",c))return
return r.ok?a(t,`Plot upgraded to ${r.width}x${r.depth} for ${e(r.cost)}.`):o(t,r.error)}const p=t.id,u=P(t,n,r=>function(t,r,n){const i=r.isValid?r:l.getAllPlayers().find(e=>e.id===t)
if(!i)return
const s=`${n.w}x${n.d}`
if(n.ok)return a(i,`Plot upgraded ${n.built} times: it is ${s} now.`)
const c=n.built??0,p=n.error??"Something went wrong.",u=n.refunded>0?e(n.refunded):""
if(c>0){const e=u?` ${u} for the other ${E((n.asked??c)-c)} is back in your balance.`:""
return o(i,`Only ${c} of ${E(n.asked)} could be built (it is ${s} now). ${p}${e}`)}return o(i,`No upgrade could be built. ${p}${u?` ${u} is back in your balance.`:""}`)}(p,t,r),{level:i})
return s||!b(t,u,"upgrade",c)?u.ok?r(t,`Building ${E(n)}: ${A(u.from)} → ${A(u.to)}. Charged ${e(u.total)}.`):o(t,u.error):void 0}