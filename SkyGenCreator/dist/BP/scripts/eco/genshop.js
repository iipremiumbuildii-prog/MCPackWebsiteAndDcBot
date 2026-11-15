import{command as e}from"../core/cmd.js"
import{affordCount as t,fmtMoney as n,getMoney as r,MAX_MONEY as o,takeMoney as a}from"../core/money.js"
import{err as i,flow as c,menu as s,modal as u,ok as p}from"../core/ui.js"
import{commas as l,prettyId as m,roundMoney as f}from"../core/util.js"
import{GEN_DROPS as h}from"../gens/drops.js"
import{genOpts as $}from"../gens/levels.js"
import{RARITIES as g,rarityColor as d,rarityInfo as y,rarityOf as x}from"../gens/rarity.js"
import{getGenType as b,getGenTypes as v,makeGenEggs as k}from"../gens/registry.js"
import{requiredTool as S,toolFor as M,toolText as w}from"../gens/tools.js"
import{getPrice as T}from"./prices.js"
export const MAX_PER_BUY=64
export const PAGE_SIZE=20
export function genShopTypes(){return v().filter(e=>e.price>0&&!1!==e.enabled&&!e.deleted).sort((e,t)=>e.price-t.price||(e.rung??0)-(t.rung??0)||e.name.localeCompare(t.name))}export function genShopSections(){const e=genShopTypes()
return g.map(t=>{const n=e.filter(e=>x(e)===t.id)
return{rarity:t,types:n,from:n.length?n[0].price:0}}).filter(e=>e.types.length)}function j(e){const t=h[e?.id]
return t&&t.block===e.block&&t.item===e.product?t:void 0}export function dropCount(e){const t=j(e)
return t?(t.min+t.max)/2:Math.max(1,Number(e?.productAmount)||1)}export function valuePerBlock(e){return f(T(e?.product)*dropCount(e))}function B(e){return`${d(e)}${e.name} Generator`}function G(e){if(!(e>=1e3&&e<1e6))return n(e)
const t=e/1e3,r=t>=100?0:t>=10?1:2
return`${n(0).slice(0,-1)}${Number(t.toFixed(r))}k`}const P=(...e)=>e.find(e=>{return t=e,Array.from(String(t).replace(/§./g,"")).length<=24
var t})??e[e.length-1]
export function openGenShop(e,t){const o=genShopSections()
return o.length?s(e,{title:"Gen Shop",body:`§7Balance §a${n(r(e))}\n§7Every gen can be bought outright - skip ahead whenever you can afford it.`,buttons:o.map(n=>{const r=`${n.types.length} gen${1===n.types.length?"":"s"}`
return{text:`${n.rarity.color}${n.rarity.name}\n§7${P(`${r} - from ${G(n.from)}`,r)}`,run:()=>C(e,n.rarity.id,()=>openGenShop(e,t))}}),back:t,closeText:"Close"}):i(e,"No gens are for sale right now.")}function C(e,o,a,c=0){const p=genShopSections().find(e=>e.rarity.id===o)
if(!p)return i(e,"That section has nothing for sale any more.")
const h=Math.max(1,Math.ceil(p.types.length/20)),g=Math.ceil(p.types.length/h),v=Math.min(Math.max(0,Math.floor(c)||0),h-1),k=p.types.slice(v*g,(v+1)*g),T=r(e),j=()=>C(e,o,a,v),Y=v*g+1
return s(e,{title:`${p.rarity.color}${p.rarity.name} Gens${h>1?` §7${v+1}/${h}`:""}`,body:`§7Balance §a${n(T)}`+(h>1?`\n§7Page ${v+1} of ${h} - gens ${Y}-${Y+k.length-1} of ${p.types.length}`:""),buttons:[...k.map(o=>{const a=`${t(T,o.price)>0?"§a":"§c"}${G(o.price)}`,c=G(valuePerBlock(o))
return{text:`${d(o)}${o.name}\n${P(`${a} §7· ${c}/block`,`${a} §7· ${c}`,a)}`,run:()=>function(e,o,a){const c=b(o)
if(!c||c.deleted||!c.enabled||!(c.price>0))return i(e,"That gen is not for sale any more.")
const p=r(e),h=t(p,c.price),g=$(),d=M(c.block),v=[`§7Rarity: ${y(x(c)).color}${y(x(c)).name}`,`§7Price: §a${n(c.price)}`,`§7Grows: §f${m(c.block)}`,N(c),`§7Worth: §a${n(valuePerBlock(c))}§7 a block, respawns instantly`,`§7Mine with: §f${w(d)}${S(c.block)?"§7 (anything else gets nothing)":""}`,g.maxTier>1?`§7At level ${g.maxLevel}: Evolve to V2${g.maxTier>2?`-V${g.maxTier}`:""}, +20% sell and miner speed a tier`:void 0,"",`§7Balance §a${n(p)}`,h>0?`§7You can afford §f${l(h)}`:`§cYou need ${n(f(c.price-p))} more.`].filter(e=>void 0!==e)
return s(e,{title:B(c),body:v.join("\n"),buttons:[h>0&&{text:`§aBuy 1\n§7${G(c.price)}`,run:()=>buy(e,o,1,c.price,a)},h>1&&{text:"§aBuy more...",run:()=>async function(e,t,r,o,a){const i=Math.max(1,Math.min(o,64)),c=await u(e,{title:"How many?",fields:[{key:"qty",type:"slider",label:`Eggs (${n(r)} each)`,min:1,max:i,step:1,value:1}]})
return c?buy(e,t,Math.floor(Number(c.qty)||1),r,a):a?.()}(e,o,c.price,h,a)}],back:a})}(e,o.id,j)}}),v>0&&{text:"§e« Previous page",run:()=>C(e,o,a,v-1)},v<h-1&&{text:"§eNext page »",run:()=>C(e,o,a,v+1)}],back:a})}function N(e){const t=j(e),r=t&&t.max>t.min?`${t.min}-${t.max}x `:dropCount(e)>1?`${dropCount(e)}x `:"",o=T(e.product),a=t?.fortune?" §7(+Fortune)":""
return`§7Drops: §f${r}${m(e.product)}${a} §7(${o>0?n(o):"§cno price"}§7 each)`}export function buy(e,t,c,s,u){const m=b(t)
if(!m||m.deleted||!m.enabled||!(m.price>0))return i(e,"That gen is not for sale any more. You were not charged."),u?.()
if(m.price!==s)return i(e,`The price changed to ${n(m.price)} - have another look. You were not charged.`),u?.()
const h=Math.max(1,Math.min(64,Math.floor(c))),$=f(h*m.price)
if(!Number.isFinite($)||$<=0||$>o)return i(e,"That quantity is out of range."),u?.()
const g=e.getComponent("minecraft:inventory")?.container
if(!g)return i(e,"No inventory found - you were not charged."),u?.()
let d
try{d=k(t,h)}catch(n){return console.warn(`[SkyGen] gen shop: egg "${t}" cannot be made: ${n}`),i(e,"That gen cannot be made right now - tell an admin. You were not charged."),u?.()}if(!a(e,$))return i(e,`You can no longer afford that - you need ${n(f($-r(e)))} more.`),u?.()
for(const t of d){const n=g.addItem(t)
n&&e.dimension.spawnItem(n,e.location)}return p(e,`Bought ${l(h)}x ${B(m)}§r for ${n($)}.`),u?.()}e({name:"genshop",description:"Open the Gen Shop - every generator, by rarity"},e=>c(e.player,e=>openGenShop(e)))
