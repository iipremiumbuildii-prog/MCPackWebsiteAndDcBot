import{system as e,world as t}from"@minecraft/server"
import{safe as r,warnThrottled as o}from"../core/events.js"
import{canAfford as n,fmtMoney as c,getMoney as s}from"../core/money.js"
import{flow as i}from"../core/ui.js"
import{echestCfg as a,nextSlot as l}from"./config.js"
import{LOCK_ITEM as u}from"./ids.js"
import{confirmAndBuy as f}from"./screens.js"
import{lockOnCursor as p,removeIfLockDrop as d,stripCarried as m,syncPlayer as y}from"./slots.js"
export const CONFIRM_WAIT=600
export const WATCH_TICKS=2400
const h=new Map,k=new Set,b=new Map
export function closeEnderChest(t){const r=function(e){try{const t=e.getBlockFromViewDirection({maxDistance:8})?.block
if(v(t))return t}catch{}const t=e.location
let r,o=1/0
for(let n=-5;n<=5;n++)for(let c=-3;c<=3;c++)for(let s=-5;s<=5;s++){let i
try{i=e.dimension.getBlock({x:Math.floor(t.x)+n,y:Math.floor(t.y)+c,z:Math.floor(t.z)+s})}catch{continue}const a=n*n+c*c+s*s
v(i)&&a<o&&(r=i,o=a)}return r}(t)
if(!r)return!1
const n=r.dimension,c={...r.location},s=r.permutation
try{r.setType("minecraft:air")}catch(e){return o("echest.close",e),!1}let i=0
const a=()=>{try{const e=n.getBlock(c)
if(e)return void(e.isAir&&e.setPermutation(s))}catch(e){o("echest.restore",e)}++i<40&&e.runTimeout(a,5)}
return e.runTimeout(a,2),!0}function v(e){return"minecraft:ender_chest"===e?.typeId}export function onLockPicked(t){m(t)
const r=a()
if(y(t,r),!r.enabled)return"off"
const o=l(t,r)
if(!o)return"full"
if(k.has(t.id))return"busy"
if(!n(t,o.price)){const r=e.currentTick
if(r-(b.get(t.id)??-1/0)>=40){b.set(t.id,r)
const e=c(o.price-s(t))
t.onScreenDisplay.setActionBar(`§cSlot ${o.slot} costs ${c(o.price)} - you need ${e} more`),t.sendMessage(`§8[§bSkyGen§8]§r §cEnder chest slot ${o.slot} costs ${c(o.price)}. You need ${e} more.`)}return"poor"}return k.add(t.id),r.closeChest&&closeEnderChest(t),i(t,async()=>{try{await f(t,o.slot,o.price,600)}finally{k.delete(t.id)}}),"offered"}export function checkCursor(e){if(p(e))return onLockPicked(e)}function I(e,t){const r=h.get(e.id)
return void 0!==r&&t-r<2400}export function cursorPass(){const r=e.currentTick
for(const e of t.getAllPlayers())I(e,r)?void 0===checkCursor(e)&&r%6<2&&y(e):r%20<2&&checkCursor(e)}export function startClicks(){t.afterEvents.playerInteractWithBlock.subscribe(r("echest.open",t=>{v(t.block)&&h.set(t.player.id,e.currentTick)})),t.afterEvents.playerInventoryItemChange.subscribe(r("echest.inv",e=>{e.itemStack?.typeId===u&&onLockPicked(e.player)}),{includeItems:[u]}),t.afterEvents.entitySpawn.subscribe(r("echest.drop",e=>d(e.entity))),t.afterEvents.playerLeave.subscribe(e=>{h.delete(e.playerId),k.delete(e.playerId),b.delete(e.playerId)}),e.runInterval(r("echest.cursor",cursorPass),2)}