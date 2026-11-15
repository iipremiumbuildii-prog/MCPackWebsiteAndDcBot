import{BlockTypes as e,system as t,world as n}from"@minecraft/server"
import{onBreakBefore as r,onInteractBefore as o,PRIORITY as i,safe as s}from"../core/events.js"
import{isAdmin as a}from"../core/perm.js"
import{err as c,flow as l,ok as d}from"../core/ui.js"
import{keyCrateOf as m,takeHeldKeys as u}from"./keys.js"
import{removeLabels as f}from"./labels.js"
import{isOpening as p,keyOpenProblem as k,MULTI_MAX as y,openAnimated as b,openMany as g}from"./open.js"
import{openPreview as h}from"./player.js"
import{enterCode as v}from"./redeem.js"
import{crateIdAt as w,getCrate as I,keyName as S,plainName as T,removeCrateBlock as j}from"./store.js"
const E=i.TOOLS-1,x=new Map
function B(e,n){const r=t.currentTick
r-(x.get(e.id)??-1e3)<40||(x.set(e.id,r),c(e,n))}export function useCrate(e,t,{slot:n,snap:r,sneaking:o,at:i}){if(!e.isValid)return
const s=I(t)
if(!s)return
if(r?.crate&&r.crate!==t){const t=I(r.crate)
return void B(e,t?`That is a ${S(t)} - it opens the ${T(t)} crate.`:"That key's crate no longer exists.")}if(r?.crate!==t)return void("code"!==s.openWith||s.comingSoon?l(e,e=>h(e,t,{at:i})):l(e,e=>v(e,t,i)))
const a=k(s)
if(a)return void B(e,a)
if(p(e))return void B(e,"Wait for your crate to finish opening.")
const c=o?Math.min(y,r.amount):1,d=u(e,t,n,r,c)
d?1===c?b(e,s,"key",i):g(e,s,d,"key",i):B(e,"Your hand changed before the key was used - nothing was taken. Try again.")}o(E,e=>{const n=w(e.block.dimension,e.block.location)
if(!n)return!1
if(e.cancel=!0,!e.isFirstEvent)return!0
const r=e.player,o=e.itemStack,i=o?{typeId:o.typeId,amount:o.amount,crate:m(o)}:void 0,a={slot:r.selectedSlotIndex,snap:i,sneaking:r.isSneaking,at:{dimension:e.block.dimension,location:{...e.block.location}}}
return t.run(s("crates.use",()=>useCrate(r,n,a))),!0},"crates.interact"),r(E,e=>{if(!w(e.block.dimension,e.block.location))return!1
const n=e.player,r=a(n)
return!(r&&n.isSneaking||(e.cancel=!0,t.run(()=>B(n,r?"Sneak while breaking to remove a crate block, or use Admin > Rewards & Events > Crates.":"Crates cannot be broken.")),0))},"crates.break"),n.afterEvents.playerBreakBlock.subscribe(s("crates.broken",e=>{const t=e.block.dimension,n=e.block.location,r=j(t,n)
if(!r)return
f(t,n)
const o=I(r)
d(e.player,`That block is no longer the ${o?T(o):r} crate.`)}))
const C=new Map,M=new Set,$=/^sg:(\w*wand|brush)$/
n.afterEvents.entityHitBlock.subscribe(s("crates.hit",e=>{const n=e.damagingEntity
if("minecraft:player"!==n?.typeId)return
const r=e.hitBlock,o=w(r.dimension,r.location)
if(!o)return
if($.test(function(e){try{return e.getComponent("minecraft:inventory")?.container?.getItem(e.selectedSlotIndex)?.typeId}catch{return}}(n)??""))return
if(n.isSneaking&&a(n))return
const i=t.currentTick
if(M.has(n.id)||i-(C.get(n.id)??-1e3)<20)return
C.set(n.id,i),M.add(n.id)
const s={dimension:r.dimension,location:{...r.location}}
l(n,async e=>{try{await h(e,o,{at:s})}finally{M.delete(e.id),C.set(e.id,t.currentTick)}})})),n.afterEvents.playerLeave.subscribe(e=>{C.delete(e.playerId),x.delete(e.playerId)}),n.beforeEvents.explosion.subscribe(s("crates.explosion",e=>{const t=e.getImpactedBlocks(),n=t.filter(t=>!w(e.dimension,t.location))
n.length!==t.length&&e.setImpactedBlocks(n)}))
const L=new Map
o(i.LATE,n=>{const r=n.itemStack
if(!r||(o=r.typeId,L.has(o)||L.set(o,void 0!==e.get(o)),!L.get(o))||!m(r))return!1
var o
if(n.cancel=!0,n.isFirstEvent){const e=n.player
t.run(()=>B(e,"That is a crate key - use it on its crate. Switch items to use other blocks."))}return!0},"crates.keyguard")
