import{Difficulty as e,ItemStack as t,system as o,world as n}from"@minecraft/server"
import{safe as s}from"../core/events.js"
import{isAdmin as i}from"../core/perm.js"
import{canBuild as r}from"../world/regions.js"
import{classById as a}from"../classes/data.js"
import{mayEnter as d,zoneBoxes as m}from"../classes/zones.js"
import{formOf as c}from"./data.js"
import{lastGateTap as l}from"./gate_ids.js"
import{HOVER_GROUND as u,spawnSpot as h}from"./spot.js"
export{u as HOVER_GROUND,h as spawnSpot}
export const SUMMONS={"sg:summon_wraith":{entity:"sg:boss_wraith",direct:!0,hover:!0,size:2,height:3,name:"the Hollow Wraith",appears:"The Hollow Wraith tears free of the Hollow!",hint:"Everyone who damages her gets drops for their own class.",sound:"mob.evocation_illager.prepare_summon"},"sg:summon_colossus":{entity:"sg:boss_colossus",direct:!0,size:2,height:4,name:"the Seedstone Colossus",appears:"The Seedstone Colossus climbs out of the ground!",hint:"Everyone who damages it gets drops for their own class.",sound:"mob.ravager.roar"},"tnt:invocar_boss":{entity:"tnt:lord_demon_selado",name:"the Demon King",appears:"The sealed Demon King appears.",wake:"Use a Demon King's Eye on it to wake it."},"tnt:invocar_boss_golem_shadow":{entity:"tnt:golem_shadow_selado",name:"the Shadow Golem",appears:"The sealed Shadow Golem appears.",wake:"Use a Rebirth Crystal on it to wake it."},"tnt:portal":{entity:"tnt:pedra",name:"the Ender Warlord",appears:"A Portal Stone appears.",wake:"Use 7 Eyes of Ender on it, one at a time, to wake the Ender Warlord."}}
export const SEALED_TYPES=new Set(["tnt:lord_demon_selado","tnt:golem_shadow_selado","tnt:pedra","tnt:pedra_1","tnt:pedra_2","tnt:pedra_3","tnt:pedra_4","tnt:pedra_5","tnt:pedra_6"])
export const SUMMON_COOLDOWN_TICKS=600
export const SEALED_NEAR=16
export const LIVE_NEAR=32
export const ZONE_MARGIN=1
export const VANISH_CHECK_TICKS=2
const p=new Map,f=new Map,g=new Map
export function roomMessage(e){const t=e.size??1,o=e.height??2
return e.hover?`§cNo room for ${e.name}: it needs a clear space ${t} blocks wide and ${o} high, 1-3 blocks from you, over ground or water (at most ${u} blocks down) - never over the open void. Stand on your island or plot, away from walls and trees, and use the item again.`:`§cNo room for ${e.name}: it needs ${t}x${t} blocks of solid ground with ${o} free blocks above, 1-3 blocks from you. Stand on open, flat ground (at least ${t+2}x${t+2}, not a ledge, a one-wide path or the void's edge) and use the item again.`}function y(){try{return n.getDifficulty()===e.Peaceful}catch{return!1}}function w(e){return{x:Math.floor(e.x),y:Math.floor(e.y),z:Math.floor(e.z)}}export function closedZoneAt(e,t){let o
try{const t=e.dimension.id
o=m().filter(o=>o.dim===t&&!d(e,o.id))}catch(e){return void console.warn(`[SkyGen] bosses.summon: class zones unreadable: ${e}`)}if(!o.length)return
const n=w(e.location),s=w(t),i=s.x-1,r=s.y,c=s.z-1,l=s.x+1,u=s.y+2,h=s.z+1,p=o.find(e=>{return t=e,(o=n).x>=t.min.x&&o.x<=t.max.x&&o.y>=t.min.y&&o.y<=t.max.y&&o.z>=t.min.z&&o.z<=t.max.z||i<=e.max.x&&l>=e.min.x&&r<=e.max.y&&u>=e.min.y&&c<=e.max.z&&h>=e.min.z
var t,o})
return p?a(p.id)?.name??p.id:void 0}function b(e,t,o){try{return e.getEntities({location:t,maxDistance:o}).find(e=>SEALED_TYPES.has(e.typeId))}catch{return}}export function waitingSummon(e){const t=g.get(e.id)
if(!t)return
if(t.direct){try{if(t.entity?.isValid)return t.pos={...t.entity.location},t.entity}catch{}return void g.delete(e.id)}try{if(t.entity?.isValid&&SEALED_TYPES.has(t.entity.typeId))return t.pos={...t.entity.location},t.entity}catch{}let o
try{o=n.getDimension(t.dim)}catch{o=void 0}const s=o&&b(o,t.pos,4)
if(s)return t.entity=s,t.pos={...s.location},s
g.delete(e.id)}export function summonRefusal(e,t,o){if(i(e))return
const n=e.dimension
if(!r(e,n,w(e.location))||!r(e,n,w(t)))return{code:"protected",msg:"§cYou can only summon a boss where you may build - not in a protected zone or someone else's plot. Go to your own plot (or ground you may build on) and use the item again."}
const s=closedZoneAt(e,t)
if(s)return{code:"zone",msg:`§cYou cannot summon a boss inside (or at the edge of) the ${s} zone. Step out of it, face away from it and use the item again.`}
const a=waitingSummon(e)
if(a){let t=""
try{const e=w(a.location)
t=` It is at ${e.x}, ${e.y}, ${e.z}.`}catch{}return g.get(e.id)?.direct?{code:"waiting",msg:`§cYour last boss is still alive.${t} Defeat it (or have an admin remove it) before you summon another.`}:{code:"waiting",msg:`§cYour last boss is still sealed.${t} Wake it (or have an admin remove it) before you summon another.`}}return b(n,t,16)?{code:"crowded",msg:"§cA sealed boss already waits within 16 blocks. Move at least 16 blocks away from it and use the item again."}:o?.direct&&function(e,t){try{return e.getEntities({location:t,maxDistance:32}).find(e=>"fight"===c(e.typeId)?.kind)}catch{return}}(n,t)?{code:"crowded",msg:"§cA boss is already fighting within 32 blocks. Finish that fight, or move at least 32 blocks away, and use the item again."}:void 0}export function maySummonAt(e,t,o){return!summonRefusal(e,t,o)}export function trySummon(e,i){const r=SUMMONS[i]
if(!r||!e?.isValid)return"none"
const a=o.currentTick
if(a-(l(e.id)??-1e9)<10)return"gate"
if(a-(f.get(e.id)??-1e9)<10)return"dupe"
f.set(e.id,a)
const d=a-(p.get(e.id)??-1e9)
if(d<600)return e.sendMessage(`§cYou can summon another boss in ${Math.ceil((600-d)/20)}s.`),"cooldown"
if(!function(e,t){const o=e.getComponent("minecraft:inventory")?.container?.getItem(e.selectedSlotIndex)
return o?.typeId===t}(e,i))return"missing"
if(y())return e.sendMessage("§cBosses can't be summoned on Peaceful - the game removes hostile mobs there. Switch the world to Easy or harder (Settings > Game > Difficulty) and use the item again."),"peaceful"
const m=h(e,r.height??2,r.size??1,function(e){return e.hover?"hover":e.direct?"ground":"sealed"}(r))
if(!m)return e.sendMessage(roomMessage(r)),"room"
const u=summonRefusal(e,m,r)
if(u)return e.sendMessage(u.msg),u.code
let b
try{b=e.dimension.spawnEntity(r.entity,m)}catch(t){const o=String(t?.message??t).split("\n")[0].slice(0,120)
return e.sendMessage(`§cThe game refused to spawn ${r.name} here (${o}). Try a more open spot; if it keeps failing, tell an admin. Your item was kept.`),console.warn(`[SkyGen] bosses.summon: ${r.entity}: ${t}`),"failed"}!function(e,t){const o=e.getComponent("minecraft:inventory")?.container
if(!o)return!1
const n=e.selectedSlotIndex,s=o.getItem(n)
!s||s.typeId!==t||(s.amount>1?(s.amount-=1,o.setItem(n,s)):o.setItem(n,void 0))}(e,i),p.set(e.id,a),g.set(e.id,{entity:b,dim:e.dimension.id,pos:{...m},direct:!!r.direct}),function(e,i,r,a,d,m){o.runTimeout(s("bosses.summon.vanish",()=>{if(a.isValid)return
const o=n.getDimension(d)
let s=!1
try{s=!!o.getBlock(w(m))}catch{s=!1}if(!s)return
if(o.getEntities({location:m,maxDistance:4}).some(e=>c(e.typeId)||SEALED_TYPES.has(e.typeId)))return
if(g.get(e.id)?.entity===a&&g.delete(e.id),!e.isValid)return
p.delete(e.id),function(e,o){const n=e.getComponent("minecraft:inventory")?.container?.addItem(new t(o,1))
n&&e.dimension.spawnItem(n,e.location)}(e,i)
const l=y()?"The world is on Peaceful: switch it to Easy or harder.":"Something in this world clears hostile mobs (another add-on or a command)."
e.sendMessage(`§c${r.name[0].toUpperCase()}${r.name.slice(1)} vanished the moment it appeared. ${l} Your item was given back.`)}),2)}(e,i,r,b,e.dimension.id,m),e.sendMessage(`§d${r.appears} §f${r.wake??r.hint}`)
try{e.dimension.playSound(r.sound??"mob.wither.spawn",m,{volume:r.direct?1:.6})}catch{}return"ok"}let v=!1
export function initBossSummons(){v||(v=!0,n.afterEvents.itemUse.subscribe(s("bosses.summon.use",e=>trySummon(e.source,e.itemStack?.typeId))),n.afterEvents.playerInteractWithBlock.subscribe(s("bosses.summon.useOn",e=>{if(!e.isFirstEvent)return
const t=(e.beforeItemStack??e.itemStack)?.typeId
SUMMONS[t]&&trySummon(e.player,t)})),n.afterEvents.playerLeave.subscribe(s("bosses.summon.leave",e=>{f.delete(e.playerId)
const t=p.get(e.playerId)
void 0!==t&&o.currentTick-t>=600&&p.delete(e.playerId)})))}