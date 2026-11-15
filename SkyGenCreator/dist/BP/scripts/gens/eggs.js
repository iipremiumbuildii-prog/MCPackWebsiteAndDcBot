import{BlockPermutation as t,ItemStack as e}from"@minecraft/server"
import{cleanTier as r,genTitle as n,tierFactor as o}from"../core/genitem.js"
import{clamp as s,prettyId as i}from"../core/util.js"
import{GEN_BLOCKS as c}from"./genblocks.js"
import{rarityColor as u}from"./rarity.js"
export const LEGACY_PREFIX="sg:gen_"
export const CUSTOM_EGG="sg:gen_custom"
export const GEN_BLOCK_ITEM_PREFIX="sg:genblock_"
const g="§8#",a="§7Owner: §f",l=/^[a-z0-9_]+$/
export function blockItem(e){try{return t.resolve(e).getItemStack(1)??void 0}catch{return}}export function itemFormOf(t){return blockItem(t)?.typeId}function f(t){return Object.prototype.hasOwnProperty.call(c,t)?c[t]:void 0}export function genBlockItem(t){const r=f(t)
if(r)try{return new e(r,1)}catch{return}}export function genTypeOfBlockId(t){const e=String(t??"")
if(!e.startsWith("sg:genblock_"))return
const r=e.slice(12)
return f(r)===e?r:void 0}export function eggKindOf(t,e=t?.id){return genBlockItem(e)?"genblock":t&&itemFormOf(t.block)?"block":"generic"}const m=["§7Place it to start a generator.","§7Mine the block - it grows back."]
function p(t){if(!t)return
const e={l:Math.max(0,Math.floor(Number(t.l)||0)),s:Math.max(0,Math.floor(Number(t.s)||0)),m:t.m?1:0},n=r(t.v)
return n>1&&(e.v=n),e.l||e.s||e.m||e.v?e:void 0}function h(t){const e=[]
return t.v&&e.push(`§7Tier §fV${t.v} §a(+${Math.round(100*(o(t.v)-1))}% sell & miner)`),t.l&&e.push(`§7Level §f${t.l}`),t.s&&e.push(`§7Storage slot §fL${t.s}`),t.m&&e.push("§7Auto Miner §ainstalled"),e.push(`§8+${t.l}.${t.s}.${t.m}${t.v?`.${t.v}`:""}`),e}export function eggName(t,e,r=1){return`${t?u(t):"§e"}${n(t?.name??i(e),r)}`.slice(0,255)}export function buildEgg(t,r,n=1,o){const i=String(r??"")
if(!l.test(i)||3+i.length>50)throw new Error(`gen type id "${i}" cannot be written on an egg (a-z, 0-9 and _ only, at most 47 long)`)
const c=p(o),u=genBlockItem(i)??(t?blockItem(t.block):void 0)??new e(CUSTOM_EGG,1)
return u.amount=s(Math.floor(Number(n)||1),1,Math.max(1,u.maxAmount)),u.nameTag=eggName(t,i,c?.v),u.setLore([...m,...c?h(c):[],g+i]),u}export function splitStacks(t,e){const r=Math.max(1,t.maxAmount),n=[]
let o=Math.max(0,Math.floor(Number(e)||0))
for(;o>0;){const e=t.clone()
e.amount=Math.min(r,o),n.push(e),o-=e.amount}return n}export function eggTypeOf(t){if(!t)return
let e
try{e=t.getLore()}catch{return}const r=e[e.length-1]
if("string"==typeof r&&r.startsWith(g)){const t=r.slice(3)
if(l.test(t))return t}const n=String(t.typeId??""),o=genTypeOfBlockId(n)
if(o)return o
if(!n.startsWith("sg:gen_"))return
const s=n.slice(7)
return s&&"custom"!==s?s:void 0}export function isGenEgg(t){return!!eggTypeOf(t)}export function eggUpgradesOf(t){if(eggTypeOf(t))for(const e of t.getLore()){if(!e.startsWith("§8+"))continue
const t=e.slice(3).split(".")
return p({l:Number(t[0])||0,s:Number(t[1])||0,m:"1"===t[2],v:t[3]})}}export function setEggOwner(t,e){const r=t.getLore().filter(t=>!t.startsWith(a))
return r.splice(Math.max(0,r.length-1),0,`${a}${String(e)}`.slice(0,50)),t.setLore(r),t}export function eggOwnerOf(t){if(!t)return
let e
try{e=t.getLore()}catch{return}if(!String(e[e.length-1]??"").startsWith(g))return
const r=e.find(t=>t.startsWith(a))
return r&&r.slice(11)||void 0}