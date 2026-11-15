import{system as e,world as t}from"@minecraft/server"
import{command as r}from"../core/cmd.js"
import{every as s,safe as o,warnThrottled as n}from"../core/events.js"
import{registerModule as i}from"../core/modules.js"
import"./reset.js"
import{flow as c}from"../core/ui.js"
import{posKey as a}from"../core/util.js"
import{isGenBlock as m}from"../gens/registry.js"
import{vanillaBlockOf as p}from"../gens/genloot.js"
import{openQuestAdmin as u}from"./admin_quests.js"
import{checkAchievements as l,countAchievementEvent as d}from"./achievements.js"
import{now as f}from"./clock.js"
import{questSettings as y}from"./defs.js"
import{countQuestEvent as b,notifyFinished as v,questCounter as k,refreshQuests as h}from"./progress.js"
import{redeemCode as j}from"./redeem.js"
import{flushDirty as q,flushState as g,forgetState as w}from"./state.js"
import{ICONS as E,openAchievements as x,openQuests as I,openRedeem as S,reportRedeem as B}from"./ui_player.js"
const P=new Map
function _(e){return P.has(e)}export function countEvent(e,t,r,s=1){r&&(y().enabled&&b(e,t,r,s),d(e,t,r,s))}function A(e){const t=e.block.location,r=a(e.dimension,t);(m(e.dimension,t)||!_(r))&&countEvent(e.player,"break",p(e.brokenBlockPermutation?.type?.id))}function C(e){const t=a(e.dimension,e.block.location),r=!_(t)
!function(e){P.delete(e),P.set(e,!0),P.size>4096&&P.delete(P.keys().next().value)}(t),r&&countEvent(e.player,"place",e.block.typeId)}function M(e){const t=e.damageSource?.damagingEntity
if("minecraft:player"!==t?.typeId)return
const r=e.deadEntity
r&&"minecraft:player"!==r.typeId&&countEvent(t,"kill_mobs",r.typeId)}function R(e){"minecraft:player"===e.source?.typeId&&function(e){if(!e)return!1
if(/potion|milk_bucket/.test(e.typeId))return!0
try{return!!e.getComponent("minecraft:food")}catch{return!1}}(e.itemStack)&&countEvent(e.source,"consume",e.itemStack.typeId)}function N(e,t=f(),r=y()){r.enabled&&(h(e,t,r),v(e)),l(e,r)}export function sweepNow(){const e=y(),r=f(),s=t.getAllPlayers()
for(const t of s)try{N(t,r,e)}catch(e){n("quests.sweep",e)}q(s)}r({name:"quests",description:"Your daily, weekly and one-time quests"},e=>c(e.player,e=>I(e))),r({name:"achievements",description:"Your achievements and what comes next"},e=>c(e.player,e=>x(e))),r({name:"redeem",description:"Redeem a code, or open the redeem screen",params:[{name:"code",type:"string",optional:!0}]},(e,t)=>t?B(e.player,j(e.player,t)):c(e.player,e=>S(e))),r({name:"questadmin",description:"Edit quests, achievements and redeem codes",permission:"admin"},e=>c(e.player,e=>u(e))),i({id:"quests",init:function(){t.afterEvents.playerBreakBlock.subscribe(o("quests.break",A)),t.afterEvents.playerPlaceBlock.subscribe(o("quests.place",C)),t.afterEvents.entityDie.subscribe(o("quests.kill",M)),t.afterEvents.itemCompleteUse.subscribe(o("quests.consume",R)),t.afterEvents.playerSpawn.subscribe(o("quests.join",e=>{e.initialSpawn&&N(e.player)})),t.beforeEvents.playerLeave.subscribe(e=>{try{g(e.player)}catch{}w(e.player.id)}),e.beforeEvents.shutdown.subscribe(()=>{try{q(t.getAllPlayers())}catch(e){console.warn(`[SkyGen] quest shutdown flush failed: ${e}`)}}),s(100,"quests.sweep",sweepNow)},hud:e=>({quests:k(e)}),adminMenu:{text:"Quests & Rewards",icon:E.quests,open:u},playerMenu:[{text:"Quests",icon:E.quests,group:"server",open:I},{text:"Achievements",icon:E.achievements,group:"server",open:x},{text:"Redeem Code",icon:E.redeem,group:"server",open:S}]})
