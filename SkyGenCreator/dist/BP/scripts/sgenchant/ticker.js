import{system as e,world as t}from"@minecraft/server"
import{every as n,warnThrottled as i}from"../core/events.js"
import{F as o}from"./data.js"
import{activeLevels as r,ARMOUR as a,forgetActive as s}from"./active.js"
import{readSg as c}from"./item.js"
const f=new Set(["night_vision"]),l=new Map,d=new Map,p=new Map
let u=0
export function wantedEffects(e,t){const n={},i=(e,t)=>{n[e]=Math.max(n[e]??-1,t)},r=!0===(a=e).isInWater||!0===a.isSwimming
var a
return t.efficiency&&i("haste",o.haste(t.efficiency)),t.aqua_affinity&&r&&(i("conduit_power",0),i("haste",o.aquaHaste(t.aqua_affinity))),t.respiration&&r&&(i("water_breathing",0),t.respiration>=10&&i("night_vision",0)),t.depth_strider&&r&&i("speed",o.speed(t.depth_strider,3)),t.soul_speed&&function(e){try{const t=e.dimension.getBlock({x:Math.floor(e.location.x),y:Math.floor(e.location.y-.2),z:Math.floor(e.location.z)})
return"minecraft:soul_sand"===t?.typeId||"minecraft:soul_soil"===t?.typeId}catch{return!1}}(e)&&i("speed",o.speed(t.soul_speed,2)),t.swift_sneak&&e.isSneaking&&i("speed",o.speed(t.swift_sneak,2)),n}export function frostWalk(e,t){const n=e.dimension,i=Math.floor(e.location.y)-1,r=Math.floor(e.location.x),a=Math.floor(e.location.z),s=n.heightRange
if(i<s.min||i+1>=s.max)return 0
const c=n.getBlock({x:r,y:i,z:a})?.typeId
if("minecraft:water"!==c&&"minecraft:frosted_ice"!==c)return 0
const f=o.frostRadius(t)
let l=0
for(let e=-f;e<=f;e++)for(let t=-f;t<=f;t++){if(e*e+t*t>f*f)continue
const o=n.getBlock({x:r+e,y:i,z:a+t})
if("minecraft:water"!==o?.typeId)continue
let s=0
try{s=Number(o.permutation.getState("liquid_depth")??0)}catch{s=0}if(0!==s)continue
const c=n.getBlock({x:r+e,y:i+1,z:a+t})
c&&!c.isAir||(o.setType("minecraft:frosted_ice"),l++)}return l}function h(e){const t=c(e)
return t.levels.binding?`${e.typeId}|${JSON.stringify(t.levels)}`:void 0}export function keepBound(e){const t=e.getComponent("minecraft:equippable")
if(!t)return 0
const n=d.get(e.id)??new Map,i=function(e){try{return"creative"===String(e.getGameMode()).toLowerCase()}catch{return!1}}(e)
let o=0
for(const r of a){const a=t.getEquipment(r),s=a?h(a):void 0
if(s){n.set(r,s)
continue}const c=n.get(r)
if(n.delete(r),!c||i)continue
const f=e.getComponent("minecraft:inventory")?.container
if(f)for(let e=0;e<f.size;e++){const i=f.getItem(e)
if(i&&h(i)===c){f.setItem(e,a),t.setEquipment(r,i),n.set(r,c),o++
break}}}if(o){s(e)
try{e.sendMessage("§c[SG Enchant]§r §7That armour has §cCurse of Binding§7 - it stays on.")}catch{}}return n.size?d.set(e.id,n):d.delete(e.id),o}export function visit(e){if(!e?.isValid)return
const n=r(e);(function(e,n){const o=l.get(e.id)??new Map,r=Math.max(60,5*Math.ceil(Math.max(1,t.getAllPlayers().length)/6)+40)
for(const[t,a]of Object.entries(n))try{e.addEffect(t,f.has(t)?Math.max(r,400):r,{amplifier:a,showParticles:!1}),o.set(t,a)}catch(e){i("sgenchant.effect",e)}for(const[t,i]of o)if(!(t in n)){o.delete(t)
try{const n=e.getEffect(t)
n&&n.amplifier===i&&e.removeEffect(t)}catch{}}o.size?l.set(e.id,o):l.delete(e.id)})(e,wantedEffects(e,n)),n.frost_walker&&frostWalk(e,n.frost_walker),(n.binding||d.has(e.id))&&keepBound(e)}function m(){let e=0
for(const t of p.values()){try{visit(t)}catch(e){i("sgenchant.tick",e)}e++}p.clear()
const n=t.getAllPlayers()
for(let t=0;t<n.length&&e<6;t++){u=(u+1)%n.length
try{visit(n[u])}catch(e){i("sgenchant.tick",e)}e++}}let g=!1
export function wireTicker(){g||(g=!0,n(5,"sgenchant.tick",m),t.afterEvents.playerHotbarSelectedSlotChange.subscribe(e=>{s(e.player),p.set(e.player.id,e.player)}),t.afterEvents.playerLeave.subscribe(e=>{l.delete(e.playerId),d.delete(e.playerId),p.delete(e.playerId)}))}