import{system as e,world as t}from"@minecraft/server"
import{warnThrottled as n}from"../core/events.js"
import{posKey as o}from"../core/util.js"
import{addGenDropHandler as r}from"../gens/mine.js"
import{getGenByKey as i}from"../gens/storage.js"
import{DROP_ITEMS_CAP as a,F as c}from"./data.js"
import{levelOf as s}from"./active.js"
import{sgLevels as l}from"./item.js"
import{DEFER as m,dimensionOf as u,onInventoryChange as f,onItemSpawn as p,openZone as d,spawnOurs as h}from"./zones.js"
const _=/chest|barrel|shulker_box|hopper|furnace|smoker|dispenser|dropper|brewing_stand|crafter|lectern|jukebox|campfire|bookshelf|decorated_pot|vault|frame|shelf|flower_pot|beehive|bee_nest|cauldron|composter/,g=new Set("rotten_flesh bone arrow gunpowder string spider_eye ender_pearl blaze_rod ghast_tear slime_ball magma_cream leather beef porkchop chicken mutton rabbit cooked_beef cooked_porkchop cooked_chicken cooked_mutton cooked_rabbit rabbit_hide rabbit_foot feather cod salmon cooked_cod cooked_salmon tropical_fish pufferfish ink_sac glow_ink_sac prismarine_shard prismarine_crystals phantom_membrane shulker_shell carrot potato baked_potato coal glowstone_dust redstone sugar stick glass_bottle breeze_rod wind_charge armadillo_scute seagrass red_mushroom brown_mushroom snowball".split(" ").map(e=>`minecraft:${e}`)),k={"minecraft:iron_golem":new Set(["minecraft:iron_ingot","minecraft:poppy"])},y=new Set("allay fox panda dolphin piglin piglin_brute villager villager_v2 wandering_trader donkey mule llama trader_llama horse camel zombie_horse skeleton_horse chest_minecart hopper_minecart chest_boat armor_stand copper_golem".split(" ").map(e=>`minecraft:${e}`))
export function plainStack(e){try{return e.maxAmount>1&&!e.nameTag&&0===e.getLore().length}catch{return!1}}function b(e,t){return n=>{e>1&&t(n.stack)&&function(e,t){const n=u(e),o=Math.max(1,e.stack.maxAmount)
let r=Math.min(a,t)
for(;r>0;){const t=e.stack.clone()
t.amount=Math.min(o,r),r-=t.amount,h(n,t,e.loc)}}(n,n.stack.amount*(e-1))}}function v(e){const t=e.zone
plainStack(e.stack)&&(e.entity.isValid?(e.entity.remove(),t.given||(t.given=!0,h(u(e),t.silk.clone(),e.loc))):t.given=!0)}export function onBreakAfter(t){const r=t.player
if(!r?.isValid||function(e){try{return"creative"===String(e.getGameMode()).toLowerCase()}catch{return!1}}(r))return
const a=s(r,"fortune"),l=s(r,"silk_touch")
if(!a&&!l)return
const u=t.block,f=u.dimension,p={x:u.x,y:u.y,z:u.z}
if(i(o(f,p)))return
const g=t.brokenBlockPermutation
if(_.test(String(g?.type?.id??"")))return
const k={dimId:f.id,loc:(y=p,{x:y.x+.5,y:y.y+.5,z:y.z+.5}),r:1.5,ticks:3}
var y
if(l){let t
try{t=g.getItemStack(1)}catch{t=void 0}if(!t)return
const o=d({...k,silk:t,given:!1,handle:v})
return void e.runTimeout(()=>{if(!o.given){o.given=!0
try{h(f,t.clone(),k.loc)}catch(e){n("sgenchant.silk",e)}}},3+m+2)}d({...k,handle:b(c.dropMult(a),plainStack)})}export function onDie(e){const t=e.deadEntity
let n,o
try{n={...t.location},o=t.dimension.id}catch{return}if("minecraft:player"===t.typeId)return void d({dimId:o,loc:n,r:4,ticks:10,ignoreThrown:!0,handle:x})
const r=e.damageSource?.damagingEntity
if("minecraft:player"!==r?.typeId||function(e){if(y.has(e.typeId))return!0
try{return(e.getComponent("minecraft:inventory")?.container?.size??0)>0}catch{return!1}}(t))return
const i=s(r,"looting")
if(!i)return
const a=k[t.typeId]
d({dimId:o,loc:n,r:2.5,ticks:5,handle:b(c.dropMult(i),e=>plainStack(e)&&(g.has(e.typeId)||!!a?.has(e.typeId)))})}function x(e){l(e.stack).vanishing&&e.entity.isValid&&e.entity.remove()}export function onRemoveBefore(e){const n=e.removedEntity
if("minecraft:fishing_hook"!==n?.typeId)return
let o,r
try{o={...n.location},r=n.dimension}catch{return}let i=0,a=1/0
for(const e of t.getPlayers({location:o,maxDistance:48})){if(e.dimension.id!==r.id)continue
const t=(e.location.x-o.x)**2+(e.location.y-o.y)**2+(e.location.z-o.z)**2
t>=a||(a=t,i=s(e,"luck_of_the_sea"))}i&&d({dimId:r.id,loc:o,r:3,ticks:6,handle:b(c.dropMult(i),plainStack)})}export function multiplyGenDrops(e,t){const n=c.dropMult(s(e,"fortune"))
if(n<=1)return t
const o=[]
for(const e of t){let t=Math.min(a,e.amount*n)
const r=Math.max(1,e.maxAmount)
for(;t>0;){const n=e.clone()
n.amount=Math.min(r,t),t-=n.amount,o.push(n)}}return o}r(multiplyGenDrops,e=>s(e,"fortune")>0)
let w=!1
export function wireDrops(){if(w)return
w=!0
const e=(e,t)=>o=>{try{t(o)}catch(t){n(e,t)}}
t.afterEvents.entitySpawn.subscribe(e("sgenchant.drops",e=>p(e.entity))),t.afterEvents.playerInventoryItemChange.subscribe(e("sgenchant.thrown",f)),t.afterEvents.playerBreakBlock.subscribe(e("sgenchant.fortune",onBreakAfter)),t.afterEvents.entityDie.subscribe(e("sgenchant.looting",onDie)),t.beforeEvents.entityRemove.subscribe(e("sgenchant.luck",onRemoveBefore))}