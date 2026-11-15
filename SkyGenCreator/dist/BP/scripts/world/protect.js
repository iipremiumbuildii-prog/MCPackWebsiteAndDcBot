import{GameMode as e,system as t,world as n}from"@minecraft/server"
import{every as r,onBreakBefore as c,onInteractBefore as o,PRIORITY as a,safe as i}from"../core/events.js"
import{err as s}from"../core/ui.js"
import{addVec as l,faceOffset as m}from"../core/util.js"
import{canBuild as f,canInteract as p,getRegion as d,regionAt as u,regionFlag as b}from"./regions.js"
import{eggPlacement as k}from"../gens/place.js"
import{isBossGateType as y}from"../bosses/gate_ids.js"
import{VIEW_TYPE as g}from"../staff/invsee_ids.js"
const v=new Map
function _(e,n="You cannot build here."){const r=t.currentTick
r-(v.get(e.id)??-1e3)<40||(v.set(e.id,r),s(e,n))}c(a.PROTECT,e=>!f(e.player,e.dimension,e.block.location)&&(e.cancel=!0,t.run(()=>_(e.player)),!0),"protect.break"),o(a.PROTECT,e=>{const n=e.block.dimension,r=e.block.location,c=n=>(e.cancel=!0,e.isFirstEvent&&t.run(()=>_(e.player,n)),!0)
return p(e.player,n,r,function(e){try{return!!e.getComponent("minecraft:inventory")}catch{return!1}}(e.block))?!(!e.itemStack||f(e.player,n,l(r,m(e.blockFace))))&&c(void 0):c("You cannot use that here.")},"protect.interact")
const h=new Set(["minecraft:armor_stand","minecraft:item_frame","minecraft:glow_item_frame","minecraft:painting","minecraft:chest_minecart","minecraft:hopper_minecart","minecraft:command_block_minecart","minecraft:tnt_minecart","minecraft:chest_boat","minecraft:end_crystal"]),E=/^minecraft:(lead|name_tag|shears|bucket|saddle|.*_horse_armor|.*_dye|chest|.*_bucket)$/
n.beforeEvents.playerInteractWithEntity.subscribe(i("protect.entity",e=>{const{player:n,target:r,itemStack:c}=e
if(y(r.typeId))return
if(r.typeId===g)return
const o=h.has(r.typeId)
if(!p(n,r.dimension,r.location,o))return e.cancel=!0,void t.run(()=>_(n,"You cannot use that here."))
var a;(o||(a=c?.typeId,a&&E.test(a)))&&(f(n,r.dimension,r.location)||(e.cancel=!0,t.run(()=>_(n))))})),o(a.GENS-1,e=>{if(!k(e))return!1
const n=l(e.block.location,m(e.blockFace))
return!1===b(e.block.dimension,n,"gens")&&(e.cancel=!0,e.isFirstEvent&&t.run(()=>s(e.player,"Gens cannot be placed in this zone.")),!0)},"protect.gens")
const I=new Map
n.beforeEvents.playerPlaceBlock.subscribe(i("protect.placeHeld",e=>{const{player:n}=e
if(f(n,e.dimension,e.block.location))return
const r=n.getComponent("minecraft:inventory")?.container?.getItem(n.selectedSlotIndex)
r&&I.set(n.id,{tick:t.currentTick,stack:r.clone()})})),n.afterEvents.playerPlaceBlock.subscribe(i("protect.place",n=>{const{player:r,block:c,dimension:o}=n,a=I.get(r.id)
if(I.delete(r.id),f(r,o,c.location))return
let i=c.getItemStack(1,!0)
if(i&&a&&t.currentTick-a.tick<=1&&a.stack.typeId===i.typeId&&(i=a.stack,i.amount=1),o.setBlockType(c.location,"minecraft:air"),!i||r.getGameMode()===e.Creative)return
const s=r.getComponent("minecraft:inventory")?.container,l=s?.addItem(i)
l&&o.spawnItem(l,r.location)})),n.beforeEvents.explosion.subscribe(i("protect.explosion",e=>{const t=e.getImpactedBlocks().filter(t=>!1!==b(e.dimension,t.location,"explosions"))
e.setImpactedBlocks(t)}))
const w=new Map
function M(e,t){try{255===e.getEffect(t)?.amplifier&&e.removeEffect(t)}catch{}}r(10,"protect.sweep",()=>{for(const e of n.getAllPlayers()){const t=u(e.dimension,e.location)
!1===t?.flags.pvp?e.addEffect("weakness",40,{amplifier:255,showParticles:!1}):M(e,"weakness"),!0===t?.flags.invincible?e.addEffect("resistance",40,{amplifier:255,showParticles:!1}):M(e,"resistance")
const n=w.get(e.id),r=t?.name
if(r!==n){if(w.set(e.id,r),n){const t=d(n)?.flags.leaveMessage
t&&e.sendMessage(t)}t?.flags.enterMessage&&e.sendMessage(t.flags.enterMessage)}}}),n.afterEvents.playerLeave.subscribe(e=>{w.delete(e.playerId),v.delete(e.playerId)})
