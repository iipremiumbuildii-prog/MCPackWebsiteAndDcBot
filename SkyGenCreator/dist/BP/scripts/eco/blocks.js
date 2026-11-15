import{BlockTypes as e,ItemStack as t,ItemTypes as r}from"@minecraft/server"
import{Store as n}from"../core/db.js"
import{settings as c}from"../core/settings.js"
import{prettyId as i,roundMoney as a}from"../core/util.js"
import{getGenTypes as o}from"../gens/registry.js"
import{GEN_BLOCKS as s}from"../gens/genblocks.js"
export const HARD_BLACKLIST=["minecraft:bedrock","minecraft:barrier","minecraft:command_block","minecraft:chain_command_block","minecraft:repeating_command_block","minecraft:structure_block","minecraft:structure_void","minecraft:jigsaw","minecraft:light_block","minecraft:allow","minecraft:deny","minecraft:border_block","minecraft:mob_spawner","minecraft:spawner","minecraft:trial_spawner","minecraft:vault","minecraft:end_portal","minecraft:end_portal_frame","minecraft:end_gateway","minecraft:portal","minecraft:nether_portal","minecraft:reinforced_deepslate","minecraft:budding_amethyst","minecraft:dragon_egg","minecraft:moving_block","minecraft:movingblock","minecraft:invisible_bedrock","minecraft:unknown","minecraft:info_update","minecraft:info_update2","minecraft:reserved6","minecraft:air","minecraft:fire","minecraft:soul_fire","minecraft:water","minecraft:flowing_water","minecraft:lava","minecraft:flowing_lava","minecraft:camera","minecraft:client_request_placeholder_block","minecraft:farmland","minecraft:grass_path","minecraft:petrified_oak_slab","minecraft:petrified_oak_double_slab","minecraft:frosted_ice","minecraft:infested_stone","minecraft:infested_cobblestone","minecraft:infested_stone_bricks","minecraft:infested_mossy_stone_bricks","minecraft:infested_cracked_stone_bricks","minecraft:infested_chiseled_stone_bricks"]
const l=[/^minecraft:.*chemistry/,/^minecraft:element_/,/^minecraft:compound_creator/,/^minecraft:lab_table/,/^minecraft:material_reducer/,/^minecraft:underwater_tnt/,/_portal$/,/^minecraft:.*command_block$/],m=new n("eco_blocks",()=>({blacklist:[...HARD_BLACKLIST],prices:{}}))
function f(){const e=m.data
return Array.isArray(e.blacklist)||(e.blacklist=[...HARD_BLACKLIST]),e.prices&&"object"==typeof e.prices||(e.prices={}),e}export function blacklist(){return f().blacklist}export function isBlacklisted(e){return!!HARD_BLACKLIST.includes(e)||!!l.some(t=>t.test(e))||f().blacklist.includes(e)}export function addToBlacklist(e){const t=f().blacklist
return!t.includes(e)&&(t.push(e),m.save(),!0)}export function removeFromBlacklist(e){if(HARD_BLACKLIST.includes(e))return!1
const t=f().blacklist,r=t.indexOf(e)
return!(r<0||(t.splice(r,1),m.save(),0))}export function genBlockIds(){const e=new Set(Object.values(s)),t=!1!==c().sellOnlyGenItems
for(const r of o())t&&!0===r.buildable||(r.block&&e.add(r.block),r.product&&e.add(r.product))
return e}export const DEFAULT_BLOCK_PRICES={"minecraft:enchanting_table":2500,"minecraft:anvil":1500,"minecraft:chipped_anvil":1e3,"minecraft:damaged_anvil":500,"minecraft:grindstone":500,"minecraft:bookshelf":100,"minecraft:smithing_table":500,"minecraft:ender_chest":1e4,"minecraft:beacon":25e4,"minecraft:conduit":5e4,"minecraft:respawn_anchor":2e4}
export function blockPrice(e){const t=f().prices[e]
if("number"==typeof t&&a(t)>0)return a(t)
if(DEFAULT_BLOCK_PRICES[e]>0)return DEFAULT_BLOCK_PRICES[e]
const r=a(c().blockDefaultPrice)
return r>0?r:10}export function setBlockPrice(e,t){a(t)>0?f().prices[e]=a(t):delete f().prices[e],m.save()}export function priceOverrides(){return Object.entries(f().prices).map(([e,t])=>({id:e,price:t}))}export function hasItemForm(e){if(!r.get(e))return!1
try{return new t(e,1),!0}catch{return!1}}let d
export function buyableBlocks(){if(d)return d
const t=genBlockIds()
return d=e.getAll().map(e=>e.id).filter(e=>!isBlacklisted(e)&&!t.has(e)&&hasItemForm(e)).map(e=>({id:e,name:i(e)})).sort((e,t)=>e.name.localeCompare(t.name)),d}export function invalidateBlockCache(){d=void 0}export function canBuyBlock(e){return!isBlacklisted(e)&&!genBlockIds().has(e)&&hasItemForm(e)}export function searchBlocks(e,t=30,r=void 0){const n=String(e??"").trim().toLowerCase()
if(!n)return[]
const c=[],i=[],a=[]
for(const e of r??buyableBlocks()){const r=e.id.replace("minecraft:",""),o=e.name.toLowerCase()
if(r===n||e.id===n?c.push(e):o.startsWith(n)||r.startsWith(n)?i.push(e):(o.includes(n)||r.includes(n))&&a.push(e),c.length+i.length+a.length>=4*t)break}return[...c,...i,...a].slice(0,t)}export const BROWSE_LISTS=[{id:"planks",name:"Planks",icon:"textures/blocks/planks_oak",match:e=>/_planks$/.test(e)},{id:"logs",name:"Logs & Wood",icon:"textures/blocks/log_oak",match:e=>/(_log|_wood|_stem|_hyphae)$/.test(e)},{id:"stone",name:"Stone & Bricks",icon:"textures/blocks/stonebrick",match:e=>/(stone|brick|deepslate|granite|diorite|andesite|tuff|calcite|basalt)/.test(e)&&!/_stairs$|_slab$|_wall$/.test(e)},{id:"glass",name:"Glass",icon:"textures/blocks/glass",match:e=>/glass/.test(e)},{id:"wool",name:"Wool & Concrete",icon:"textures/blocks/wool_colored_white",match:e=>/(wool$|concrete$|concrete_powder$|carpet$)/.test(e)},{id:"terracotta",name:"Terracotta",icon:"textures/blocks/hardened_clay",match:e=>/(terracotta|glazed)/.test(e)},{id:"plants",name:"Leaves & Plants",icon:"textures/blocks/leaves_oak",match:e=>/(leaves|sapling|flower|moss|fern|grass|vine|bush|roots)/.test(e)},{id:"light",name:"Lighting",icon:"textures/blocks/glowstone",limit:60,match:e=>/(lamp|lantern|torch|glowstone|shroomlight|candle|froglight|sea_lantern|campfire|end_rod|copper_bulb|lit_pumpkin|beacon|conduit|glow_lichen|sea_pickle)/.test(e)&&!/candle_cake/.test(e)}]
export function browseList(e,t){const r=BROWSE_LISTS.find(t=>t.id===e)
return r?(t??=r.limit??30,buyableBlocks().filter(e=>r.match(e.id)).slice(0,t)):[]}