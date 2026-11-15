import{system as e,world as t}from"@minecraft/server"
import{every as n,warnThrottled as r}from"../core/events.js"
import{F as a}from"./data.js"
import{activeLevels as i,WORN as o}from"./active.js"
import{sgLevels as s}from"./item.js"
const c=new Map,l=new Map,d=new Map,f=new Map
let u=0,m=Math.random
export function setDurabilityRandom(e){m="function"==typeof e?e:Math.random}function y(e){const t=e.maxDurability
return t>0&&t-e.damage<=Math.max(12,Math.floor(.1*t))}export function fixStack(e,t,n={}){let r
try{r=t?.getComponent("minecraft:durability")}catch{r=void 0}if(!r)return!1
const i=s(t),o=i.unbreaking??0,l=i.mending??0
if(!o&&!l)return c.delete(e),!1
if(n.nearOnly&&!y(r))return!1
const d=r.damage,f=c.get(e)
let u=0
if(o&&f&&f.typeId===t.typeId&&d>f.damage){const e=d-f.damage
u+=o>=100?e:(p=e*o/(o+1),Math.floor(p)+(m()<p-Math.floor(p)?1:0))}var p
l&&(u+=Math.round(a.mending(l)*Math.max(1,n.elapsed??40)/40))
const g=Math.max(0,d-u)
return g===d?(c.set(e,{typeId:t.typeId,damage:d}),!1):!(n.mining&&!n.nearOnly&&!y(r)||(r.damage=g,c.set(e,{typeId:t.typeId,damage:g}),0))}export function fixPlayer(t,n=!1){if(!t?.isValid)return 0
const r=i(t)
if(!r.unbreaking&&!r.mending)return b(t.id),0
const a=e.currentTick,s=n?0:a-(l.get(t.id)??a-40)
n||l.set(t.id,a)
const c=a-(d.get(t.id)??-1/0)<40
let f=0
const u=t.getComponent("minecraft:inventory")?.container,m=t.selectedSlotIndex,y=u?.getItem(m)
y&&fixStack(`${t.id}|hand`,y,{nearOnly:n,mining:c,elapsed:n?0:s})&&(u.setItem(m,y),f++)
const p=t.getComponent("minecraft:equippable")
if(p)for(const e of o){const r=p.getEquipment(e)
r&&fixStack(`${t.id}|${e}`,r,{nearOnly:n,elapsed:n?0:s})&&(p.setEquipment(e,r),f++)}return f}function p(){const n=t.getAllPlayers(),a=e.currentTick
let i=0
for(let e=0;e<n.length&&i<3;e++){u=(u+1)%n.length
const e=n[u]
if(!(a-(l.get(e.id)??-1/0)<40)){try{fixPlayer(e)}catch(e){r("sgenchant.durability",e)}i++}}}function g(t){"minecraft:player"!==t?.typeId||f.has(t.id)||(f.set(t.id,t),f.size>1||e.run(()=>{for(const e of f.values())try{fixPlayer(e,!0)}catch(e){r("sgenchant.durability.near",e)}f.clear()}))}function b(e){for(const t of c.keys())t.startsWith(`${e}|`)&&c.delete(t)}let h=!1
export function wireDurability(){h||(h=!0,n(10,"sgenchant.durability",p),t.afterEvents.playerBreakBlock.subscribe(t=>{t.player&&(d.set(t.player.id,e.currentTick),g(t.player))}),t.afterEvents.entityHitEntity.subscribe(e=>g(e.damagingEntity)),t.afterEvents.entityHurt.subscribe(e=>g(e.hurtEntity)),t.afterEvents.itemReleaseUse.subscribe(e=>g(e.source)),t.afterEvents.playerHotbarSelectedSlotChange.subscribe(e=>c.delete(`${e.player.id}|hand`)),t.afterEvents.playerLeave.subscribe(e=>{return t=e.playerId,l.delete(t),d.delete(t),void b(t)
var t}))}