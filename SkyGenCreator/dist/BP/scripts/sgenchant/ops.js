import{prettyId as n}from"../core/util.js"
import{effectText as e,ENCHANTS as t,findEnchant as o,cleanLevel as s,levelText as r,LORE_ONLY as a,MAX_LEVEL as m}from"./data.js"
import{forgetActive as i}from"./active.js"
import{applyEnchant as c,canHoldSg as l,clearEnchants as h,dullReason as d,listEnchants as u,removeEnchant as f}from"./item.js"
export function heldSlot(n){const e=n.getComponent("minecraft:inventory")?.container,t=n.selectedSlotIndex
return{inv:e,slot:t,stack:e?.getItem(t)}}const k="Hold the item you want to change in your main hand."
function g(n,e,t){e.inv.setItem(e.slot,t),i(n)}export function enchantHeld(t,a,i){const h=o(a)
if(!h)return{ok:!1,msg:`Unknown enchantment "${a??""}". Try /sgenchant list or /sgenchant help.`}
const u=s(i)
if(void 0===u)return{ok:!1,msg:`The level must be a whole number from 1 to ${m}.`}
const f=heldSlot(t)
if(!f.stack)return{ok:!1,msg:k}
const $=f.stack
if(!l($))return{ok:!1,msg:`That ${n($.typeId)} stacks and its lore is full (20 lines): there is nowhere to keep an SG enchant.`}
const p=c($,h.id,u)
g(t,f,$)
const y=`${h.name} ${r(u)} is on your ${n($.typeId)}`
if("real"===p)return{ok:!0,mode:p,msg:`${y} (a real enchantment).`}
const v=d(f.inv.getItem(f.slot))
return{ok:!0,mode:p,dull:v,msg:`${y} (SG enchant: ${e(h.id)}).${v?` This item can't shine (${v}).`:""}`}}export function removeHeld(e,t){const s=o(t)
if(!s)return{ok:!1,msg:`Unknown enchantment "${t??""}". Usage: /sgenchant remove <enchantment>`}
const r=heldSlot(e)
if(!r.stack)return{ok:!1,msg:k}
const a=r.stack
return f(a,s.id)?(g(e,r,a),{ok:!0,msg:`${s.name} removed from your ${n(a.typeId)}.`}):{ok:!1,msg:`Your ${n(a.typeId)} has no ${s.name}.`}}export function clearHeld(e){const t=heldSlot(e)
if(!t.stack)return{ok:!1,msg:k}
const o=t.stack,s=h(o)
return g(e,t,o),{ok:!0,msg:s?`Removed ${s} enchantment${1===s?"":"s"} from your ${n(o.typeId)}.`:`Your ${n(o.typeId)} had no enchantments.`}}export function listHeld(e){const t=heldSlot(e)
if(!t.stack)return{ok:!1,msg:k}
const o=u(t.stack).filter(n=>"glint"!==n.kind)
if(!o.length)return{ok:!0,list:o,msg:`Your ${n(t.stack.typeId)} has no enchantments.`}
const s=o.map(n=>`§f${n.name} ${r(n.level)} §7${"sg"===n.kind?"(SG)":"(real)"}`)
return{ok:!0,list:o,msg:`Enchantments on your ${n(t.stack.typeId)}:\n${s.join("\n")}`}}export function helpText(){return["§f/sgenchant <enchantment> <level>§7 - level 1-32767 on the held item","§f/sgenchant remove <enchantment>§7, §f/sgenchant clear§7, §f/sgenchant list§7, §f/sgenchant menu","§7Up to the normal max (and when the item takes it) it is a real enchantment. Anything above is an SG enchant: it shows in the lore and the pack makes it work while the item is in your hand, off-hand or armour slots.",...t.map(n=>`§f${n.name}§7: ${e(n.id)}`),a.length?`§7Lore only: ${a.map(n=>o(n).name).join(", ")}.`:"§7Every enchantment above does something at SG levels."].join("\n")}