import{EquipmentSlot as e,system as t,world as r}from"@minecraft/server"
import{Store as n}from"../core/db.js"
import{isAdmin as o}from"../core/perm.js"
import{MAX_LEVEL as c}from"./data.js"
import{sgLevels as a}from"./item.js"
const i=new n("sgenchant",()=>({everyone:!1}))
export function mayEnchant(e){try{return o(e)||!0===i.data.everyone}catch{return!1}}export function everyoneAllowed(){return!0===i.data.everyone}export function setEveryoneAllowed(e){i.data.everyone=!!e,i.save()}const s=[e.Offhand,e.Head,e.Chest,e.Legs,e.Feet],f=[e.Head,e.Chest,e.Legs,e.Feet],p=6*c,l=new Map
export{f as ARMOUR,s as WORN}
export function heldItem(e){try{return e.getComponent("minecraft:inventory")?.container?.getItem(e.selectedSlotIndex)}catch{return}}export function activeStacks(e){const t=[],r=heldItem(e)
let n
r&&t.push({where:"hand",stack:r})
try{n=e.getComponent("minecraft:equippable")}catch{n=void 0}if(n)for(const e of s)try{const r=n.getEquipment(e)
r&&t.push({where:e,stack:r})}catch{}return t}export function activeLevels(e){if(!e?.isValid)return{}
const r=t.currentTick,n=l.get(e.id)
if(n&&r-n.tick<5)return n.levels
const o={}
for(const{stack:t}of activeStacks(e))for(const[e,r]of Object.entries(a(t)))o[e]=Math.min(p,(o[e]??0)+r)
return l.set(e.id,{tick:r,levels:o}),o}export function levelOf(e,t){return activeLevels(e)[t]??0}export function forgetActive(e){l.delete("string"==typeof e?e:e?.id)}let v=!1
export function wireActive(){v||(v=!0,r.afterEvents.playerHotbarSelectedSlotChange.subscribe(e=>forgetActive(e.player)),r.afterEvents.playerInventoryItemChange.subscribe(e=>forgetActive(e.player)),r.afterEvents.playerLeave.subscribe(e=>forgetActive(e.playerId)))}