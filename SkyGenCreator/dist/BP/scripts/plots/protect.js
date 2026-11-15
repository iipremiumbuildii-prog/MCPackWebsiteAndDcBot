import{system as t,world as e}from"@minecraft/server"
import{onInteractBefore as n,onItemUseBefore as o,PRIORITY as r,safe as i,warnThrottled as s}from"../core/events.js"
import{isAdmin as c}from"../core/perm.js"
import{info as a}from"../core/ui.js"
import{addClaimAccessCheck as u}from"../gens/actions.js"
import{addMineAccessCheck as l}from"../gens/mine.js"
import{getGen as p}from"../gens/storage.js"
import{displayName as d,isMember as f,isTeamKey as m,roleOn as y,rulesOf as g}from"./keys.js"
import{closedLeftMs as b,fmtLeft as h}from"./lock.js"
import{cfg as I,plotAt as w}from"./plots.js"
const v=new Map,k=/^minecraft:(?:lever|trapdoor|fence_gate|[a-z0-9_]+_(?:door|trapdoor|fence_gate|button))$/,E=/^minecraft:(?:bow|crossbow|trident|snowball|egg|blue_egg|brown_egg|wind_charge|fishing_rod|splash_potion|lingering_potion)$/
export function isUseBlock(t){return"string"==typeof t&&k.test(t)}export function mayUsePlot(t,e){return!e?.ownerId||"visitor"!==y(e,t.id)||c(t)}function j(t,e,n){if("minecraft:player"!==t?.typeId||!e||!n||!1===I().enabled)return
const o=w(e,n)
return o&&!mayUsePlot(t,o)?o:void 0}function _(e,n){const o=t.currentTick
o-(v.get(e.id)??-1e3)<40||(v.set(e.id,o),t.run(()=>{e.isValid&&a(e,n)}))}function P(t,e,n){return m(t.ownerId)&&f(n,t.ownerId)&&f(e.o,t.ownerId)&&g(t.ownerId).shareGens}function $(t,e,n,o){if(!n||!o||!e?.o||!1===I().enabled)return!1
const r=w(n,o)
return!(!r?.ownerId||!f(e.o,r.ownerId))&&("trusted"===y(r,t.id)||P(r,e,t.id))}function V(t,e,n,o){if(!n||!o||!e?.o||!1===I().enabled)return!1
const r=w(n,o)
return!!r?.ownerId&&P(r,e,t.id)}function x(t){if(t?.damagingEntity)return t.damagingEntity
try{return t?.damagingProjectile?.getComponent("minecraft:projectile")?.owner}catch{return}}function S(t){if(!t.isValid)return!1
const e=w(t.dimension,t.location)
return!!e?.ownerId&&!0===g(e.ownerId).noPvp}function U(t){if(!1===I().enabled)return!1
const e=t.hurtEntity,n=x(t.damageSource)
return"minecraft:player"===e?.typeId&&"minecraft:player"===n?.typeId&&e.id!==n.id&&(S(e)||S(n))}function C(t){const e=t.hurtEntity
"minecraft:player"!==e?.typeId?e&&!function(t){try{return!!t.getComponent("minecraft:type_family")?.hasTypeFamily("monster")}catch{return!1}}(e)&&j(x(t.damageSource),e.dimension,e.location)&&(t.cancel=!0):U(t)&&(t.cancel=!0)}function B(t){const e=t.item
e&&j(t.entity,e.dimension,e.location)&&(t.cancel=!0)}function G(t){if(!1===I().enabled)return
const e=t.getImpactedBlocks(),n=e.filter(e=>!w(t.dimension,e.location))
n.length!==e.length&&t.setImpactedBlocks(n)}export function initPlotGuards(){l($),u(V),n(r.GENS-2,t=>{if(!1===I().enabled)return!1
const e=t.block,n=w(e.dimension,e.location)
if(!n||mayUsePlot(t.player,n))return!1
const o=b(n.ownerId),r=!o&&isUseBlock(e.typeId)&&!p(e.dimension,e.location)
if(r&&!t.itemStack)return!1
if(t.cancel=!0,!t.isFirstEvent)return!0
const i=d(n.ownerId,n.ownerName)
return _(t.player,o?`§f${i}§7's plot is closed for §f${h(o)}§7: visitors can look, but not touch.`:r?`§7Empty your hand to use doors, gates, buttons and levers on §f${i}§7's plot.`:e.getComponent("minecraft:inventory")?`That belongs to §f${i}§7 - ask them to trust you.`:`Visitors may only use doors, gates, buttons and levers on §f${i}§7's plot.`),!0},"plots.protect.visitors"),o(r.GENS-2,t=>{if(!E.test(t.itemStack?.typeId??""))return!1
const e=t.source,n=j(e,e.dimension,e.location)
return!(!n||!b(n.ownerId)||(t.cancel=!0,_(e,`§f${d(n.ownerId,n.ownerName)}§7's plot is closed: nothing may be shot, thrown or cast in it.`),0))},"plots.protect.shots"),e.beforeEvents.playerInteractWithEntity.subscribe(t=>{try{if(!1===I().enabled)return
const e=t.target
if("minecraft:player"===e.typeId)return
const n=w(e.dimension,e.location)
if(!n||mayUsePlot(t.player,n))return
t.cancel=!0}catch(t){s("plots.protect.entities",t)}})
const t=e.beforeEvents
t.entityHurt&&t.entityHurt.subscribe(i("plots.protect.hurt",C)),t.entityItemPickup&&t.entityItemPickup.subscribe(i("plots.protect.pickup",B)),t.explosion.subscribe(i("plots.protect.explosion",G)),e.afterEvents.entityHurt.subscribe(t=>{try{!1!==I().enabled&&function(t){if(!t.hurtEntity?.isValid||!U(t))return
const e=t.hurtEntity.getComponent("minecraft:health")
!e||e.currentValue<=0||e.setCurrentValue(Math.min(e.effectiveMax,e.currentValue+t.damage))}(t)}catch(t){s("plots.protect.pvp",t)}}),e.afterEvents.playerLeave.subscribe(t=>v.delete(t.playerId))}