import{EnchantmentTypes as t}from"@minecraft/server"
import{enchantName as e,findEnchant as n,levelText as r,MAX_LEVEL as i,parseLevelText as l}from"./data.js"
export const PROP="sg:ench"
export const LORE_MARK="§r§s§r§7"
const o=["unbreaking","mending","protection","efficiency","power","luck_of_the_sea","lure","loyalty","quick_charge","respiration","aqua_affinity","feather_falling","impaling","piercing","sharpness","density","breach","lunge"],c=new Set(["minecraft:enchanted_book","minecraft:nether_star","minecraft:enchanted_golden_apple","minecraft:experience_bottle","sg:floating_text","tnt:sword_shadow_ativo"])
function s(t){try{return t.getComponent("minecraft:enchantable")}catch{return}}function a(e){try{return t.get(`minecraft:${e}`)}catch{return}}export function vanillaMax(t){const e=Number(a(t)?.maxLevel)
return Number.isFinite(e)&&e>0?e:n(t)?.max??1}function g(t,e,n){if(!t||!e)return!1
try{return!0===t.canAddEnchantment({type:e,level:n})}catch{return!1}}function f(t){try{return t?t.getEnchantments():[]}catch{return[]}}const u=t=>String(t?.id??"").replace(/^minecraft:/,"")
function h(t,e){const n=a(e)
if(!t||!n)return!1
try{return!!t.hasEnchantment(n)&&(t.removeEnchantment(n),!0)}catch{return!1}}export function readSg(t){if(!t)return{levels:{}}
let e
try{t.isStackable||(e=t.getDynamicProperty(PROP))}catch{e=void 0}if("string"==typeof e)try{const t=JSON.parse(e),r={}
for(const[e,l]of Object.entries(t?.l??{})){const t=Math.floor(Number(l))
n(e)&&t>=1&&t<=i&&(r[e]=t)}return{levels:r,glint:"string"==typeof t?.g?t.g:void 0}}catch{}const r=function(t){const e={}
let r=[]
try{r=t.getLore()}catch{return e}for(const t of r)if(t.startsWith(LORE_MARK))for(const r of t.slice(8).split(", ")){const t=/^(.+) (\S+)$/.exec(r.trim()),o=t&&n(t[1]),c=t?l(t[2]):NaN
o&&c>=1&&c<=i&&(e[o.id]=c)}return e}(t)
return{levels:r,glint:Object.keys(r).length?p(s(t)):void 0}}function p(t){const e=f(t),n=1===e.length&&1===e[0].level?u(e[0].type):void 0
return o.includes(n)?n:void 0}export function sgLevels(t){return readSg(t).levels}function v(t,n){const i=Object.entries(t).map(([t,n])=>`${e(t)} ${r(n)}`)
if(i.length<=n)return i.map(t=>LORE_MARK+t)
const l=[]
let o=""
for(const t of i){const e=o?`${o}, ${t}`:t;(LORE_MARK+e).length>50&&o?(l.push(o),o=t):o=e}if(o&&l.push(o),l.length>n){const t=l.slice(0,Math.max(0,n-1)),e=t.length?t.join(", ").split(", ").length:0
return t.push(`+${i.length-e} more`),t.map(t=>LORE_MARK+t)}return l.map(t=>LORE_MARK+t)}function d(t,e){const n=Object.keys(e.levels).length>0
if(!t.isStackable){const r=n||e.glint?JSON.stringify({l:e.levels,...e.glint?{g:e.glint}:{}}):void 0
t.setDynamicProperty(PROP,r)}let r=[]
try{r=t.getLore().filter(t=>!t.startsWith(LORE_MARK))}catch{r=[]}const i=20-r.length
t.setLore(i>0?[...v(e.levels,i),...r]:r)}export function canHoldSg(t){if(!t.isStackable)return!0
try{return t.getLore().filter(t=>!t.startsWith(LORE_MARK)).length<20}catch{return!1}}function m(t,e,n){if(!t||!e)return!1
try{return t.addEnchantment({type:e,level:n}),t.hasEnchantment(e)}catch{return!1}}function y(t,e,n,r){if(!e)return
const i=Object.keys(n.levels).length>0,l=f(e)
if(n.glint&&!l.some(t=>u(t.type)===n.glint&&1===t.level)&&(n.glint=void 0),!i)return n.glint&&h(e,n.glint),void(n.glint=void 0)
if(!(n.glint||l.length||c.has(t.typeId)))for(const t of[!1,!0])for(const i of o)if(i!==r&&i in n.levels===t&&m(e,a(i),1))return void(n.glint=i)}export function applyEnchant(t,e,n){const r=s(t),i=readSg(t)
delete i.levels[e],h(r,e),i.glint===e&&(i.glint=void 0)
let l="sg"
const o=a(e)
if(n<=vanillaMax(e)&&i.glint&&!g(r,o,n)&&(h(r,i.glint),i.glint=void 0),n<=vanillaMax(e)&&g(r,o,n))try{r.addEnchantment({type:o,level:n}),l="real"}catch{l="sg"}return"sg"===l&&(i.levels[e]=n),y(t,r,i),d(t,i),l}export function removeEnchant(t,e){const n=s(t),r=readSg(t),i=e in r.levels
delete r.levels[e]
const l=r.glint===e
l&&(r.glint=void 0)
const o=h(n,e)&&!l
return y(t,n,r,e),d(t,r),i||o}export function clearEnchants(t){const e=s(t),n=readSg(t),r=f(e).filter(t=>u(t.type)!==n.glint),i=Object.keys(n.levels).length+r.length
try{e?.removeAllEnchantments()}catch{}return d(t,{levels:{}}),i}export function listEnchants(t){const n=readSg(t),r=[]
for(const i of f(s(t))){const t=u(i.type)
t in n.levels||r.push({id:t,name:e(t),level:i.level,kind:t===n.glint?"glint":"real"})}for(const[t,i]of Object.entries(n.levels))r.push({id:t,name:e(t),level:i,kind:"sg"})
return r}export function hasSg(t){return Object.keys(sgLevels(t)).length>0}export function dullReason(t){if(!t||c.has(t.typeId)||!hasSg(t))return
const e=s(t)
return f(e).length?void 0:e?"no glint enchantment fits it":"no enchantment slot"}