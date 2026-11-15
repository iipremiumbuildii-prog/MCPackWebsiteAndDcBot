import{ItemStack as t}from"@minecraft/server"
import{affordCount as n,fmtMoney as e,getMoney as o,MAX_MONEY as r,takeMoney as a}from"../core/money.js"
import{err as i,menu as c,modal as s,ok as l}from"../core/ui.js"
import{commas as m,roundMoney as u}from"../core/util.js"
import{blockPrice as h,BROWSE_LISTS as f,browseList as y,canBuyBlock as p,searchBlocks as $}from"./blocks.js"
import{giveStack as d}from"./shop.js"
export function openBlockShop(t,n){const r=()=>openBlockShop(t,n)
return c(t,{title:"Blocks",body:`§7Balance §a${e(o(t))}\n§7Search for any block, or tap a list below.`,buttons:[{text:"§lSearch...§r\n§8type part of a name",icon:"textures/ui/magnifyingGlass",run:()=>async function(t,n){const e=await s(t,{title:"Search Blocks",fields:[{key:"q",type:"text",label:"Block name",placeholder:"type part of a block name, e.g. moss, plank, glass"}]})
if(!e)return n()
const o=String(e.q??"").trim()
if(!o)return n()
const r=$(o,30)
return r.length?b(t,`"${o}"`,r,n):(i(t,`Nothing matches "${o}". Try a shorter word, like "moss" or "stone".`),n())}(t,r)},...f.map(n=>({text:n.name,icon:n.icon,run:()=>function(t,n,e){const o=y(n.id,n.limit??30)
return o.length?b(t,n.name,o,e):(i(t,"Nothing in that list can be bought right now."),e())}(t,n,r)}))],back:n})}function b(t,r,a,i){const s=()=>b(t,r,a,i)
return c(t,{title:`Blocks: ${r}`,body:`§7Balance §a${e(o(t))}\n§7${m(a.length)} result${1===a.length?"":"s"}${a.length>=30?" (narrow the search for more)":""}`,buttons:a.map(r=>{return{text:`${r.name}\n${a=r.id,`§a${e(h(a))}§r §7each`}`,run:()=>function(t,r,a){const i=h(r.id),s=o(t),l=n(s,i)
return c(t,{title:r.name,body:`§7${r.id}\n§7Price §a${e(i)}§7 each\n§7Balance §a${e(s)}\n`+(l>0?`§7You can afford §f${m(l)}`:`§cYou need ${e(i-s)} more.`),buttons:[l>0&&{text:"Buy...",run:()=>buyBlockFlow(t,r,Math.min(l,2304),a)}],back:a})}(t,r,s)}
var a}),back:i})}export async function buyBlockFlow(n,c,f,y){const $=h(c.id),b=await s(n,{title:`Buy ${c.name}`,fields:[{key:"qty",type:"slider",label:`How many (${e($)} each)`,min:1,max:Math.max(1,f),step:1,value:Math.min(64,f)}]})
if(!b)return y()
const g=Math.max(1,Math.min(Math.floor(Number(b.qty)||1),f))
if(!p(c.id))return i(n,`${c.name} is not for sale.`),y()
const k=u(g*$)
if(!Number.isFinite(k)||k<=0||k>r)return i(n,"That quantity is out of range."),y()
let B
try{B=new t(c.id,1)}catch(t){return console.warn(`[SkyGen] shop: ${c.id} has no item form: ${t}`),i(n,`${c.name} cannot be given as an item. You were not charged.`),y()}return n.getComponent("minecraft:inventory")?.container?a(n,k)?(d(n,B,g),l(n,`Bought ${m(g)}x ${c.name} for ${e(k)}.`),y()):(i(n,`You can no longer afford that - you need ${e(k-o(n))} more.`),y()):(i(n,"No inventory found - you were not charged."),y())}