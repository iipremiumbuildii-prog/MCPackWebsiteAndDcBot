import{BlockPermutation as e,GameMode as t,system as n,world as o}from"@minecraft/server"
import{onInteractBefore as r,onItemUseBefore as i,PRIORITY as c,warnThrottled as a}from"../core/events.js"
import{cleanTier as s,tierSuffix as l}from"../core/genitem.js"
import{err as m,ok as u,sound as f}from"../core/ui.js"
import{addVec as g,clamp as d,faceOffset as p,prettyId as v}from"../core/util.js"
import{genTypeOfBlockId as h}from"./eggs.js"
import{genOpts as y}from"./levels.js"
import{countGens as k,eggTypeOf as b,eggUpgradesOf as x,getGenType as I,makeGenEggs as $,maxGens as j,placedBlockOf as S}from"./registry.js"
import{getGen as P,setGen as w}from"./storage.js"
import{canBuild as E,regionFlag as T}from"../world/regions.js"
export function containerOf(e){return e.getComponent("minecraft:inventory")?.container}export function giveItem(e,t){const n=containerOf(e),o=n?n.addItem(t):t
if(!o)return!0
try{e.dimension.spawnItem(o,e.location)}catch(e){return a("gens.give",e),!1}return!1}export function giveEggs(e,t,n,o){let r=!0
for(const i of $(t,n,o))giveItem(e,i)||(r=!1)
return r}function G(t,n){try{return t.setPermutation(e.resolve(n)),!0}catch(e){return a("gens.place.setBlock",e),!1}}function O(e,o,r,i){const c=I(i)
if(!c||c.deleted)return m(e,"That gen type no longer exists.")
if(!c.enabled)return m(e,`§f${c.name}§c gens are disabled right now.`)
const g=e.getGameMode()===t.Creative,p=function(e,t){const n=containerOf(e)?.getItem(e.selectedSlotIndex)
return n&&b(n)===t?n:void 0}(e,i)
if(!p&&!g)return m(e,"You are not holding that gen egg any more.")
const h=x(p),$=o.heightRange
if(r.y<$.min||r.y>$.max)return m(e,"That is outside the world.")
const O=o.getBlock(r)
if(!O)return m(e,"That chunk is not loaded yet - move closer.")
if(!O.isAir)return m(e,"A gen needs an empty block to grow in.")
if(P(o,r))return m(e,"There is already a gen there.")
if(!1===T(o,r,"gens"))return m(e,"Gens cannot be placed in this zone.")
if(!E(e,o,r))return m(e,"You cannot build here.")
const B=j()
if(B>0&&k(e.id)>=B)return m(e,`You have hit your gen limit (§f${B}§c). Pick one up or upgrade instead.`)
const C=S(c)
if(!(G(O,C)||C!==c.block&&G(O,c.block)))return m(e,`§f${v(c.block)}§c could not be placed (is that block id valid?).`)
const L={t:i,o:e.id,n:e.name}
if(h){const e=y(),t=d(Math.floor(h.l??0),0,e.maxLevel),n=d(Math.floor(h.s??0),0,e.maxStorageLevel)
t&&(L.l=t),n&&(L.s=n),h.m&&(L.m=1),s(h.v)>1&&(L.v=s(h.v))}"drop"===c.mode&&(L.d=n.currentTick+c.interval),w(o,r,L),function(e,n){if(e.getGameMode()===t.Creative)return!0
const o=containerOf(e),r=e.selectedSlotIndex,i=o?.getItem(r)
return!(!i||b(i)!==n||(i.amount>1?(i.amount-=1,o.setItem(r,i)):o.setItem(r,void 0),0))}(e,i)||a("gens.place.consume",new Error(`no egg to consume for ${i}`)),f(e,"random.pop",1.2)
const M=L.l||L.s||L.m?` §7(L${L.l??0}, slot L${L.s??0}${L.m?", auto miner":""} restored)`:""
u(e,`Placed a §f${c.name}${l(L.v)}§a gen.${M}`)}export function eggPlacement(e){const t=b(e.itemStack)
if(t&&(e.player?.isSneaking||!function(e){try{return!!e?.getComponent("minecraft:inventory")}catch{return!1}}(e.block)))return t}r(c.GENS,e=>{const t=eggPlacement(e)
if(!t)return!1
if(e.cancel=!0,!e.isFirstEvent)return!0
const o=e.player,r=e.block.dimension,i=g(e.block.location,p(e.blockFace))
return n.run(()=>{o.isValid&&O(o,r,i,t)}),!0},"gens.place"),o.beforeEvents.playerPlaceBlock.subscribe(e=>{if(h(e.permutationToPlace?.type?.id)){e.cancel=!0
try{const{player:t,block:o}=e,r=o.dimension,i={x:o.location.x,y:o.location.y,z:o.location.z}
n.run(()=>{if(!t.isValid)return
const e=b(containerOf(t)?.getItem(t.selectedSlotIndex))
e&&O(t,r,i,e)})}catch(e){a("gens.placeBlock",e)}}}),i(c.GENS,e=>!!b(e.itemStack)&&(e.cancel=!0,!0),"gens.eggUse")
