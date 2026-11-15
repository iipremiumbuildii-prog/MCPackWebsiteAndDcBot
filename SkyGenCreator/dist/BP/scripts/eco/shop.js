import{EnchantmentTypes as e,ItemStack as n}from"@minecraft/server"
import{Store as t}from"../core/db.js"
import{command as i}from"../core/cmd.js"
import{affordCount as o,fmtMoney as r,getMoney as a,MAX_MONEY as c,takeMoney as m}from"../core/money.js"
import{err as s,flow as f,menu as u,modal as p,ok as d}from"../core/ui.js"
import{settings as h,setSetting as l}from"../core/settings.js"
import{commas as g,prettyId as x,roundMoney as y}from"../core/util.js"
import{makeGenEgg as b}from"../gens/registry.js"
import{openGenShop as k}from"./genshop.js"
import{openBlockShop as _}from"./shop_blocks.js"
const $=[["wooden",40],["stone",120],["golden",800],["iron",1200],["diamond",9e3],["netherite",12e4]],v=new Set(["shovel","hoe"])
function w(e,n=[]){const t=[]
for(const n of e)for(const[e,i]of $)t.push({item:`minecraft:${e}_${n}`,amount:1,price:v.has(n)?i/2:i})
return[...t,...n]}const S=(e,n)=>({id:`minecraft:${e}`,level:n}),I=[{item:"minecraft:iron_pickaxe",amount:1,price:6e3,enchants:[S("efficiency",2),S("unbreaking",2)]},{item:"minecraft:diamond_pickaxe",amount:1,price:3e4,enchants:[S("efficiency",3),S("unbreaking",2)]},{item:"minecraft:diamond_pickaxe",amount:1,price:12e4,enchants:[S("efficiency",5),S("unbreaking",3)]},{item:"minecraft:diamond_pickaxe",amount:1,price:4e5,enchants:[S("efficiency",5),S("unbreaking",3),S("fortune",3)]},{item:"minecraft:netherite_pickaxe",amount:1,price:9e5,enchants:[S("efficiency",5),S("unbreaking",3),S("mending",1)]},{item:"minecraft:diamond_axe",amount:1,price:9e4,enchants:[S("efficiency",5),S("unbreaking",3)]},{item:"minecraft:diamond_shovel",amount:1,price:6e4,enchants:[S("efficiency",5),S("unbreaking",3)]},{item:"minecraft:diamond_hoe",amount:1,price:6e4,enchants:[S("efficiency",5),S("unbreaking",3)]},{item:"minecraft:diamond_sword",amount:1,price:12e4,enchants:[S("sharpness",5),S("unbreaking",3)]}],T=["","I","II","III","IV","V","VI","VII","VIII","IX","X"],M={efficiency:"Eff",unbreaking:"Unb",sharpness:"Sharp",fortune:"Fortune",silk_touch:"Silk",looting:"Loot",fire_aspect:"Fire"}
export function enchantText(e,n=!1){return(e?.enchants??[]).map(e=>{const t=String(e.id).replace(/^minecraft:/,""),i=n&&M[t]||x(t)
return"mending"===t?i:`${i} ${T[e.level]??e.level}`}).join(n?" · ":", ")}export const DEFAULT_SHOP={categories:[{id:"blocks",name:"Blocks",icon:"textures/blocks/dirt",entries:[{item:"minecraft:dirt",amount:64,price:30},{item:"minecraft:sand",amount:64,price:40},{item:"minecraft:oak_planks",amount:64,price:60},{item:"minecraft:glass",amount:64,price:120},{item:"minecraft:scaffolding",amount:64,price:80}]},{id:"tools",name:"Tools",icon:"textures/items/diamond_pickaxe",entries:w(["pickaxe","axe","shovel","hoe"],[{item:"minecraft:shears",amount:1,price:300},{item:"minecraft:fishing_rod",amount:1,price:500}])},{id:"weapons",name:"Weapons",icon:"textures/items/diamond_sword",entries:w(["sword"],[{item:"minecraft:bow",amount:1,price:1500},{item:"minecraft:arrow",amount:64,price:640}])},{id:"enchanted",name:"Enchanted Tools",icon:"textures/items/book_enchanted",entries:I},{id:"enchanting",name:"Enchanting",icon:"textures/blocks/enchanting_table_top",entries:[{item:"minecraft:enchanting_table",amount:1,price:2500},{item:"minecraft:bookshelf",amount:15,price:1500},{item:"minecraft:anvil",amount:1,price:1500},{item:"minecraft:grindstone",amount:1,price:500},{item:"minecraft:lapis_lazuli",amount:64,price:500},{item:"minecraft:experience_bottle",amount:16,price:1e3},{item:"minecraft:book",amount:16,price:160}]},{id:"food",name:"Food",icon:"textures/items/apple_golden",entries:[{item:"minecraft:bread",amount:16,price:40},{item:"minecraft:cooked_beef",amount:16,price:80},{item:"minecraft:cake",amount:1,price:300},{item:"minecraft:golden_apple",amount:4,price:5e3}]},{id:"armour",name:"Armour",icon:"textures/items/iron_chestplate",entries:[{item:"minecraft:iron_helmet",amount:1,price:3e3},{item:"minecraft:iron_chestplate",amount:1,price:6e3},{item:"minecraft:iron_leggings",amount:1,price:5e3},{item:"minecraft:iron_boots",amount:1,price:2500},{item:"minecraft:diamond_chestplate",amount:1,price:4e4}]}]}
const B=new t("eco_shop",()=>JSON.parse(JSON.stringify(DEFAULT_SHOP)))
export function categories(){return B.data.categories}export function saveCategories(e){B.data.categories=e,B.save()}const j=[["minecraft:iron_pickaxe",1,2e3],["minecraft:iron_axe",1,2e3],["minecraft:diamond_pickaxe",1,15e3],["minecraft:fishing_rod",1,500],["minecraft:shears",1,300]]
export function migrateShopV2(){if(!0===h().shopV2Migrated)return 0
const e=categories(),n=JSON.parse(JSON.stringify(DEFAULT_SHOP.categories))
let t=0
const i=e.find(e=>"tools"===e.id)
i&&i.entries.length===j.length&&i.entries.every((e,n)=>e.item===j[n][0]&&e.amount===j[n][1]&&e.price===j[n][2]&&!e.enchants?.length)&&(i.entries=n.find(e=>"tools"===e.id).entries,t++)
for(const i of n)e.some(e=>e.id===i.id)||(e.push(i),t++)
return t&&saveCategories(e),l("shopV2Migrated",!0),t}function F(e){return e.name??x(e.item)}export function entryButtonText(e){return`${F(e)}${e.enchants?.length?` §d✦ ${enchantText(e,!0)}`:""}\n§a${r(e.price)}§r §7x${e.amount}`}function E(t){const i=new n(t.item,1)
if(t.name&&(i.nameTag=t.name),t.lore?.length&&i.setLore(t.lore),t.enchants?.length){const n=i.getComponent("minecraft:enchantable")
for(const i of t.enchants){const t=e.get(i.id)
if(n&&t)try{n.addEnchantment({type:t,level:i.level})}catch{}}}return i}export function giveStack(e,n,t){const i=e.getComponent("minecraft:inventory")?.container
if(!i)return
const o=Math.max(1,n.maxAmount)
let r=t
for(;r>0;){const t=Math.min(o,r),a=n.clone()
a.amount=t
const c=i.addItem(a)
c&&e.dimension.spawnItem(c,e.location),r-=t}}function N(e){const n=e.entries.length
return`${n} item${1===n?"":"s"}`}const O=new Map
export function openShop(e,n){const t=categories(),i=t.find(n=>n.id===O.get(e.id))
return u(e,{title:"Shop",body:`§7Balance §a${r(a(e))}\n§7Tap a section to browse.`,buttons:[{text:"§l§6Gen Shop§r\n§8every gen, by rarity",icon:"textures/items/egg",run:()=>k(e,()=>openShop(e,n))},{text:"§lAll Blocks§r\n§8search any block",icon:"textures/blocks/cobblestone",run:()=>_(e,()=>openShop(e,n))},...t.map(t=>({text:`${t.name}\n§8${N(t)}`,icon:t.icon,run:()=>V(e,t,n)})),i&&{text:`§7Back to §f${i.name}`,run:()=>V(e,i,n)}],back:n})}function V(e,n,t){if(!n.entries.length)return s(e,"This category is empty.")
O.set(e.id,n.id)
const i=()=>V(e,n,t)
return u(e,{title:n.name,body:`§7Balance §a${r(a(e))}`,buttons:n.entries.map(n=>({text:entryButtonText(n),run:()=>function(e,n,t){const i=a(e),c=o(i,n.price),m=n.price-i,s=n.enchants?.length?`§dEnchanted: ${enchantText(n)}\n`:C.test(n.item??"")?"§7Not enchanted\n":""
return u(e,{title:F(n),body:s+`§7Price §a${r(n.price)}§7 per §f${n.amount}x\n§7Balance §a${r(i)}\n`+(c>0?`§7You can afford §f${g(c)}`:`§cYou need ${r(m)} more.`),buttons:[c>0&&{text:"Buy...",run:()=>L(e,n,c,t)}],back:t})}(e,n,i)})),back:t})}const A=36,C=/(_pickaxe|_axe|_shovel|_hoe|_sword|^minecraft:bow|^minecraft:crossbow|^minecraft:shears|^minecraft:fishing_rod|^minecraft:trident)$/
async function L(e,n,t,i){t=Math.min(t,n.genTypeId?t:function(e){let n=64
try{n=Math.max(1,E(e).maxAmount)}catch{}return Math.max(1,Math.floor(A*n/Math.max(1,e.amount)))}(n))
const o=await p(e,{title:`Buy ${F(n)}`,fields:[{key:"qty",type:"slider",label:1===n.amount?"How many":`Bundles of ${n.amount}`,min:1,max:Math.max(1,t),step:1,value:1}]})
if(!o)return i?.()
const f=Math.max(1,Math.min(Math.floor(Number(o.qty)||1),t)),u=y(f*n.price)
if(!Number.isFinite(u)||u<=0||u>c)return s(e,"That quantity is out of range."),i?.()
let h
try{h=n.genTypeId?b(n.genTypeId,1):E(n)}catch(t){return console.warn(`[SkyGen] shop entry "${n.item??n.genTypeId}" cannot be made: ${t}`),s(e,`${F(n)} is not available any more - tell an admin. You were not charged.`),i?.()}return e.getComponent("minecraft:inventory")?.container?m(e,u)?(giveStack(e,h,f*n.amount),d(e,`Bought ${g(f*n.amount)}x ${F(n)} for ${r(u)}.`),i?.()):(s(e,`You can no longer afford that - you need ${r(u-a(e))} more.`),i?.()):(s(e,"No inventory found - you were not charged."),i?.())}i({name:"shop",description:"Open the SkyGen shop"},e=>f(e.player,e=>openShop(e)))
export{L as buyFlowForTest}
