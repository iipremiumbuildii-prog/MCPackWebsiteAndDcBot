import{ItemTypes as t}from"@minecraft/server"
import{requireAdmin as e}from"../core/perm.js"
import{clip as n,err as o,menu as r,modal as i,ok as a}from"../core/ui.js"
import{withNamespace as s}from"../core/util.js"
import{checkCfg as l,setCheckCfg as d}from"./core.js"
import{packMemory as m}from"./items_pack.js"
import{ILLEGAL as c,isPackItemId as f,refreshPackItems as u}from"./items_scan.js"
export const LIST_MAX=60
const p=/^[a-z0-9_.-]+:[a-z0-9_./-]+$/,h={extra:"§cremoved",allow:"§aalways allowed"},w=t=>String(t).replace(/^minecraft:/,"")
export function addListedId(e,n){const o=s(String(e??"").trim())
if(!p.test(o))return`"${e}" is not an item id (like minecraft:tnt or tnt).`
if(!t.get(o))return`The game has no item "${o}".`
if(!(n in h))return"Unknown list."
const r=l(c),i="extra"===n?"allow":"extra",a=(r[n]??[]).filter(t=>t!==o)
return a.length>=60?"That list is full (60).":(d(c,{[n]:[...a,o],[i]:(r[i]??[]).filter(t=>t!==o)}),u(),"")}export function removeListedId(t,e){const n=l(c)
d(c,{[e]:(n[e]??[]).filter(e=>e!==t)})}function y(t){const e=t.extra??[],n=t.allow??[],o=new Set(e),r=m().filter(t=>!o.has(t)),i=r.length?`${r.slice(0,12).map(w).join(", ")}${r.length>12?` +${r.length-12} more`:""}`:"none"
return["§7The default families (command blocks, barrier, bedrock...) are the toggles under Edit Settings.","§7Here: any other item to take away, and items never taken away even when their family is on.","§7Gen products, gen eggs and anything a kit, crate, shop or reward hands out - or ever did - are never taken.","§7Put such an item on the removed list to take it again once nothing hands it out any more.","",`§fRemoved too: §7${e.length?e.map(w).join(", "):"none"}`,`§fAlways allowed: §7${n.length?n.map(w).join(", "):"none"}`,`§fHanded out by the pack: §7${i}`].join("\n")}async function x(t,n,o){const r=await i(t,{title:n,fields:[...o,{key:"list",type:"dropdown",label:"§fPut it on",options:["Remove it from players","Never remove it"],value:0}],submit:"Add"})
return r&&e(t)?r:void 0}function g(t,e,n,r){if(r)return o(t,r)
const i=s(e),l="extra"===n&&f(i)?" A pack feature hands it out, so it stays while it does.":""
return a(t,`${w(i)} is now ${"extra"===n?"removed from players":"always allowed"}.${l}`)}export function openItemList(t,i){if(!e(t))return
const s=()=>openItemList(t,i),d=l(c),m=(o,r)=>({text:`${n(w(o))}\n§8${"extra"===r?"removed":"allowed"} - tap to drop`,run:()=>{if(e(t))return removeListedId(o,r),a(t,`${w(o)} is off the ${"extra"===r?"removed":"always allowed"} list.`),s()}})
return r(t,{title:"Illegal Item List",body:y(d),buttons:[{text:"§lAdd an Item§r\n§8type its id",icon:"textures/ui/color_plus",run:()=>e(t)?async function(t,e){const n=await x(t,"Add an Item",[{key:"id",type:"text",label:"§fItem id\n§7minecraft:tnt, or just tnt",placeholder:"minecraft:tnt"}])
if(n){const e=1===n.list?"allow":"extra"
g(t,n.id,e,addListedId(n.id,e))}return e()}(t,s):void 0},{text:"§lAdd Held Item§r\n§8the item in your hand",icon:"textures/ui/icon_recipe_item",run:()=>e(t)?async function(t,e){const n=t.getComponent("minecraft:inventory")?.container,r=n?.getItem(t.selectedSlotIndex)
if(!r)return o(t,"Hold the item you want to add first."),e()
const i=await x(t,"Add Held Item",[])
if(i){const e=1===i.list?"allow":"extra"
g(t,r.typeId,e,addListedId(r.typeId,e))}return e()}(t,s):void 0},...(d.extra??[]).map(t=>m(t,"extra")),...(d.allow??[]).map(t=>m(t,"allow"))],back:i})}