import{system as e,world as t}from"@minecraft/server"
import{acExempt as o}from"../anticheat/movement_exempt.js"
import{Store as n}from"../core/db.js"
import{every as r,onItemUseBefore as a,PRIORITY as i,safe as l}from"../core/events.js"
import{addMoney as s,getMoney as c,takeMoney as d}from"../core/money.js"
import{setSetting as p,settings as m}from"../core/settings.js"
import{addStat as u,getStat as b,setStat as f}from"../core/stats.js"
import{err as y,info as g,menu as k,modal as v,ok as x}from"../core/ui.js"
import{floorMoney as w,parseAmount as C,parseCount as h}from"../core/util.js"
import{regionFlag as S}from"./regions.js"
import{suspendHud as E}from"../hud/hud.js"
import{inDuel as P}from"../pvp/duels.js"
const T=new n("combat_pvpx",()=>({killMoneyStealPercent:0,killXpTransferEnabled:!1,pearlCooldownSeconds:0,gappleCooldownSeconds:0,noGlideInCombat:!1}))
export function pvpExtras(){return T.data}export function setPvpExtra(e,t){T.data[e]=t,T.save()}const I=new Map,M=new Set
export function inCombat(t){const o=I.get(t.id)
return void 0!==o&&e.currentTick<o.until}export function combatSecondsLeft(t){const o=I.get(t.id)
if(!o)return 0
const n=o.until-e.currentTick
return n>0?Math.ceil(n/20):0}export function combatTagger(t){const o=I.get(t)
if(o&&!(e.currentTick>=o.until)&&o.byId)return{id:o.byId,name:o.byName}}export function isNight(){const e=t.getTimeOfDay()
return e>=13e3&&e<23e3}export function ruleActive(e){return"always"===e||"night"===e&&isNight()}export function teleportBlocked(e){return ruleActive(m().combatTeleportBlock)?combatSecondsLeft(e):0}export function teleportBlockedMessage(e){return`You are in combat — you can teleport in §f${e}s§c.`}function A(t,o){if("minecraft:player"!==t?.typeId)return
const n=I.get(t.id),r=void 0!==n&&e.currentTick<n.until,a={until:e.currentTick+Math.max(20,Math.round(20*m().combatTagSeconds)),byId:o?.id??(r?n.byId:void 0),byName:o?.name??(r?n.byName:void 0),warned:r&&n.warned}
I.set(t.id,a),!a.warned&&ruleActive(m().antiClog)&&(a.warned=!0,t.sendMessage("§cYou are in combat — logging out now drops your inventory."))}function L(e){try{return!1===S(e.dimension,e.location,"pvp")}catch{return!1}}t.afterEvents.entityHurt.subscribe(l("combat.tag",e=>{const t=e.hurtEntity,o=e.damageSource.damagingEntity
"minecraft:player"===t.typeId&&"minecraft:player"===o?.typeId&&(L(t)||L(o)||(A(t,o),A(o,t)))})),t.afterEvents.playerLeave.subscribe(e=>{I.delete(e.playerId),M.delete(e.playerId)}),r(10,"combat.timer",()=>{for(const e of t.getAllPlayers()){const t=combatSecondsLeft(e)
t>0?(M.add(e.id),E(e,20),e.onScreenDisplay.setActionBar(`§cIn combat §f${t}s`)):M.delete(e.id)&&(I.delete(e.id),e.onScreenDisplay.setActionBar("§aYou are out of combat."))}}),r(10,"combat.noglide",()=>{if(pvpExtras().noGlideInCombat)for(const e of t.getAllPlayers())inCombat(e)&&e.isGliding&&(o(e,"move",40),e.applyKnockback({x:0,z:0},.01))})
const B=new Map,N={"minecraft:ender_pearl":"pearlCooldownSeconds","minecraft:golden_apple":"gappleCooldownSeconds"}
a(i.LATE,t=>{const o=t.itemStack?.typeId,n=N[o]
if(!n)return!1
const r=pvpExtras()[n]
if(r<=0)return!1
const a=t.source,i=`${a.id}>${o}`,l=(B.get(i)??0)-e.currentTick
if(l>0){t.cancel=!0
const o=Math.ceil(l/20)
return e.run(()=>y(a,`That is on cooldown for ${o}s.`)),!0}return B.set(i,e.currentTick+20*r),e.run(()=>a.startItemCooldown(o,20*r)),!1},"combat.itemCooldown"),t.afterEvents.playerLeave.subscribe(e=>{for(const t of B.keys())t.startsWith(`${e.playerId}>`)&&B.delete(t)})
const j=new Map
export function scoreKill(o,n){u(o,"kills",1)
const r=void 0!==n&&function(t,o){if(j.size>500){const t=e.currentTick-2400
for(const[e,o]of j)o<t&&j.delete(e)}const n=`${t}>${o}`,r=j.get(n)
return j.set(n,e.currentTick),void 0!==r&&e.currentTick-r<2400}(o.id,n)
if(r)return g(o,"No reward: you already killed them a moment ago."),b(o,"streak")
const a=u(o,"streak",1)
return a>b(o,"bestStreak")&&f(o,"bestStreak",a),s(o,m().killReward),a>0&&a%5==0&&t.sendMessage(`§8[§c⚔§8] §e${o.name} §7is on a §c${a}§7 kill streak!`),a}export function scoreDeath(e){u(e,"deaths",1),f(e,"streak",0)}export function applyDeathLoss(e){const t=m().deathLossPercent
if(t<=0)return 0
const o=w(c(e)*(t/100))
return o<=0||!d(e,o)?0:o}t.afterEvents.entityDie.subscribe(l("combat.die",e=>{const t=e.deadEntity
if("minecraft:player"!==t.typeId)return
if(I.delete(t.id),P(t))return
const o=e.damageSource.damagingEntity,n="minecraft:player"===o?.typeId&&o.id!==t.id
n&&(scoreKill(o,t.id),function(e,t){const o=pvpExtras().killMoneyStealPercent
if(o<=0)return 0
const n=w(c(e)*(o/100))
n<=0||!d(e,n)||s(t,n,!1)}(t,o),function(e,t){if(!pvpExtras().killXpTransferEnabled)return
const o=e.level
o<=0||(e.resetLevel(),t.addLevels(o))}(t,o)),scoreDeath(t)
const r=applyDeathLoss(t)
r>0&&n&&s(o,r,!1)}))
const $=["night","always","off"],D=["Night only","Always","Off"]
function G(e){const t=$.indexOf(e)
return t<0?0:t}export async function openCombatBasic(e,t){const o=m(),n=await v(e,{title:"Combat Rules",fields:[{key:"killReward",type:"text",label:"Money per kill",value:String(o.killReward)},{key:"deathLossPercent",type:"slider",label:"% balance lost on death",min:0,max:100,value:o.deathLossPercent},{key:"combatTagSeconds",type:"slider",label:"Combat tag length (seconds)",min:5,max:60,value:o.combatTagSeconds},{key:"antiClog",type:"dropdown",label:"Logging out in combat drops items",options:D,value:G(o.antiClog)},{key:"combatTeleportBlock",type:"dropdown",label:"No teleporting while in combat",options:D,value:G(o.combatTeleportBlock)}]})
if(!n)return t()
const r=C(n.killReward)
return!Number.isFinite(r)||r<0?(y(e,"Kill reward must be a number."),openCombatBasic(e,t)):(p("killReward",r),p("deathLossPercent",n.deathLossPercent),p("combatTagSeconds",n.combatTagSeconds),p("antiClog",$[n.antiClog]??"night"),p("combatTeleportBlock",$[n.combatTeleportBlock]??"night"),x(e,"Combat settings saved."),t())}export async function openPvpExtrasAdmin(e,t){const o=pvpExtras(),n=await v(e,{title:"PvP Extras",fields:[{key:"killMoneyStealPercent",type:"slider",label:'% of the victim\'s balance stolen on a PvP kill\n§7Adds to "% balance lost on death" in Combat Rules.',min:0,max:100,value:o.killMoneyStealPercent},{key:"killXpTransferEnabled",type:"toggle",label:"Victim's XP levels move to the killer",value:o.killXpTransferEnabled},{key:"pearlCooldownSeconds",type:"text",label:"Ender pearl cooldown, seconds (0 = off)",value:String(o.pearlCooldownSeconds)},{key:"gappleCooldownSeconds",type:"text",label:"Golden apple cooldown, seconds (0 = off)",value:String(o.gappleCooldownSeconds)},{key:"noGlideInCombat",type:"toggle",label:"No elytra gliding while combat-tagged\n§7Best effort: a small knockback breaks a glide in progress; taking off mid-fight cannot be blocked.",value:o.noGlideInCombat}]})
if(!n)return t()
const r=h(n.pearlCooldownSeconds),a=h(n.gappleCooldownSeconds)
return!Number.isFinite(r)||r<0||!Number.isFinite(a)||a<0?(y(e,"Cooldowns must be numbers."),openPvpExtrasAdmin(e,t)):(setPvpExtra("killMoneyStealPercent",n.killMoneyStealPercent),setPvpExtra("killXpTransferEnabled",!!n.killXpTransferEnabled),setPvpExtra("pearlCooldownSeconds",r),setPvpExtra("gappleCooldownSeconds",a),setPvpExtra("noGlideInCombat",!!n.noGlideInCombat),x(e,"PvP extras saved."),t())}export function openCombatAdmin(e,t){const o=()=>openCombatAdmin(e,t)
return k(e,{title:"Combat",buttons:[{text:"Combat Rules",run:()=>openCombatBasic(e,o)},{text:"PvP Extras",run:()=>openPvpExtrasAdmin(e,o)}],back:t})}export const combatAdminMenu={text:"Combat",icon:"textures/items/iron_sword",open:openCombatAdmin}
