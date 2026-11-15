import{system as t,world as e}from"@minecraft/server"
import{safe as i}from"../core/events.js"
import{isAdmin as r}from"../core/perm.js"
import{err as o,flow as n}from"../core/ui.js"
import{openFloating as s}from"./floating_menu.js"
export const FLOATING_TEXT_ITEM="sg:floating_text"
const a=new Map
function c(e){if(!e?.isValid)return
const i=t.currentTick
if(!(i-(a.get(e.id)??-100)<10)){if(a.set(e.id,i),!r(e))return o(e,"Only admins can use the Floating Text item.")
n(e,t=>s(t))}}export function initFloatingItem(){e.afterEvents.itemUse.subscribe(i("floating.item",t=>{"sg:floating_text"===t.itemStack?.typeId&&c(t.source)})),e.afterEvents.playerInteractWithBlock.subscribe(i("floating.item.block",t=>{const e=t.beforeItemStack??t.itemStack
"sg:floating_text"===e?.typeId&&c(t.player)})),e.afterEvents.playerLeave.subscribe(t=>a.delete(t.playerId))}