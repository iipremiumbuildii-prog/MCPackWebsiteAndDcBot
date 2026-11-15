import{requireAdmin as e}from"../core/perm.js"
import{confirm as n,err as t,menu as o,modal as a,ok as r}from"../core/ui.js"
import{prettyId as i}from"../core/util.js"
import{ENCHANTS as c,MAX_LEVEL as l,levelText as s}from"./data.js"
import{everyoneAllowed as u,mayEnchant as m,setEveryoneAllowed as h}from"./active.js"
import{clearHeld as f,enchantHeld as y,heldSlot as d,helpText as p,listHeld as g,removeHeld as v}from"./ops.js"
export const SG_ENCHANT_BUTTONS={enchant:"Enchant Held Item\n§7any enchant, any level",remove:"Remove One\n§7from the held item",clear:"Clear All\n§7every enchantment",help:"What Each Does\n§7effects at SG levels",settings:"Settings\n§7who may use it"}
function S(e){return!!m(e)||(t(e,"Only admins can use SG Enchant."),!1)}function E(e,n){n.ok?r(e,n.msg):t(e,n.msg)}function T(e){const n=g(e)
if(!n.ok)return"§7You are not holding anything."
if(!n.list.length)return`§7Held: §f${i(d(e).stack.typeId)}§7 - no enchantments.`
const t=n.list.map(e=>`${e.name} ${s(e.level)}${"sg"===e.kind?" §e(SG)§f":""}`)
return`§7Held: §f${i(d(e).stack.typeId)}\n§f${t.join(", ")}`}export function openSgEnchant(i,c){if(!e(i))return
const s=()=>openSgEnchant(i,c)
return o(i,{title:"SG Enchant",body:`${T(i)}\n\n§7Any enchantment at any level up to ${l} on the item in your hand. Command: §f/sgenchant <enchantment> <level>§7.\n§7Everyone may use it: `+(u()?"§aon":"§coff (admins only)"),buttons:[{text:SG_ENCHANT_BUTTONS.enchant,icon:"textures/items/book_enchanted",run:()=>openEnchantForm(i,s)},{text:SG_ENCHANT_BUTTONS.remove,icon:"textures/ui/trash_default",run:()=>function(e,n){if(!S(e))return
const a=g(e)
return a.ok&&a.list.length?o(e,{title:"Remove One",body:"§7Tap an enchantment to take it off the held item.",buttons:a.list.map(t=>({text:`${t.name}\n§7level ${t.level}${"sg"===t.kind?" (SG)":""}`,run:()=>(S(e)&&E(e,v(e,t.id)),n())})),back:n}):(t(e,a.ok?a.msg:"Hold the item you want to change in your main hand."),n())}(i,s)},{text:SG_ENCHANT_BUTTONS.clear,icon:"textures/ui/cancel",run:()=>async function(e,t){if(S(e))return await n(e,"Clear All",`${T(e)}\n\n§7Take every enchantment (real and SG) off the held item?`,"Clear")?(S(e)&&E(e,f(e)),t()):t()}(i,s)},{text:SG_ENCHANT_BUTTONS.help,icon:"textures/ui/book_edit_default",run:()=>function(e,n){const t=p().replace(/§f\/sgenchant[^\n]*\n?/g,"")
return o(e,{title:"What Each Does",body:t,buttons:[],back:n})}(i,s)},{text:SG_ENCHANT_BUTTONS.settings,icon:"textures/ui/settings_glyph_color_2x",run:()=>async function(n,t){if(!e(n))return
const o=await a(n,{title:"SG Enchant Settings",fields:[{key:"everyone",type:"toggle",label:"Let everyone use /sgenchant\n§7Off: admins only. On: any player, any enchant, any level.\n§eFortune 63 = every gen drop x64: an economy change.",value:u()}]})
return o?e(n)?(h(o.everyone),r(n,o.everyone?"Everyone can use /sgenchant now.":"/sgenchant is admins only again."),t()):void 0:t()}(i,s)}],back:c})}export async function openEnchantForm(e,n){if(!S(e))return
const t=await a(e,{title:"Enchant Held Item",fields:[{key:"ench",type:"dropdown",label:`${T(e)}\n\n§fEnchantment`,options:c.map(e=>e.none?`${e.name} (lore only)`:e.name),value:c.findIndex(e=>"sharpness"===e.id)},{key:"level",type:"text",label:`Level (1-${l})\n§7Above the normal max it becomes an SG enchant.`,placeholder:"e.g. 32767",value:"10"}],submit:"Enchant"})
if(!t)return n?.()
if(!S(e))return
const o=c[t.ench]
return E(e,y(e,o?.id,t.level)),n?.()}