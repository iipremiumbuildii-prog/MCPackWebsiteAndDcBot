import{EnchantmentTypes as e,system as t,world as n}from"@minecraft/server"
import{every as r,safe as i,warnThrottled as a}from"../core/events.js"
import{isKitItem as s}from"./kit_rules.js"
export const MENU_ITEM="sg:menu"
export const KEEP_TAG="sg:kept_drop"
const c="minecraft:vanishing",o=new Map,m=new Set
let u=!1
export function vanishes(e){try{return!!e&&("sg:menu"===e.typeId||s(e))}catch{return!1}}export function keepItemEntity(e){try{e?.addTag(KEEP_TAG)}catch(e){a("vanish.keep",e)}return e}export function spawnKeptItem(e,t,n){return keepItemEntity(e.spawnItem(t,n))}function p(e,n,r){if(!e.isValid||e.hasTag(KEEP_TAG))return
let s
try{s=e.getComponent("minecraft:item")?.itemStack}catch{s=void 0}if(!s)return void(r&&t.run(i("vanish.retry",()=>p(e,n,!1))))
if(!vanishes(s))return
const{dimension:c,location:m}=e
e.remove(),"Loaded"!==n&&function(e,n,r){try{const i=e.getPlayers({location:n,maxDistance:4,closest:1})[0]
if(!i?.isValid)return
const a=t.currentTick
if(a-(o.get(i.id)??-600)<600)return
o.set(i.id,a),i.onScreenDisplay.setActionBar("sg:menu"===r?"§7The menu item vanishes when dropped. Craft another from 1 dirt.":"§7Starter Kit items vanish when dropped.")}catch(e){a("vanish.hint",e)}}(c,m,s.typeId)}function f(e){try{return!!e.getComponent("minecraft:enchantable")?.hasEnchantment(c)}catch{return!1}}function h(t){const n=t.getComponent("minecraft:enchantable"),r=e.get(c)
if(!n||!r||n.hasEnchantment(r))return!1
const i={type:r,level:1}
return!!n.canAddEnchantment(i)&&(n.addEnchantment(i),!0)}n.afterEvents.entitySpawn.subscribe(i("vanish.spawn",e=>{const t=e.entity
"minecraft:item"===t?.typeId&&p(t,e.cause,!0)}))
export function curseMenuItems(e){if(u||!e?.isValid)return 0
const t=e.getComponent("minecraft:inventory")?.container
if(!t)return 0
let n=0
for(let e=0;e<t.size;e++){const r=t.getItem(e)
if("sg:menu"===r?.typeId&&!f(r)){if(!h(r))return u=!0,console.warn('[SkyGen] vanish.menu: the game refuses Curse of Vanishing on sg:menu; check BP/items/menu.json "minecraft:enchantable"'),n
t.setItem(e,r),n++}}return n}function d(e){u||m.has(e.id)||(m.add(e.id),t.run(i("vanish.menu",()=>{m.delete(e.id),curseMenuItems(e)})))}n.afterEvents.playerInventoryItemChange?.subscribe(i("vanish.menu.change",e=>{"sg:menu"!==e.itemStack?.typeId||f(e.itemStack)||d(e.player)}),{includeItems:["sg:menu"]}),n.afterEvents.playerSpawn.subscribe(i("vanish.menu.join",e=>{e.initialSpawn&&d(e.player)})),r(200,"vanish.menu.sweep",()=>{if(!u)for(const e of n.getAllPlayers())curseMenuItems(e)}),n.afterEvents.playerLeave.subscribe(i("vanish.leave",e=>{o.delete(e.playerId),m.delete(e.playerId)}))
