import{isBossGateType as e}from"../bosses/gate_ids.js"
const t=/slab|stairs|carpet|snow_layer|^minecraft:snow$|trapdoor|door|fence|wall|pane|bars|bed$|chest|cake|candle|repeater|comparator|pressure_plate|rail|daylight|campfire|lectern|stonecutter|sculk_sensor|sculk_shrieker|sculk_vein|end_portal|portal|enchanting_table|hopper|cauldron|composter|anvil|grindstone|bell|scaffolding|conduit|lantern|chain|brewing_stand|flower_pot|skull|head|sea_pickle|turtle_egg|frog|amethyst_cluster|_bud$|dripstone|azalea|dripleaf|cactus|sign|banner|ladder|vine|button|lever|torch|rod|dirt_path|grass_path|farmland|soul_sand|mud$|honey_block|decorated_pot|heavy_core|web|powder_snow|bush|sapling|flower|tulip|grass$|fern|kelp|seagrass|coral|mushroom$|fungus|roots|sprouts|pickle|lichen|moss_carpet|hanging_moss|petals|leaf_litter|wildflowers|piston|moving_block|bamboo$|sugar_cane|crop|wheat|carrots|potatoes|beetroot|stem|cocoa|nether_wart|sweet_berry|pitcher|torchflower|spore_blossom|hanging_roots|tripwire|string|redstone_wire|frame|structure_void|light_block|barrier_air|bubble_column|fire|water|lava|shelf|copper_golem|lily_pad|cobweb|resin_clump|creaking/,o=/^minecraft:(?:flowing_)?water$/,r=/^minecraft:(?:flowing_)?lava$/,n=[[/water$|bubble_column|kelp|seagrass/,"water"],[/lava$/,"lava"],[/web/,"web"],[/powder_snow/,"powder"],[/scaffolding/,"scaffold"],[/honey_block/,"honey"],[/slime/,"slime"],[/bed$/,"bed"],[/hay_block/,"hay"],[/sweet_berry_bush/,"berry"],[/ladder|vine|cave_vines|weeping|twisting/,"climb"],[/ice$/,"ice"],[/soul_sand|soul_soil/,"soul"],[/piston|moving_block/,"piston"]]
export const VERTICAL_REASONS=["water","lava","web","powder","scaffold","honey","slime","bed","berry","climb","piston"]
export const SOFT_LANDING=["water","lava","web","powder","scaffold","honey","slime","bed","hay","berry","climb"]
export const FAST_GROUND=["ice","soul","piston","slime"]
const s=.4
export function cellAt(e,t,o,r){try{return e.getBlock({x:Math.floor(t),y:Math.floor(o),z:Math.floor(r)})}catch{return}}export function tagOf(e){if(e&&"minecraft:air"!==e)for(const[t,o]of n)if(t.test(e))return o}export function isLiquidId(e){return o.test(e??"")||r.test(e??"")}const i=/^sg:genblock_/
export function isSolidCell(e){return!(!e||e.isAir||e.isLiquid)&&!0===e.isSolid&&(i.test(e.typeId)||!t.test(e.typeId))}function a(e){const t=[...new Set([Math.floor(e.x-s),Math.floor(e.x+s)])],o=[...new Set([Math.floor(e.z-s),Math.floor(e.z+s)])],r=[]
for(const e of t)for(const t of o)r.push([e,t])
return r}export function envAround(e,t){const o=new Set,r=Math.floor(t.y-1),n=Math.floor(t.y+1.8)
for(const[s,i]of a(t))for(let t=r;t<=n;t++){const r=tagOf(cellAt(e,s,t,i)?.typeId)
r&&o.add(r)}return o}export function hasAny(e,t){for(const o of t)if(e.has(o))return!0
return!1}export function groundTags(e,t){const o=new Set,r=e.dimension
for(const[e,n]of a(t))for(const s of[.01,.6]){const i=tagOf(cellAt(r,e,t.y-s,n)?.typeId)
i&&o.add(i)}return o}export function underFeetTags(e,t){const o=new Set
for(const r of[.01,.6]){const n=cellAt(e,t.x,t.y-r,t.z),s=tagOf(n?.typeId)
if(s&&o.add(s),n&&!n.isAir)break}return o}export function supported(e,t){for(const[o,r]of a(t))for(const n of[.05,.6]){const s=cellAt(e,o,t.y-n,r)
if(void 0===s)return!0
if(!s.isAir&&!s.isLiquid)return!0}return!1}export function onLiquidSurface(e,t){const o=cellAt(e,t.x,t.y-.1,t.z)
if(!o||!isLiquidId(o.typeId))return!1
const r=cellAt(e,t.x,t.y+.3,t.z)
return!!r&&r.isAir}export function inLava(e,t){for(const o of[.1,.9]){const n=cellAt(e,t.x,t.y+o,t.z)
if(n&&r.test(n.typeId))return!0}return!1}const c=/boat|minecart|shulker|horse|donkey|mule|camel|llama|strider|pig/,l={top:5.6,half:3},f={top:4.2,half:2.1},u={top:2.5,half:2.1}
function p(t){return e(t)?l:"minecraft:happy_ghast"===t?f:c.test(t??"")?u:void 0}export function entityUnder(e,t){try{const o={x:t.x,y:t.y-3,z:t.z}
for(const r of e.dimension.getEntities({location:o,maxDistance:7})){if(r.id===e.id)continue
const o=p(r.typeId)
if(!o)continue
const n=r.location,s=t.y-n.y
if(!(s<-.1||s>o.top)&&Math.abs(n.x-t.x)<=o.half+.4&&Math.abs(n.z-t.z)<=o.half+.4)return!0}}catch{return!0}return!1}export function moveEffects(e){const t={speed:-1,jump:-1,levitation:-1,slowFalling:-1,resistance:-1}
let o=[]
try{o=e.getEffects()}catch{return t}for(const e of o){const o=String(e?.typeId??"").replace(/^minecraft:/,""),r=Number(e?.amplifier)||0
"speed"===o?t.speed=r:"jump_boost"===o?t.jump=r:"levitation"===o?t.levitation=r:"slow_falling"===o?t.slowFalling=r:"resistance"===o&&(t.resistance=r)}return t}export function isRiding(e){try{return!!e.getComponent("minecraft:riding")}catch{return!1}}export function shortId(e){return String(e??"?").replace(/^minecraft:/,"")}