import{EquipmentSlot as e,system as t}from"@minecraft/server"
import{getPrice as n,setPrice as o}from"./prices.js"
import{getBoosterMultiplier as r}from"./boosters.js"
import{getRank as i}from"./ranks.js"
import{addMoney as s,fmtMoney as l,MAX_MONEY as a,withMoneyReason as c}from"../core/money.js"
import{genTierOf as p,isGenItem as u,taggedProductOf as f,tierFactor as m}from"../core/genitem.js"
import{settings as d}from"../core/settings.js"
import{addStat as g}from"../core/stats.js"
import{onInteractBefore as y,PRIORITY as h,warnThrottled as k}from"../core/events.js"
import{command as b}from"../core/cmd.js"
import{err as S,info as v,ok as x}from"../core/ui.js"
import{commas as I,floorMoney as $,parseAmount as M,prettyId as w,roundMoney as j}from"../core/util.js"
import{canBuild as O}from"../world/regions.js"
import{isGenEgg as N}from"../gens/eggs.js"
function C(e){const t=Number(e)
return Number.isFinite(t)&&t>0?Math.min(1e3,t):1}const E=[]
export function addSellMultiplierSource(e){"function"==typeof e&&E.push(e)}export function sellMultiplier(e){return C(C(i(e).sellMultiplier)*r(e)*function(e){let t=1
for(const n of E)try{t*=C(n(e))}catch(e){k("eco.sellMultiplierSource",e)}return t}(e))}export function isSellable(e){return!!e&&!N(e)&&(!d().sellOnlyGenItems||u(e)||function(e){for(const t of F)try{if(!0===t(e))return!0}catch(e){k("eco.sellExemption",e)}return!1}(e))}const F=[]
export function addSellExemption(e){"function"==typeof e&&F.push(e)}const T=[]
export function addTagPriceAlias(e){"function"==typeof e&&T.push(e)}export function priceIdOf(e){const t=f(e)
return!t||t===e.typeId||function(e,t){return T.some(n=>{try{return!0===n(e,t)}catch(e){return k("eco.tagPriceAlias",e),!1}})}(t,e.typeId)?e.typeId:t}export function tierMultiplierOf(e){return m(p(e))}function q(e){if(!e)return 0
const t=n(priceIdOf(e))
return t>0?t*e.amount*tierMultiplierOf(e):0}function z(e,t,n,o=0,r=0){if(t<=0)return{total:0,count:0,skipped:o,eggs:r}
const i=G(e,t*sellMultiplier(e))
return g(e,"sold",n),{total:i,count:n,skipped:o,eggs:r}}export function skippedNote(e,t=0){let n=""
return e&&(n+=` §7(${I(e)} ${1===e?"stack":"stacks"} skipped - not from a generator)`),t&&(n+=` §7(${I(t)} gen egg ${1===t?"stack":"stacks"} kept - eggs are never sold)`),n}export function sellContainer(e,t){let n=0,o=0,r=0,i=0
for(let e=0;e<t.size;e++){const s=t.getItem(e)
if(s&&N(s)){i++
continue}const l=q(s)
l<=0||(isSellable(s)?(n+=l,o+=s.amount,t.setItem(e,void 0)):r++)}return z(e,n,o,r,i)}const A=new Map
function G(e,t){const n=Math.round(1e6*(t+(A.get(e.id)??0)))/1e6,o=Math.min(a,Math.max(0,$(n)))
return A.set(e.id,Math.max(0,Math.min(.009999,n-o))),o>0&&c("sell",()=>s(e,o)),o}export function sellStacks(e,t){let n=0,o=0,r=0,i=0
const s=[]
for(const e of t??[]){if(!e)continue
if(N(e)){i++,s.push(e)
continue}const t=q(e)
t<=0?s.push(e):isSellable(e)?(n+=t,o+=e.amount):(r++,s.push(e))}if(n<=0)return{total:0,count:0,kept:s,skipped:r,eggs:i}
const l=G(e,n*sellMultiplier(e))
return g(e,"sold",o),{total:l,count:o,kept:s,skipped:r,eggs:i}}function P(e){return e.getComponent("minecraft:inventory")?.container}export function reportSale(e,t,n){if(0===t.count)return t.skipped?n(`Only items from generators can be sold - ${1===t.skipped?"that one was":"those were"} bought or found.`):t.eggs?n("Gen eggs cannot be sold - place one to start a generator."):n("Nothing there is sellable.")
x(e,`Sold ${I(t.count)} items for ${l(t.total)}.${skippedNote(t.skipped,t.eggs)}`)}b({name:"sell",description:"Sell the item in your hand, or your whole inventory",params:[{name:"target",type:"enum",values:["hand","all"]}]},(e,t)=>{const n=P(e.player)
if(!n)return e.fail("No inventory found.")
const o="hand"===t?function(e,t,n){const o=t.getItem(n)
if(o&&N(o))return{total:0,count:0,skipped:0,eggs:1}
const r=q(o)
return r<=0?{total:0,count:0,skipped:0}:isSellable(o)?(t.setItem(n,void 0),z(e,r,o.amount)):{total:0,count:0,skipped:1}}(e.player,n,e.player.selectedSlotIndex):sellContainer(e.player,n)
return reportSale(e.player,o,e.fail)}),b({name:"sellall",description:"Sell every sellable item in your inventory"},e=>{const t=P(e.player)
return t?reportSale(e.player,sellContainer(e.player,t),e.fail):e.fail("No inventory found.")}),b({name:"worth",description:"Show the sell value of your whole inventory"},e=>{const t=P(e.player)
let n=0,o=0,r=0
for(let e=0;t&&e<t.size;e++){const i=t.getItem(e)
if(i&&N(i)){r++
continue}const s=q(i)
s<=0||(isSellable(i)?n+=s:o+=s)}const i=t?.getItem(e.player.selectedSlotIndex)
i&&N(i)?v(e.player,`§f${i.nameTag??w(i.typeId)}§7 in your hand is a generator egg - place it to start a gen. Eggs cannot be sold.`):r&&v(e.player,`§8${I(r)} gen egg ${1===r?"stack is":"stacks are"} not counted - eggs cannot be sold.`)
const s=sellMultiplier(e.player)
if(n<=0&&o>0)return v(e.player,"Only items from generators can be sold - this one was bought or found. Mine a gen and the drops come out sellable.")
const a=o>0?` §8(${l(j(o*s))} of it is not from a generator and cannot be sold)`:""
v(e.player,`Your inventory is worth ${l(j(n*s))} §7(at your ${s.toFixed(2)}x multiplier).${a}`)}),b({name:"setprice",description:"Set (or remove with 0) the sell price of the item in your hand",permission:"admin",params:[{name:"price",type:"string"}]},(t,n)=>{const r=t.player.getComponent("minecraft:equippable")?.getEquipment(e.Mainhand)
if(!r)return t.fail("Hold the item you want to price first.")
const i=M(n)
return!Number.isFinite(i)||i<0?t.fail(`"${n}" is not a valid price.`):i>a?t.fail("That price is larger than the economy can count."):(o(r.typeId,i),0===i?x(t.player,`${w(r.typeId)} is no longer sellable.`):void x(t.player,`${w(r.typeId)} now sells for ${l(i)}.`))}),y(h.TOOLS,e=>{if("sg:sell_wand"!==e.itemStack?.typeId)return!1
const n=e.block.getComponent("minecraft:inventory")
if(!n?.container)return!1
if(e.cancel=!0,!e.isFirstEvent)return!0
const o=e.player,r=e.block,i=n.container
return t.run(()=>{if(!o.isValid||!r.isValid)return
if(!O(o,r.dimension,r.location))return S(o,"You can't use the sell wand here.")
const e=sellContainer(o,i)
return reportSale(o,e,e=>v(o,e))}),!0},"eco.sellWand")
