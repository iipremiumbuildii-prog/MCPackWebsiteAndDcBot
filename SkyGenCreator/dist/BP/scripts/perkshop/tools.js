import{EquipmentSlot as e,system as t,world as r}from"@minecraft/server"
import{every as a,warnThrottled as n}from"../core/events.js"
import{activeLevel as i}from"./perks.js"
const o=[e.Head,e.Chest,e.Legs,e.Feet,e.Offhand],s=new Map,c=new Map
let p=!1
export function repairStack(e,t=!1){const r=e?.getComponent("minecraft:durability")
return!(!(r&&r.damage>0)||t&&!function(e){const t=e.maxDurability
return!(t>0)||e.damage>=Math.max(1,Math.floor(.2*t))||t-e.damage<=12}(r)||(r.damage=0,0))}export function repairHand(e,t,r,a=!1){const n=e.getComponent("minecraft:inventory")?.container
if(!n||t<0||t>=n.size)return!1
const i=n.getItem(t)
return!(!i||r&&i.typeId!==r||!repairStack(i,a)||(n.setItem(t,i),0))}export function repairArmour(e){const t=e.getComponent("minecraft:equippable")
if(!t)return 0
let r=0
for(const e of o){const a=t.getEquipment(e)
repairStack(a)&&t.setEquipment(e,a)&&r++}return r}function u(e){return"minecraft:player"===e?.typeId&&e.isValid}function l(){p||(p=!0,t.run(d))}function d(){p=!1
for(const e of s.values())try{e.player.isValid&&repairHand(e.player,e.slot,e.typeId,!0)}catch(e){n("perkshop.unbreakable.hand",e)}s.clear()
for(const e of c.values())try{e.isValid&&repairArmour(e)}catch(e){n("perkshop.unbreakable.armour",e)}c.clear()}export function queueHandRepair(e,t){!t||!u(e)||i(e,"unbreakable")<1||(s.set(e.id,{player:e,slot:e.selectedSlotIndex,typeId:t}),l())}export function queueArmourRepair(e){!u(e)||i(e,"unbreakable")<2||(c.set(e.id,e),l())}const f=new Map
function m(){for(const e of r.getAllPlayers()){const r=i(e,"unbreakable")
if(!(r<1))try{const a=t.currentTick-(f.get(e.id)??-1/0)<40
repairHand(e,e.selectedSlotIndex,void 0,a),r>=2&&repairArmour(e)}catch(e){n("perkshop.unbreakable.sweep",e)}}}r.afterEvents.playerBreakBlock.subscribe(e=>{e.player&&f.set(e.player.id,t.currentTick),queueHandRepair(e.player,e.itemStackAfterBreak?.typeId)}),r.afterEvents.playerLeave.subscribe(e=>f.delete(e.playerId)),r.afterEvents.entityHitEntity.subscribe(e=>{const t=e.damagingEntity
"minecraft:player"===t?.typeId&&queueHandRepair(t,function(e){try{return e.getComponent("minecraft:inventory")?.container?.getItem(e.selectedSlotIndex)?.typeId}catch{return}}(t))}),r.afterEvents.entityHurt.subscribe(e=>{"minecraft:player"===e.hurtEntity?.typeId&&queueArmourRepair(e.hurtEntity)}),r.afterEvents.itemReleaseUse.subscribe(e=>queueHandRepair(e.source,e.itemStack?.typeId)),r.afterEvents.itemUse.subscribe(e=>queueHandRepair(e.source,e.itemStack?.typeId)),r.afterEvents.itemStopUseOn.subscribe(e=>queueHandRepair(e.source,e.itemStack?.typeId)),r.afterEvents.playerInteractWithBlock.subscribe(e=>{e.isFirstEvent&&queueHandRepair(e.player,e.beforeItemStack?.typeId)}),r.afterEvents.playerInteractWithEntity.subscribe(e=>queueHandRepair(e.player,e.beforeItemStack?.typeId))
export function startUnbreakable(){a(100,"perkshop.unbreakable",m)}