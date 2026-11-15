import{ItemStack as e,world as t}from"@minecraft/server"
import{warnThrottled as o}from"../core/events.js"
import{fmtMoney as r}from"../core/money.js"
import{echestCfg as n,slotPrice as c,unlockedCount as i}from"./config.js"
import{LOCK_ITEM as s,SLOTS as m}from"./ids.js"
export const lockCmd=e=>`replaceitem entity @s slot.enderchest ${e} keep ${s} 1 0 {"keep_on_death":{}}`
export const hasLockCmd=e=>`execute if entity @s[hasitem={item=${s},location=slot.enderchest,slot=${e}}]`
export const anyLockCmd=(e,t)=>`execute if entity @s[hasitem={item=${s},location=slot.enderchest,slot=${e}..${t}}]`
export const clearCmd=e=>`replaceitem entity @s slot.enderchest ${e} destroy air`
function a(e,t){try{return(e.runCommand(t)?.successCount??0)>0}catch(e){return o("echest.cmd",e),!1}}function l(e){try{const t=e.getComponent("minecraft:ender_inventory")?.container
return!1===t?.isValid?void 0:t}catch{return}}export const isLock=e=>e?.typeId===s
export function lockName(e,t=n()){return`§r§c§lLOCKED SLOT §r§7- §a${r(c(e+1,t))}`}export function lockStack(t,o=n()){const r=new e(s,1)
return r.keepOnDeath=!0,r.nameTag=lockName(t,o),r.setLore(["§7Slots unlock in order.","§7Click to buy the next one,","§7or Menu > Ender Chest Slots."]),r}function f(e,t,o,r){for(let e=0;e<r;e++)if(!t.getItem(e))return t.moveItem(o,e,t),!0
const n=e.getComponent("minecraft:inventory")?.container
return!(!n||0===n.emptySlotsCount||(t.transferItem(o,n),t.getItem(o)))}export function syncPlayer(e,t=n()){const o={locked:0,cleared:0,moved:0,stuck:0},r=t.enabled?i(e,t):m,c=l(e)
if(!c)return function(e,t,o){for(let r=t;r<m;r++)a(e,lockCmd(r))&&o.locked++
if(t>0&&a(e,`execute if entity @s[hasitem={item=${s},location=slot.enderchest,slot=${0}..${t-1}}]`))for(let r=0;r<t;r++)clearLockAt(e,r)&&o.cleared++
return o}(e,r,o)
for(let n=0;n<m;n++){const i=c.getItem(n)
n<r?isLock(i)&&(c.setItem(n,void 0),o.cleared++):i?isLock(i)?i.nameTag!==lockName(n,t)&&c.setItem(n,lockStack(n,t)):f(e,c,n,r)?(c.setItem(n,lockStack(n,t)),o.moved++):o.stuck++:(c.setItem(n,lockStack(n,t)),o.locked++)}return o.moved&&e.sendMessage(`§e[SkyGen] §7${o.moved} item${o.moved>1?"s":""} in locked ender chest slots moved to free space.`),o}export function clearLockAt(e,t){const o=l(e)
return o?!!isLock(o.getItem(t))&&(o.setItem(t,void 0),!0):a(e,hasLockCmd(t))&&a(e,clearCmd(t))}export function stripCarried(e){let t=0
try{const o=e.getComponent("minecraft:cursor_inventory")
isLock(o?.item)&&(o.clear(),t++)}catch(e){o("echest.cursor",e)}const r=e.getComponent("minecraft:inventory")?.container
if(r)for(let e=0;e<r.size;e++)isLock(r.getItem(e))&&(r.setItem(e,void 0),t++)
return t}export function lockOnCursor(e){try{return isLock(e.getComponent("minecraft:cursor_inventory")?.item)}catch{return!1}}export function removeIfLockDrop(e){try{return!("minecraft:item"!==e?.typeId||!isLock(e.getComponent("minecraft:item")?.itemStack)||(e.remove(),0))}catch{return!1}}export function removeDropped(){let e=0
for(const o of["minecraft:overworld","minecraft:nether","minecraft:the_end"]){let r=[]
try{r=t.getDimension(o).getEntities({type:"minecraft:item"})}catch{continue}for(const t of r)removeIfLockDrop(t)&&e++}return e}