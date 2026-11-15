import{EquipmentSlot as e}from"@minecraft/server"
import{warnThrottled as r}from"../core/events.js"
import{addResetPart as t}from"../core/reset.js"
import{takeBackpack as n}from"./retired.js"
import{teleportToSpawn as o}from"./warps.js"
const i=new Set(["sg:menu"]),s=[e.Head,e.Chest,e.Legs,e.Feet,e.Offhand]
function c(e,t){try{t()}catch(t){r(`world.reset.${e}`,t)}}export function clearCarried(e){const r=e.getComponent("minecraft:inventory")?.container
if(r)for(let e=0;e<r.size;e++){const t=r.getItem(e)
t&&!i.has(t.typeId)&&r.setItem(e,void 0)}const t=e.getComponent("minecraft:equippable")
if(t)for(const e of s)t.getEquipment(e)&&t.setEquipment(e,void 0)
const o=e.getComponent("minecraft:ender_inventory")?.container
if(o)o.clearAll()
else for(let r=0;r<27;r++)c("ender",()=>e.runCommand(`replaceitem entity @s slot.enderchest ${r} air`))
c("cursor",()=>e.getComponent("minecraft:cursor_inventory")?.clear()),n(e),e.resetLevel(),c("xp",()=>{const r=e.xpEarnedAtCurrentLevel
"number"==typeof r&&r>0&&e.addExperience(-r)})
for(const r of e.getEffects())c("effect",()=>e.removeEffect(r.typeId))}t({id:"inventory",label:"Inventory, armour & ender chest",order:80,player:e=>clearCarried(e)}),t({id:"spawn",label:"Teleport to spawn",order:95,on:!0,player:e=>o(e)})
