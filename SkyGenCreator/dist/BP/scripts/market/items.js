import{BlockTypes as e,GameMode as t,ItemLockMode as o}from"@minecraft/server"
import{isAdmin as r}from"../core/perm.js"
import{commas as n,prettyId as a}from"../core/util.js"
import{isGenEgg as i}from"../gens/registry.js"
import{PROP as c}from"../sgenchant/item.js"
import{buildItem as s,snapshotItem as l}from"../world/kits.js"
const m=[/shulker_box$/,/bundle$/,/banner$/,/^minecraft:(potion|splash_potion|lingering_potion|tipped_arrow|ominous_bottle|suspicious_stew|goat_horn)$/,/^minecraft:(written_book|writable_book|filled_map|firework_rocket|firework_star|lodestone_compass)$/,/^minecraft:(axolotl_bucket|tropical_fish_bucket|tadpole_bucket|beehive|bee_nest|decorated_pot)$/],d=/(_pickaxe|_axe|_shovel|_hoe|_sword|_spear|_helmet|_chestplate|_leggings|_boots|_horse_armor|^minecraft:(bow|crossbow|trident|shield|shears|fishing_rod|flint_and_steel|elytra|mace|brush|turtle_helmet|wolf_armor|carrot_on_a_stick|warped_fungus_on_a_stick|spyglass))$/,u=/^minecraft:(apple|golden_apple|enchanted_golden_apple|bread|cookie|pumpkin_pie|carrot|golden_carrot|potato|baked_potato|poisonous_potato|beetroot|beetroot_soup|melon_slice|sweet_berries|glow_berries|chorus_fruit|dried_kelp|honey_bottle|mushroom_stew|rabbit_stew|rotten_flesh|spider_eye|tropical_fish|pufferfish|(cooked_)?(beef|porkchop|chicken|mutton|rabbit|cod|salmon))$/
export const CATEGORIES=[{id:"all",name:"Everything"},{id:"blocks",name:"Blocks"},{id:"gear",name:"Tools & Armour"},{id:"food",name:"Food"},{id:"eggs",name:"Gen Eggs"},{id:"other",name:"Other"}]
export function categoryName(e){return CATEGORIES.find(t=>t.id===e)?.name??"Other"}function p(e,t){try{return e.getComponent(t)}catch{return}}export function snap(e){const t=l(e)
t.nameTag||delete t.nameTag
const o=p(e,"minecraft:durability")
o&&o.damage>0&&(t.damage=o.damage)
const r=p(e,"minecraft:dyeable")
return r?.color&&(t.color={red:r.color.red,green:r.color.green,blue:r.color.blue}),t}export function build(e){const t=s(e)
if(t){if(e.damage){const o=p(t,"minecraft:durability")
o&&(o.damage=Math.min(e.damage,o.maxDurability))}if(e.color){const o=p(t,"minecraft:dyeable")
o&&(o.color=e.color)}return t}}export function itemKey(e){const t=[...e.enchants??[]].map(e=>`${e.id}:${e.level}`).sort(),o=e.color?[e.color.red,e.color.green,e.color.blue]:null
return JSON.stringify([e.typeId,e.amount,e.nameTag??"",e.lore??[],t,e.damage??0,o])}export function sameItem(e,t){return!!e&&!!t&&itemKey(e)===itemKey(t)}function f(e){if(m.some(t=>t.test(e.typeId)))return`${a(e.typeId)} carries data the market cannot show or keep (contents, type, pages...), so it cannot be sold or traded here.`
let t
try{t=e.getDynamicPropertyIds()}catch{return"That item cannot be read right now."}return t.some(e=>e!==c)?"That item carries add-on data the market cannot keep.":e.lockMode&&e.lockMode!==o.none?"Locked items cannot be sold or traded.":void 0}export function tradeUnsafeReason(e){return f(e)}export function storeUnsafeReason(e){const t=f(e)
if(t)return t
const o=snap(e)
if("minecraft:enchanted_book"===e.typeId&&!o.enchants.length)return"The enchantments on that book cannot be read, so it cannot be listed."
let r
try{r=build(o)}catch{r=void 0}return r&&sameItem(snap(r),o)?void 0:"That item would not survive being stored exactly as it is (enchantments above the normal maximum, or durability), so it cannot be listed."}export function creativeBlocked(e){try{return e.getGameMode()===t.Creative&&!r(e)}catch{return!1}}export function categoryOf(t){if(i(t))return"eggs"
const o=t.typeId
if(d.test(o)||p(t,"minecraft:durability"))return"gear"
if(u.test(o)||p(t,"minecraft:food"))return"food"
try{if(e.get(o))return"blocks"}catch{}return"other"}const _=["","I","II","III","IV","V","VI","VII","VIII","IX","X"]
export function itemName(e){return e.nameTag?`${e.nameTag}§r`:a(e.typeId)}export function itemLabel(e){return`${n(e.amount)}x ${itemName(e)}`}export function enchantText(e){return(e.enchants??[]).map(e=>`${a(e.id)} ${_[e.level]??e.level}`).join(", ")}export function loreText(e){return(e.lore??[]).filter(e=>!/^§8[#+]/.test(e)).slice(0,4)}export function detailLines(e){const t=[`§f${itemLabel(e)}`],o=enchantText(e)
o&&t.push(`§7Enchantments: §d${o}`),e.damage&&t.push(`§7Durability: §cused (${n(e.damage)} damage)`)
for(const o of loreText(e))t.push(`§8| §r${o}`)
return t}export function plain(e){return String(e??"").replace(/§./g,"")}export function inventoryOf(e){try{return e.getComponent("minecraft:inventory")?.container}catch{return}}