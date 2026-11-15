import{EquipmentSlot as e,system as t,world as o}from"@minecraft/server"
import{every as i,safe as n,warnThrottled as a}from"../core/events.js"
import{checkCfg as s,exempt as r,isChecked as c,registerCheck as m}from"./core.js"
import{setExemptHook as l}from"./movement_exempt.js"
import{fallenSoFar as u,forgetMovement as f,IDS as p,noteHurt as d,pruneMovement as g,trackPlayer as b,VANILLA_JUMP as v}from"./movement_track.js"
export{IDS as MOVEMENT_IDS}from"./movement_track.js"
l(r)
let y=!1
const k=Object.entries(p)
function h(e,t,o){if(!c(e))return void f(e.id)
const i={}
let n=!1
for(const[e,t]of k)i[e]=!0===s(t).on,i[e]&&(n=!0)
n?b(e,i,t,o):f(e.id)}let x
function S(){const e=t.currentTick,i=function(){const e=Date.now(),t=void 0===x?50:e-x
return x=e,Math.min(10,Math.max(1,t/50))}()
for(const t of o.getAllPlayers())try{h(t,e,i)}catch(e){a("ac.movement.tick",e)}e%200==0&&g()}m({id:p.fly,name:"Fly / Hover",group:"movement",about:"In the air too long without falling, flying in survival, or standing on air.",defaults:{action:"block",airTicks:30,minDrop:6,survivalFlight:!0,fakeGround:!0},settings:[{key:"airTicks",label:"Air time before judging (ticks, 20 = 1 s)",type:"slider",min:20,max:100,step:5},{key:"minDrop",label:"Must fall at least this far per second (blocks)",type:"slider",min:1,max:15},{key:"survivalFlight",label:"Flag flying in survival",type:"toggle"},{key:"fakeGround",label:"Flag standing on air",type:"toggle"}],init:R}),m({id:p.speed,name:"Speed",group:"movement",about:"Moving faster than sprinting (plus Speed effects) allows, for a while.",defaults:{action:"alert",maxBps:14,sustain:10},settings:[{key:"maxBps",label:"Max speed (blocks per second, before Speed effects)",type:"slider",min:12,max:40},{key:"sustain",label:"Ticks over the limit before a flag",type:"slider",min:4,max:40}],init:R}),m({id:p.highjump,name:"High Jump",group:"movement",about:"Rising higher above the ground than a jump can take you.",defaults:{action:"block",maxJumpPct:130},settings:[{key:"maxJumpPct",label:`Max rise (% of a ${v.toFixed(2)}-block jump)`,type:"slider",min:110,max:400,step:10}],init:R}),m({id:p.step,name:"Step",group:"movement",about:"Stepping up a full block or more without jumping.",defaults:{action:"alert",stepTenths:9},settings:[{key:"stepTenths",label:"Max step-up in one tick (tenths of a block)",type:"slider",min:7,max:30}],init:R}),m({id:p.phase,name:"Phase / NoClip",group:"movement",about:"Walking into or through a solid block. Block sets them back out.",defaults:{action:"block"},settings:[],init:R}),m({id:p.jesus,name:"Jesus (Water Walk)",group:"movement",about:"Walking on top of water or lava with nothing under the feet.",defaults:{action:"alert",ticks:20},settings:[{key:"ticks",label:"Ticks on the surface before a flag (20 = 1 s)",type:"slider",min:10,max:100,step:2}],init:R}),m({id:p.nofall,name:"NoFall",group:"movement",about:"A long fall onto a hard block that did no damage. Block deals it.",defaults:{action:"alert",minFall:12},settings:[{key:"minFall",label:"Only falls of at least (blocks)",type:"slider",min:8,max:40}],init:R})
const w=e=>"minecraft:player"===e?.typeId,_=new Set(["fall","fireTick","fire","lava","magma","drowning","starve","suffocation","magic","wither","freezing","void","temperature","campfire","soulCampfire","stalagmite","selfDestruct","contact"]),j=new Set(["entityExplosion","blockExplosion","projectile","fireworks","maceSmash","sonicBoom","ramAttack","lightning"]),E=new Set(["entityAttack","thorns"])
export function knockbackTicks(e,t){return"magic"===e?/evocation_fang|evoker/.test(t??"")?20:0:_.has(e)?0:j.has(e)?80:E.has(e)&&"minecraft:player"===t?20:40}function I(e){const t=e.hurtEntity
if(!w(t))return
const o=e.damageSource?.cause
d(t.id,"fall"===o)
const i=knockbackTicks(o,function(e){try{return e?.damagingEntity?.typeId}catch{return}}(e.damageSource))
i>0&&r(t,"move",i)}function B(e){const t=e.hurtEntity
w(t)&&"fall"===e.damageSource?.cause&&d(t.id,!0)}function M(e,t,o,i){for(const n of e.getPlayers({location:t,maxDistance:o}))r(n,"move",i)}function T(e){let t
try{t=e.projectile?.typeId}catch{t=void 0}if("minecraft:ender_pearl"===t)return void(w(e.source)&&r(e.source,"move",40))
void 0===t?M(e.dimension,e.location,4,40):/wind_charge/.test(t)&&M(e.dimension,e.location,6,60)
const o=e.getEntityHit?.()?.entity
w(o)&&r(o,"move",40)}function D(e){let t
try{t=e.source?.location}catch{t=void 0}t||(t=e.getImpactedBlocks()[0]?.location),t&&M(e.dimension,t,12,80)}export const BOSS_ROARS=new Map([["tnt:impulso_golem_shadow",4],["tnt:impulso_golem_shadow_soco",3],["tnt:boost_lava",3],["tnt:escudo",2]])
function F(e){const t=e.entity,o=BOSS_ROARS.get(t?.typeId)
void 0!==o&&M(t.dimension,t.location,o+3,60)}function H(e){const t=e.itemStack?.typeId,o=e.source
"minecraft:wind_charge"===t?r(o,"move",40):"minecraft:firework_rocket"===t&&o?.isGliding?r(o,"move",60):"minecraft:fishing_rod"===t&&function(e){const t=e?.dimension
if(t)for(const o of t.getEntities({type:"minecraft:fishing_hook",location:e.location,maxDistance:48}))for(const i of t.getPlayers({location:o.location,maxDistance:2}))i.id!==e.id&&r(i,"move",30)}(o)}function O(e){"minecraft:trident"===e.itemStack?.typeId&&r(e.source,"move",80)}function A(e){"minecraft:chorus_fruit"===e.itemStack?.typeId&&r(e.source,"move",30)}function P(t){const o=t.damagingEntity
if(!w(o)||!0===o.isOnGround)return
const i=o.getComponent("minecraft:equippable")?.getEquipment(e.Mainhand)
"minecraft:mace"===i?.typeId&&u(o)>=1.5&&r(o,"move",60)}function R(){if(y)return
y=!0
const e=o.afterEvents
i(1,"ac.movement",S),e.entityHurt.subscribe(n("ac.movement.hurt",I)),o.beforeEvents.entityHurt?.subscribe(n("ac.movement.hurtBefore",B)),e.projectileHitBlock.subscribe(n("ac.movement.projBlock",T)),e.projectileHitEntity.subscribe(n("ac.movement.projEntity",T)),e.explosion.subscribe(n("ac.movement.explosion",D)),o.beforeEvents.explosion?.subscribe(n("ac.movement.explosionBefore",D)),e.entitySpawn.subscribe(n("ac.movement.spawn.roar",F)),e.itemUse.subscribe(n("ac.movement.itemUse",H)),e.itemReleaseUse.subscribe(n("ac.movement.release",O)),e.itemCompleteUse.subscribe(n("ac.movement.complete",A)),e.entityHitEntity.subscribe(n("ac.movement.hitEntity",P)),e.playerGameModeChange.subscribe(n("ac.movement.gamemode",e=>{r(e.player,"move",100),f(e.player.id)})),e.playerSpawn.subscribe(n("ac.movement.spawn",e=>f(e.player.id))),e.playerLeave.subscribe(n("ac.movement.leave",e=>f(e.playerId)))}