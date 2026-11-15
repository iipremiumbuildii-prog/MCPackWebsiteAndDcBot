import{Store as e}from"../core/db.js"
import{requireAdmin as r}from"../core/perm.js"
import{BUTTON_LINE_MAX as t,clip as i,err as n,info as o,modal as s,ok as c,visibleLength as a}from"../core/ui.js"
import{addLog as p}from"../staff/logs.js"
import{CLASSES as d,classById as f}from"./data.js"
import{classCfg as l}from"./shrines.js"
export const PRICE_MAX=16
const u=new e("class_prices",()=>({}))
export function paidClasses(){return d.filter(e=>e.paid)}function m(e){const r="string"==typeof e?f(e):e
return r?.paid&&f(r.id)?r:void 0}export function cleanPrice(e){return String(e??"").replace(/§[\s\S]?/g,"").replace(/\s+/g," ").trim()}const g=e=>Array.from(e).length>16
export function priceOf(e){const r=m(e)
if(!r)return""
const t=u.data[r.id]
return"string"==typeof t?cleanPrice(t):""}export function setPrice(e,r){const t=m(e)
if(!t)return{ok:!1,error:`"${e}" is not a paid class.`}
const i=cleanPrice(r)
return g(i)?{ok:!1,error:`A price is up to 16 characters ("${i}" is ${Array.from(i).length}).`}:(i?u.data[t.id]=i:delete u.data[t.id],u.save(),{ok:!0,price:i})}export function seedPrices(e){const r=cleanPrice(e)
if(!r||g(r))return[]
const t=paidClasses().filter(e=>!priceOf(e.id)).map(e=>e.id)
for(const e of t)u.data[e]=r
return t.length&&u.save(),t}export function priceTag(e,r){const n=m(e),o=n?priceOf(n.id):""
if(!o)return""
const s=r??t-a(n.name)-1
return s<4?"":`§6${i(o,s)}`}export function priceLine(e){const r=m(e)
if(!r)return""
const t=priceOf(r.id),i=`§d${function(e){return String(l().paidText??"").replace(/\{class\}/g,e.name)}(r)}`
return t?`§6Price: §f${t}§6 (real money) - ${i}`:i}export async function openPaidPricesAdmin(e,t){if(!r(e))return
const i=paidClasses()
if(!i.length)return o(e,"There are no paid classes."),t?.()
const a=await s(e,{title:"Paid Class Prices",fields:i.map((e,r)=>({key:e.id,type:"text",label:`${0===r?"§7What each paid class costs in real money, shown on its button and page.\n§7Up to 16 characters; leave one empty to hide it. Add the currency\n§7(4.99 USD) so nobody takes it for in-game money.\n\n":""}${e.color}${e.name}§7 price`,placeholder:"e.g. 4.99 USD",value:priceOf(e.id)})),submit:"Save"})
if(!a)return t?.()
if(!r(e))return
const d=i.filter(e=>g(cleanPrice(a[e.id])))
if(d.length)return n(e,`A price is up to 16 characters - too long: ${d.map(e=>e.name).join(", ")}. Nothing was saved.`),t?.()
const f=[]
for(const e of i){const r=priceOf(e.id),t=setPrice(e.id,a[e.id])
t.ok&&t.price!==r&&f.push(`${e.name} ${t.price||"(hidden)"}`)}return f.length?(p("mod",e.name,`set paid class prices: ${f.join(", ")}`),c(e,`Paid class prices saved: ${f.join(", ")}.`)):o(e,"No price changed."),t?.()}