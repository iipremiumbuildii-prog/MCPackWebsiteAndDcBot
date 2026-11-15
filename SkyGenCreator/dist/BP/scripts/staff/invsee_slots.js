import{EquipmentSlot as e,ItemLockMode as t,ItemStack as n}from"@minecraft/server"
import{warnThrottled as o}from"../core/events.js"
import{LOCK_ITEM as r}from"../echest/ids.js"
import{spawnKeptItem as i}from"../world/vanish_items.js"
import{isInvseeItem as a,MARK as c,UI_ITEMS as s}from"./invsee_ids.js"
import{clean as m,markOf as u}from"./invsee_marks.js"
export const VIEW_SIZE=27
const p=e=>({kind:"inv",index:e}),l=e=>({kind:"ender",index:e}),d=(e,t,n)=>Array.from({length:t-e},(t,o)=>n(e+o)),f=[{kind:"equip",slot:e.Head,label:s.helmet,where:"Helmet slot",fit:"head",what:"a helmet or head"},{kind:"equip",slot:e.Chest,label:s.chestplate,where:"Chestplate slot",fit:"chest",what:"a chestplate or elytra"},{kind:"equip",slot:e.Legs,label:s.leggings,where:"Leggings slot",fit:"legs",what:"leggings"},{kind:"equip",slot:e.Feet,label:s.boots,where:"Boots slot",fit:"feet",what:"boots"},{kind:"equip",slot:e.Offhand,label:s.offhand,where:"Offhand"}]
export const FILLER=Object.freeze({kind:"filler"})
const h={kind:"info"},g=(e,t,n)=>({kind:"button",item:e,action:t,to:n}),v=g(s.close,"close"),y=g(s.ender,"page","ender1"),k=g(s.inventory,"page","inv1"),x=e=>d(0,e,()=>FILLER)
export const PAGES=Object.freeze({inv1:[...d(0,18,p),...f,h,g(s.next,"page","inv2"),y,v],inv2:[...d(18,36,p),...f,h,g(s.prev,"page","inv1"),y,v],ender1:[...d(0,18,l),h,...x(5),g(s.next,"page","ender2"),k,v],ender2:[...d(18,27,l),...x(9),h,...x(5),g(s.prev,"page","ender1"),k,v]})
export const PAGE_INFO=Object.freeze({inv1:{title:"inventory",n:"1/2",shows:"hotbar (top row) + row 1"},inv2:{title:"inventory",n:"2/2",shows:"inventory rows 2 and 3"},ender1:{title:"ender chest",n:"1/2",shows:"ender chest slots 1-18"},ender2:{title:"ender chest",n:"2/2",shows:"ender chest slots 19-27"}})
export const isMapped=e=>"inv"===e.kind||"ender"===e.kind||"equip"===e.kind
export const isLock=e=>e?.typeId===r
export function slotName(e){return"inv"===e.kind?e.index<9?`Hotbar ${e.index+1}`:`Inventory slot ${e.index+1}`:"ender"===e.kind?`Ender chest slot ${e.index+1}`:e.where}function w(e,o,r,i){const a=new n(e,1)
return a.nameTag=o,r&&a.setLore(r),i&&(a.lockMode=t.slot),a}const b={[s.prev]:"§r§e< Previous page",[s.next]:"§r§eNext page >",[s.ender]:"§r§dEnder chest",[s.inventory]:"§r§aBack to the inventory",[s.close]:"§r§cClose"}
export function controlId(e){return"button"===e.kind?e.item:"info"===e.kind?s.info:s.filler}export function controlStack(e,t,n){if("button"===e.kind)return w(e.item,b[e.item],["§7Click to use."],!1)
if("info"!==e.kind)return w(s.filler,"§r§8-",void 0,!0)
const o=PAGE_INFO[n],r=[`§7Page ${o.n}: ${o.shows}`,"§7Take and put items like in a chest.","§7Changes reach the player at once."]
return"inventory"===o.title&&r.push("§7Bottom row: helmet, chestplate,","§7leggings, boots, offhand."),w(s.info,`§r§f${t}'s ${o.title}`,r,!0)}export function labelStack(e){return w(e.label,`§r§7${e.where} §8(empty)`,[e.what?`§7Put ${e.what} here.`:"§7Put an item here."],!1)}export function lockedStack(){return w(s.locked,"§r§cLocked ender chest slot",["§7Not bought yet - read-only."],!0)}export function enderOf(e){try{const t=e.getComponent("minecraft:ender_inventory")?.container
return!1===t?.isValid?void 0:t}catch{return}}function C(e,t){return"inv"===t.kind?e.getComponent("minecraft:inventory")?.container:enderOf(e)}export function readReal(e,t){return"equip"===t.kind?e.getComponent("minecraft:equippable")?.getEquipment(t.slot):C(e,t)?.getItem(t.index)}export function writeReal(e,t,n){const r=n?.clone()
try{if("equip"===t.kind)return!0===e.getComponent("minecraft:equippable")?.setEquipment(t.slot,r)
const n=C(e,t)
return!!n&&(n.setItem(t.index,r),!0)}catch(e){return o("invsee.write",e),!1}}const I=e=>{try{return e()}catch{return"?"}}
function $(e){return JSON.stringify([e.typeId,e.nameTag??"",I(()=>e.getLore()),I(()=>e.lockMode),I(()=>e.keepOnDeath),I(()=>(e.getComponent("minecraft:enchantable")?.getEnchantments()??[]).map(e=>`${e.type.id}${e.level}`).sort()),I(()=>e.getComponent("minecraft:durability")?.damage??0),I(()=>e.getDynamicPropertyIds().filter(e=>e!==c).sort().map(t=>[t,e.getDynamicProperty(t)])),I(()=>e.getComponent("minecraft:potion")?.potionEffectType?.id??""),I(()=>{const t=e.getComponent("minecraft:dyeable")?.color
return t?[t.red,t.green,t.blue]:""}),I(()=>function(e){const t=e.getComponent("minecraft:inventory")?.container
if(!t)return""
const n=[]
for(let e=0;e<t.size;e++){const o=t.getItem(e)
o&&n.push(`${e}:${o.typeId}x${o.amount}:${o.nameTag??""}`)}return n.join(",")}(e)),I(()=>{const t=e.getComponent("minecraft:book")
return t?[t.pageCount,t.author??"",t.isSigned,t.contents.join("\x01")]:""}),I(()=>[e.getCanPlaceOn(),e.getCanDestroy()])])}const _=new WeakMap
export function agreed(e){if(!e)return
const t=e.clone()
return _.set(t,null),t}function E(e){if(!_.has(e))return $(e)
let t=_.get(e)
return null===t&&_.set(e,t=$(e)),t}export function sameKind(e,t){if(!e||!t||e.typeId!==t.typeId)return!1
try{if(e.maxAmount>1&&t.maxAmount>1)return e.isStackableWith(t)}catch{}return E(e)===E(t)}export function sameStack(e,t){return e&&t?e.amount===t.amount&&sameKind(e,t):!e&&!t}export const withAmount=(e,t)=>{const n=e.clone()
return n.amount=t,n}
export function delta(e,t){if(e&&t&&sameKind(e,t)){const n=t.amount-e.amount
return n<0?{taken:withAmount(e,-n),same:!0}:n>0?{put:withAmount(t,n),same:!0}:{same:!0}}return{taken:e?.clone(),put:t?.clone(),same:!1}}const q={"tnt:cabesa_end":"head","tnt:peito_end":"chest","tnt:calsa_end":"legs","tnt:botas_end":"feet"},A={head:e=>/_(helmet|helm)$/.test(e)||/^minecraft:(carved_pumpkin|[a-z_]+_(head|skull))$/.test(e),chest:e=>/_chestplate$/.test(e)||"minecraft:elytra"===e,legs:e=>/_leggings$/.test(e),feet:e=>/_boots$/.test(e)}
export function fitError(e,t){return t?isLock(t)?"An ender chest lock item cannot be put anywhere.":"equip"===e.kind&&e.fit?t.amount>1?`One item at a time in the ${e.where.toLowerCase()}.`:(q[t.typeId]?q[t.typeId]===e.fit:A[e.fit](t.typeId))?"":`Only ${e.what} fits the ${e.where.toLowerCase()}.`:"":""}export function dropAt(e,t,n){try{i(e,n,t)}catch(e){o("invsee.drop",e)}}export function giveTo(e,t){let n=t
try{const o=e.getComponent("minecraft:inventory")?.container
o&&(n=o.addItem(t.clone()))}catch(e){o("invsee.give",e)}n&&dropAt(e.dimension,e.location,n)}export function reclaim(e,t,n,r=t.amount){const i=e=>!!e&&(void 0!==n?u(e)===n:sameKind(e,t))
try{const t=e.getComponent("minecraft:cursor_inventory"),n=t?.item
if(i(n)){const o=Math.min(n.amount,r)
t.clear(),r-=o,n.amount>o&&giveTo(e,m(withAmount(n,n.amount-o)))}}catch(e){o("invsee.reclaim",e)}const a=e.getComponent("minecraft:inventory")?.container
for(let e=0;a&&e<a.size&&r>0;e++){const t=a.getItem(e)
if(!i(t))continue
const n=Math.min(t.amount,r)
a.setItem(e,t.amount>n?withAmount(t,t.amount-n):void 0),r-=n}if(r<=0)return 0
try{for(const t of e.dimension.getEntities({type:"minecraft:item",location:e.location,maxDistance:4})){const e=t.getComponent("minecraft:item")?.itemStack
if(!i(e))continue
const n=Math.min(e.amount,r),{dimension:o,location:a}=t
if(t.remove(),e.amount>n&&dropAt(o,a,withAmount(e,e.amount-n)),(r-=n)<=0)break}}catch(e){o("invsee.reclaim.ground",e)}return r}export function cursorHasUi(e){try{return a(e.getComponent("minecraft:cursor_inventory")?.item)}catch{return!1}}const O=[e.Head,e.Chest,e.Legs,e.Feet,e.Offhand]
export function stripUi(e){let t=0
try{const n=e.getComponent("minecraft:cursor_inventory")
a(n?.item)&&(n.clear(),t++)}catch(e){o("invsee.strip.cursor",e)}try{const n=e.getComponent("minecraft:inventory")?.container
for(let e=0;n&&e<n.size;e++)a(n.getItem(e))&&(n.setItem(e,void 0),t++)
const o=e.getComponent("minecraft:equippable")
for(const e of O)o&&a(o.getEquipment(e))&&(o.setEquipment(e,void 0),t++)}catch(e){o("invsee.strip",e)}return t}export function removeIfUiDrop(e){try{return!("minecraft:item"!==e?.typeId||!a(e.getComponent("minecraft:item")?.itemStack)||(e.remove(),0))}catch{return!1}}export function removeDroppedUi(e,t,n=8){let r=0
try{for(const o of e.getEntities({type:"minecraft:item",location:t,maxDistance:n}))removeIfUiDrop(o)&&r++}catch(e){o("invsee.drops",e)}return r}