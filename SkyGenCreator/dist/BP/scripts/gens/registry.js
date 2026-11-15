import{BlockTypes as e}from"@minecraft/server"
import{Store as t}from"../core/db.js"
import{settings as o,setSetting as r}from"../core/settings.js"
import{clamp as n,prettyId as u,roundMoney as c,withNamespace as s}from"../core/util.js"
import{DEFAULT_PRICES as i,getPrice as d,setPrice as a}from"../eco/prices.js"
import{DEFAULT_GEN_TYPES as p}from"./defaults.js"
import{GEN_BLOCKS as l}from"./genblocks.js"
import{cleanTypeId as f,freeTypeId as m,genNameFor as g,refuseReason as y,typeIdFor as D}from"./blockrules.js"
import{buildEgg as T,itemFormOf as x,splitStacks as b}from"./eggs.js"
import{countOf as k,getGen as M}from"./storage.js"
export{eggTypeOf,eggUpgradesOf,isGenEgg}from"./eggs.js"
export{NAME_MAX,nameProblem,refuseReason}from"./blockrules.js"
const A=new t("gentypes",()=>({}))
let h,v,G,_
export function allowDroppers(){return!0===o().genAllowDroppers}function I(){const e=A.data
return e.edits??={},e.custom??={},e.order??=[],e.removed??={},e}function E(e){const t="drop"===e.mode,o=t&&allowDroppers()?"drop":"block",r=String(e.block??"minecraft:cobblestone")
return{...e,mode:o,machine:t,name:String(e.name??u(e.id)),block:r,product:String(e.product||(t?e.item??r:r)),productAmount:Math.max(1,Math.round(100*(Number(e.productAmount??(t?e.amount??1:1))||1))/100),delay:Math.max(1,Math.floor(e.delay??(t?e.interval:void 0)??40)),defaultDelay:"block"===o&&!0===e.defaultDelay,interval:Math.max(1,Math.floor(e.interval??100)),amount:Math.max(1,Math.floor(e.amount??1)),price:Math.max(0,c(Number(e.price??0)||0)),upgradeCost:Math.max(0,c(Number(e.upgradeCost??0)||0)),enabled:!1!==e.enabled}}const C=new Set(p.map(e=>e.id))
function S(e,t){const o=e.edits[t.id]??{},r=Number(t.productAmount??1)
if(void 0===o.productAmount||Number.isInteger(r)||o.productAmount!==Math.floor(r))return o
const n={...o}
return delete n.productAmount,n}function L(){const e=allowDroppers()
h&&e===_||(_=e,h=function(){const e=I()
!function(e){let t=!1
for(const o of[...e.order]){if(!C.has(o)||!e.custom[o])continue
const{name:r,delay:n,defaultDelay:u,price:c,product:s,productAmount:i,enabled:d}=e.custom[o],a=Object.fromEntries(Object.entries({name:r,delay:n,defaultDelay:u,price:c,product:s,productAmount:i,enabled:d}).filter(([,e])=>void 0!==e))
e.edits[o]={...a,...e.edits[o]??{}},delete e.custom[o],e.order=e.order.filter(e=>e!==o),t=!0}for(const o of Object.keys(e.custom))C.has(o)&&(delete e.custom[o],t=!0)
t&&A.save()}(e)
const t=[]
for(const o of p)t.push(E({...o,...S(e,o),id:o.id,custom:!1}))
for(const o of e.order){const r=e.custom[o]
r&&t.push(E({...r,id:o,custom:!0}))}return t}(),v=new Map(h.map(e=>[e.id,e])),G=new Map)}function N(){h=void 0,A.save()}export function getGenTypes(){return L(),h}export function getGenType(e){if(!e)return
L()
const t=v.get(e)
if(t)return t
if(G.has(e))return G.get(e)
const o=I().removed[e],r=o?E({...o,id:e,custom:!0,deleted:!0,enabled:!1}):void 0
return G.set(e,r),r}export function isDefaultType(e){return C.has(e)}export function placedBlockOf(e){return e?.block&&"drop"!==e.mode?l[e.id]??e.block:e?.block}export function isGenBlockOf(e,t){return!!t&&(t===e?.block||t===placedBlockOf(e))}export function editGenType(e,t){const o=I()
if(isDefaultType(e))o.edits[e]={...o.edits[e]??{},...t}
else{if(!o.custom[e])return!1
o.custom[e]={...o.custom[e],...t}}return N(),!0}export function createGenType(e,t){const o=I()
if((e=f(e))&&!isDefaultType(e)&&!o.custom[e])return o.custom[e]={...E({...t,id:e,custom:!0}),mode:"drop"===t.mode?"drop":"block"},o.order.push(e),delete o.removed[e],N(),getGenType(e)}export function deleteGenType(e){const t=I()
return!!t.custom[e]&&(t.removed[e]=t.custom[e],delete t.custom[e],t.order=t.order.filter(t=>t!==e),N(),!0)}export function findBlockType(e){const t=s(e)
return getGenTypes().find(e=>"block"===e.mode&&!e.machine&&e.block===t)}export function blockTypeDraft(e){const t=s(e)
return E({id:D(t),name:g(t),mode:"block",block:t,product:x(t)??t,productAmount:1,delay:defaultDelayTicks(),defaultDelay:!0,price:0,upgradeCost:0,enabled:!0,custom:!0})}export function ensureBlockType(t){const o=s(t)
if(y(o)||!e.get(o))return
const r=findBlockType(o)
if(r)return r
const n=m(D(o),function(e){const t=I()
return o=>isDefaultType(o)||!!t.custom[o]||!!t.removed[o]&&t.removed[o].block!==e}(o))
return n?createGenType(n,blockTypeDraft(o)):void 0}export function makeGenEgg(e,t=1,o){return T(getGenType(e),e,t,o)}export function makeGenEggs(e,t,o){return b(makeGenEgg(e,1,o),t)}export const MIN_DELAY_TICKS=5
export const MAX_DELAY_TICKS=72e3
export const DEFAULT_DELAY_TICKS=60
export function defaultDelayTicks(){const e=Math.round(Number(o().genDefaultDelay??DEFAULT_DELAY_TICKS))
return Number.isFinite(e)?n(e,MIN_DELAY_TICKS,MAX_DELAY_TICKS):DEFAULT_DELAY_TICKS}export function setDefaultDelay(e){r("genDefaultDelay",n(Math.round(e),MIN_DELAY_TICKS,MAX_DELAY_TICKS))}export function setTypeDelay(e,t){const o=getGenType(e)
return!(!o||o.deleted||"block"!==o.mode)&&editGenType(e,"default"===t?{defaultDelay:!0}:{defaultDelay:!1,delay:n(Math.round(t),MIN_DELAY_TICKS,MAX_DELAY_TICKS)})}export function useDefaultDelayEverywhere(){const e=I()
let t=0
for(const o of getGenTypes())if("block"===o.mode&&!o.defaultDelay){if(isDefaultType(o.id))e.edits[o.id]={...e.edits[o.id]??{},defaultDelay:!0}
else{if(!e.custom[o.id])continue
e.custom[o.id]={...e.custom[o.id],defaultDelay:!0}}t++}return t&&N(),t}let j
export function setParkedGenCounter(e){j="function"==typeof e?e:void 0}export function countGens(e){return k(e)+(j?j(e):0)}export function isGenBlock(e,t){return!!M(e,t)}export function maxGens(){const e=Math.floor(Number(o().maxGensPerPlayer??0))
return Number.isFinite(e)&&e>0?e:0}export function genLimitText(){const e=maxGens()
return e>0?String(e):"unlimited"}export function enableDropsToInventoryOnce(){const e=o()
if(!0===e.genDropsToInvOnce)return!1
const t=!1===e.genDropsToInventory
return t&&r("genDropsToInventory",!0),r("genDropsToInvOnce",!0),t}export function migrateGenCap(){const e=o()
if(!0===e.genCapMigrated)return!1
const t=50===Number(e.maxGensPerPlayer)
return t&&r("maxGensPerPlayer",0),r("genCapMigrated",!0),t}export function seedBlockGenPrices(){if(!0===o().genBlockPricesSeeded)return 0
let e=0
for(const t of p){const o=t.id.endsWith("_dropper")?t.product:void 0
o&&!(d(o)>0)&&i[o]>0&&(a(o,i[o]),e++)}return r("genBlockPricesSeeded",!0),e}export function dropsToInventory(){return!1!==o().genDropsToInventory}export function tagDrops(){return!1!==o().genTagDrops}export function othersCanMine(){return!0===o().genOthersCanMine}