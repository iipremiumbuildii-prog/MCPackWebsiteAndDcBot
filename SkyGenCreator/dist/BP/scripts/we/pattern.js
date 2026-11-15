import{BlockPermutation as e}from"@minecraft/server"
import{prettyId as t,withNamespace as r}from"../core/util.js"
export const PATTERN_HELP='§7A pattern is one word: §fstone§7, §fstone,dirt§7, §f"70%stone,30%cobblestone"§7, §foak_log[pillar_axis=x]§7, §fhand§7 (the block you are holding) or §fhotbar§7 (mix of every block in your hotbar). Quote anything with a §f%§7 or a space.'
export const MASK_HELP="§7A mask is §fair§7, §f#solid§7, §f#existing§7, §f*§7 (anything), a block list like §fstone,dirt§7, or §f!stone§7 to mean everything except stone."
function n(e,t){const r=[]
let n=0,o=""
for(const i of e){if("["===i)n++
else if("]"===i)n--
else if(i===t&&0===n){r.push(o),o=""
continue}o+=i}return r.push(o),r.map(e=>e.trim()).filter(e=>""!==e)}function o(e){const t=e.trim().replace(/^"|"$/g,"")
return"true"===t||"false"!==t&&(/^-?\d+$/.test(t)?parseInt(t,10):t)}export function parseBlockSpec(e){const t=/^([A-Za-z0-9_.:]+)(?:\[(.*)\])?$/.exec(e.trim())
if(!t)throw new Error(`"${e}" is not a block name. ${PATTERN_HELP}`)
const i=r(t[1]),s={}
let c=!1
for(const e of n(t[2]??"",",")){const t=e.indexOf("=")
if(t<0)throw new Error(`Block state "${e}" needs a value, like §f[pillar_axis=x]§c.`)
s[e.slice(0,t).trim()]=o(e.slice(t+1)),c=!0}return{id:i,states:c?s:void 0}}export function resolveBlock(t){const{id:r,states:n}=parseBlockSpec(t)
try{return e.resolve(r,n)}catch(e){const t=n?` with states ${JSON.stringify(n)}`:""
throw new Error(`The game does not know a block called "${r}"${t}. (${e?.message??e})`)}}export function resolveOr(t,n){try{return e.resolve(r(t))}catch{return e.resolve(r(n))}}function i(e,t){const r=e.getComponent("minecraft:inventory")?.container
return r?.getItem(t)}function s(t){if(t)try{return e.resolve(t.typeId)}catch{return}}function c(e){const r=i(e,e.selectedSlotIndex)
if(!r)throw new Error("You are not holding anything - §fhand§c needs a block in your main hand.")
const n=s(r)
if(!n)throw new Error(`${t(r.typeId)} is not a block you can place.`)
return n}function a(e){const t=[]
for(let r=0;r<9;r++){const n=s(i(e,r))
n&&t.push(n)}if(!t.length)throw new Error("There are no placeable blocks in your hotbar for §fhotbar§c.")
return t}export function parsePattern(e,t){const r=String(e??"").trim()
if(!r)throw new Error(`Give me something to place. ${PATTERN_HELP}`)
const o=[]
for(const e of n(r,",")){let r=1,n=e
const i=/^(\d+(?:\.\d+)?)\s*%\s*(.+)$/.exec(n)
if(i&&(r=parseFloat(i[1]),n=i[2].trim()),r<=0)continue
const s=n.toLowerCase()
if("hand"===s)o.push({perm:c(t),weight:r})
else if("hotbar"===s){const e=a(t)
for(const t of e)o.push({perm:t,weight:r/e.length})}else o.push({perm:resolveBlock(n),weight:r})}if(!o.length)throw new Error(`"${r}" did not name any block. ${PATTERN_HELP}`)
const i=o.reduce((e,t)=>e+t.weight,0)
return{entries:o,total:i,text:r,single:1===o.length?o[0].perm:void 0,pick(){if(1===o.length)return o[0].perm
let e=Math.random()*i
for(const t of o)if(e-=t.weight,e<=0)return t.perm
return o[o.length-1].perm}}}function l(e,t,r){try{return r?e.permutation.matches(t,r):e.typeId===t}catch{return!1}}export function parseMask(e){const t=String(e??"").trim()
if(!t||"*"===t)return{matches:e=>!!e,text:"*",filter:void 0,isAll:!0}
const r=[]
for(let e of n(t,",")){let n=!1
for(;e.startsWith("!");)n=!n,e=e.slice(1).trim()
if(!e)throw new Error(`There is a §f!§c with nothing after it in "${t}". Write §f!stone§c to mean "anything except stone". ${MASK_HELP}`)
const o=e.toLowerCase()
if("air"===o)r.push({neg:n,kind:"air",test:e=>e.isAir})
else if("#solid"===o||"solid"===o)r.push({neg:n,kind:"solid",test:e=>!e.isAir&&!e.isLiquid})
else if("#existing"===o||"existing"===o)r.push({neg:n,kind:"existing",test:e=>!e.isAir})
else if("#liquid"===o||"liquid"===o)r.push({neg:n,kind:"liquid",test:e=>e.isLiquid})
else{const{id:t,states:o}=parseBlockSpec(e)
r.push({neg:n,kind:"id",id:t,states:o,test:e=>l(e,t,o)})}}if(!r.length)throw new Error(`"${t}" is not a mask. ${MASK_HELP}`)
return{text:t,isAll:!1,filter:f(r),matches(e){if(!e)return!1
let t=!1,n=!1
for(const o of r){let r
try{r=o.test(e)}catch{r=!1}if(o.neg){if(r)return!1}else t=!0,r&&(n=!0)}return!t||n}}}function f(e){const t=[]
let r
for(const n of e){if("air"===n.kind)t.push("minecraft:air")
else{if("id"!==n.kind||n.states)return
t.push(n.id)}if(void 0===r)r=n.neg
else if(r!==n.neg)return}if(t.length)return r?{excludeTypes:t}:{includeTypes:t}}