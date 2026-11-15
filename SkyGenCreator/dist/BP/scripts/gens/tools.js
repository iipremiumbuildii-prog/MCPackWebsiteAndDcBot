const e={wooden:1,golden:1,stone:2,copper:2,iron:3,diamond:4,netherite:5},r={2:"stone",3:"iron",4:"diamond"},t=["pickaxe","axe","shovel","hoe"],o=new Map,i=(e,r)=>r.split(" ").forEach(r=>o.set(r,e))
i(2,"iron_ore deepslate_iron_ore iron_block raw_iron_block copper_ore deepslate_copper_ore raw_copper_block lapis_ore deepslate_lapis_ore lapis_block"),i(3,"gold_ore deepslate_gold_ore gold_block raw_gold_block redstone_ore deepslate_redstone_ore lit_redstone_ore lit_deepslate_redstone_ore"),i(3,"diamond_ore deepslate_diamond_ore diamond_block emerald_ore deepslate_emerald_ore emerald_block"),i(4,"obsidian crying_obsidian ancient_debris netherite_block respawn_anchor"),i(4,"bedrock barrier end_portal_frame command_block chain_command_block repeating_command_block structure_block jigsaw"),i(4,"portal end_portal end_gateway water flowing_water lava flowing_lava")
const n=new Set(["conduit","heavy_core","packed_mud","stone_button","piston","sticky_piston"]),a=new Set(["web","vine","deadbush","short_grass","tall_grass","fern","large_fern","seagrass","short_dry_grass","tall_dry_grass"]),s=new Set(["snow","snow_layer"]),d=new Set(["melon_stem","pumpkin_stem","nether_wart","redstone_torch","redstone_wire","redstone_lamp"]),l=new Map,c=(e,r)=>r.split(" ").forEach(r=>l.set(r,{kind:e,tier:1}))
c("axe","trapdoor fence_gate standing_sign standing_banner wall_banner daylight_detector daylight_detector_inverted"),c("axe","chorus_flower cocoa brown_mushroom_block red_mushroom_block creaking_heart loom smithing_table cartography_table fletching_table"),c("pickaxe","ender_chest dropper dispenser observer crafter smoker brewing_stand enchanting_table mob_spawner piston sticky_piston"),c("pickaxe","light_weighted_pressure_plate heavy_weighted_pressure_plate petrified_oak_slab petrified_oak_double_slab crimson_nylium warped_nylium"),c("shears",[...a].join(" "))
const _=["oak","spruce","birch","jungle","acacia","dark_oak","mangrove","cherry","pale_oak","bamboo","crimson","warped","wooden"],p=/_(slab|double_slab|stairs|fence|fence_gate|door|trapdoor|button|pressure_plate|sign|standing_sign|wall_sign|hanging_sign|shelf)$/,k=[{kind:"shears",words:"wool cobweb web leaves"},{kind:"hoe",words:"hay kelp moss wart sculk sponge shroomlight target"},{kind:"axe",words:"log wood stem hyphae planks bamboo pumpkin melon bookshelf chest barrel crafting beehive bee jukebox noteblock"},{kind:"pickaxe",words:"stone cobblestone andesite diorite granite deepslate tuff calcite basalt blackstone netherrack sandstone prismarine purpur quartz brick bricks tiles terracotta concrete ore obsidian dripstone amethyst bone lodestone conduit core magma copper iron gold diamond emerald lapis netherite coal redstone raw smooth polished cobbled pointed debris anvil furnace cauldron hardened coral ice rail shulker"},{kind:"shovel",words:"dirt grass sand gravel clay soul mud snow mycelium podzol powder farmland path"}].map(e=>({kind:e.kind,set:new Set(e.words.split(" "))})),h=[{kind:"pickaxe",tags:["stone","metal","rail","minecraft:is_pickaxe_item_destructible"]},{kind:"axe",tags:["wood","log","pumpkin","minecraft:is_axe_item_destructible"]},{kind:"shovel",tags:["dirt","sand","gravel","grass","snow","minecraft:is_shovel_item_destructible"]},{kind:"hoe",tags:["minecraft:is_hoe_item_destructible"]}],g=[{tier:4,tag:"diamond_pick_diggable"},{tier:3,tag:"iron_pick_diggable"},{tier:2,tag:"stone_pick_diggable"}]
function b(e,r){try{return!!e?.hasTag?.(r)}catch{return!1}}export function toolFor(e,r){const t=String(e??"").replace(/^minecraft:/,"")
if(o.has(t))return{kind:"pickaxe",tier:o.get(t)}
if(d.has(t))return
const i=l.get(t)
if(i)return{...i}
if(t.startsWith("infested_"))return
if(p.test(t)&&_.some(e=>t.startsWith(`${e}_`)))return{kind:"axe",tier:1}
if("packed_mud"===t||t.endsWith("_bricks"))return{kind:"pickaxe",tier:1}
const n=t.split("_")
if(n.includes("powder"))return{kind:"shovel",tier:1}
for(const{kind:e,set:r}of k)if(n.some(e=>r.has(e)))return{kind:e,tier:"pickaxe"===e&&n.includes("copper")?2:1}
for(const{kind:e,tags:t}of h){if(!t.some(e=>b(r,e)))continue
const o="pickaxe"===e?g.find(e=>b(r,e.tag)):void 0
return{kind:e,tier:o?o.tier:1}}}export function toolOf(r){if(!r)return
const o=String(r.typeId??"").replace(/^minecraft:/,"")
if("shears"===o)return{kind:"shears",tier:1}
const i=o.split("_")
let n=t.includes(i[i.length-1])?i[i.length-1]:void 0
if(n??=t.find(e=>b(r,`minecraft:is_${e}`)),!n)return
let a=e[i[0]]
if(void 0===a){const t=Object.keys(e).find(e=>b(r,`minecraft:${e}_tier`))
a=t?e[t]:1}return{kind:n,tier:a}}export function requiredTool(e,r){const t=String(e??"").replace(/^minecraft:/,""),o=toolFor(e,r)
return"pickaxe"===o?.kind?(e=>n.has(e)||/(^|_)(ice|rail)$/.test(e)||e.endsWith("_shulker_box"))(t)?void 0:o:"shears"===o?.kind?a.has(t)||/(^|_)leaves2?$/.test(t)?o:void 0:"shovel"===o?.kind&&s.has(t)?o:void 0}export function canHarvest(e,r){if(!r)return!0
const t=toolOf(e)
return!!t&&t.kind===r.kind&&t.tier>=r.tier}export function toolText(e){if(!e)return"anything"
if("shears"===e.kind)return"shears"
const t=e.tier>1?`${r[e.tier]??"better"} ${e.kind}`:e.kind
return`${/^[aeiou]/.test(t)?"an":"a"} ${t}${e.tier>1?" or better":""}`}