import{ItemStack as t,ItemTypes as e}from"@minecraft/server"
import{warnThrottled as r}from"../core/events.js"
import{withNamespace as o}from"../core/util.js"
import{GEN_DROPS as n}from"./drops.js"
import{GEN_BLOCKS as i}from"./genblocks.js"
import{getGenType as c}from"./registry.js"
export const GEN_BLOCK_PREFIX="sg:genblock_"
let a,m=n,f=Math.random
export function setLootRandom(t){f="function"==typeof t?t:Math.random}export function setDropRules(t){m=t&&"object"==typeof t?t:n}export function isGenBlockId(t){return"string"==typeof t&&t.startsWith("sg:genblock_")}export function vanillaBlockOf(t){if(!isGenBlockId(t))return t
a??=new Map(Object.entries(i).map(([t,e])=>[e,t]))
const e=a.get(t)
return e&&c(e)?.block||t}function u(t,e){return!t||!!e&&o(t)===o(e)}export function dropRuleOf(t){const e=m?.[t?.id]
if(e&&u(e.block,t.block)&&u(e.item,t.product))return e
const r=Math.max(1,Number(t?.productAmount)||1)
return{item:t?.product,min:Math.floor(r),max:Math.ceil(r)}}export function enchantLevel(t,e){if(!t||"minecraft:enchanted_book"===t.typeId)return 0
try{const r=Math.floor(t.getComponent("minecraft:enchantable")?.getEnchantment(e)?.level??0)
return Number.isFinite(r)?Math.max(0,Math.min(10,r)):0}catch{return 0}}function s(t,e){const r=Math.max(0,Math.floor(Number(t)||0)),o=Math.max(r,Math.floor(Number(e)||0))
return Math.min(o,r+Math.floor(f()*(o-r+1)))}export function oreMultiplier(t){return Math.max(0,s(0,t+1)-1)+1}export function stacksOf(o,n){const i=[]
let c,a=Math.min(2304,Math.floor(Number(n)||0))
if(!o||a<=0)return i
try{if(!e.get(o))throw new Error(`${o} is not an item in this game`)
c=Math.max(1,new t(o,1).maxAmount)}catch(t){return r("gens.loot.item",t),i}for(;a>0;){const e=Math.min(c,a)
try{i.push(new t(o,e))}catch(t){r("gens.loot.item",t)
break}a-=e}return i}export function rollDrops(t,e,r){if(!t||!r)return[]
const o=dropRuleOf(t)
if("self"===o.silk&&enchantLevel(e,"minecraft:silk_touch")>0)return stacksOf(t.block,1)
if(!o.item)return[]
let n=s(o.min,o.max)
const i=enchantLevel(e,"minecraft:fortune")
return"ore"===o.fortune&&i>0&&(n*=oreMultiplier(i)),"add"===o.fortune&&(i>0&&(n+=s(0,i)),o.cap>0&&(n=Math.min(n,o.cap))),stacksOf(o.item,n)}