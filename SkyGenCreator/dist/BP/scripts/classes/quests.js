import{system as e,world as t}from"@minecraft/server"
import{every as s,safe as i,warnThrottled as n}from"../core/events.js"
import{onMoneyChange as r}from"../core/money.js"
import{posKey as o}from"../core/util.js"
import{vanillaBlockOf as c}from"../gens/genloot.js"
import{isGenBlock as a}from"../gens/registry.js"
import{rawStat as l}from"../quests/state.js"
import{isHostileMobType as p}from"../upkeep/util.js"
import{count as f,flushDirty as u,flushPlayer as d,forgetPlayer as m,refreshBounties as y,tellCurrent as b}from"./quests_logic.js"
import{getClassId as k,onClassChange as h,onClassEvent as g}from"./state.js"
export{openClassBounties,openClassQuests,openCompletedQuests}from"./quests_ui.js"
const v=[["mine","mine","gen"],["sell","sell"],["earn","earn"],["playtime","playtime"],["gens","place_gen"]],w=new Map
export function checkStats(e){const t=k(e)
if(!t)return void w.delete(e.id)
const s={}
for(const[t]of v)s[t]=l(e,t)
const i=w.get(e.id)
if(w.set(e.id,{cls:t,v:s}),i&&i.cls===t)for(const[t,n,r]of v){const o=s[t]-i.v[t]
o>0&&f(e,n,r,o)}}const j=new Set
function q(e){if(p(e.typeId))return!0
try{return!!e.getComponent?.("minecraft:type_family")?.hasTypeFamily("monster")}catch{return!1}}const S=new Map
function E(t){const s=t.damageSource?.damagingEntity,i=t.deadEntity
if("minecraft:player"===s?.typeId&&i&&k(s))if("minecraft:player"!==i.typeId)f(s,"kill",{id:i.typeId,hostile:q(i)},1)
else{if(i.id===s.id||function(t,s){const i=e.currentTick
if(S.size>500)for(const[e,t]of S)i-t>=2400&&S.delete(e)
const n=`${t}>${s}`,r=S.get(n)
return S.set(n,i),void 0!==r&&i-r<2400}(s.id,i.id))return
f(s,"kill",{id:"minecraft:player"},1)}}const C=new Map
function _(e){const t=o(e.dimension??e.block.dimension,e.block.location)
C.delete(t),C.set(t,!0),C.size>4096&&C.delete(C.keys().next().value)}function x(e){if(!k(e.player))return
const t=e.dimension??e.block.dimension,s=e.block.location
if(!a(t,s)&&C.has(o(t,s)))return
const i=c(e.brokenBlockPermutation?.type?.id)
i&&f(e.player,"mine",i,1)}function B(t,s,i){if("ability"!==s&&"visit_shrine"!==s)return
const n="visit_shrine"===s?"string"==typeof i?i:i?.id??i?.classId:void 0
e.run(()=>{t?.isValid&&f(t,s,n,1)})}function I(t,s,i){s!==i&&(w.delete(t.id),e.run(()=>{t?.isValid&&(checkStats(t),y(t),i&&b(t))}))}let Q=0
export function sweepClassQuests(){const e=t.getAllPlayers()
for(const t of e)try{checkStats(t),y(t)}catch(e){n("classes.quests.sweep",e)}++Q%5==0&&u(e)}let P=!1
export function initClassQuests(){P||(P=!0,t.afterEvents.entityDie.subscribe(i("classes.quests.kill",E)),t.afterEvents.playerBreakBlock.subscribe(i("classes.quests.break",x)),t.afterEvents.playerPlaceBlock.subscribe(i("classes.quests.place",_)),t.afterEvents.playerSpawn.subscribe(i("classes.quests.join",e=>{e.initialSpawn&&(checkStats(e.player),y(e.player))})),r(({player:t,before:s,after:i})=>{i>s&&t&&function(t){j.has(t.id)||(j.add(t.id),e.run(()=>{j.delete(t.id),t.isValid&&checkStats(t)}))}(t)}),g(B),h(I),t.beforeEvents.playerLeave.subscribe(e=>{try{d(e.player)}catch{}m(e.player.id),w.delete(e.player.id),j.delete(e.player.id)}),e.beforeEvents.shutdown.subscribe(()=>{try{u(t.getAllPlayers())}catch(e){console.warn(`[SkyGen] class quest shutdown flush failed: ${e}`)}}),s(20,"classes.quests.sweep",sweepClassQuests))}