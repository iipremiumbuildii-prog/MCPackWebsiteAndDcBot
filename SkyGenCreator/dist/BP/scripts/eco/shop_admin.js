import{EquipmentSlot as e}from"@minecraft/server"
import{categories as t,saveCategories as n}from"./shop.js"
import{isAdmin as r,requireAdmin as o}from"../core/perm.js"
import{fmtMoney as i,MAX_MONEY as a}from"../core/money.js"
import{setSetting as c,settings as l}from"../core/settings.js"
import{err as u,menu as s,modal as p,ok as m}from"../core/ui.js"
import{parseAmount as d,parseCount as b,prettyId as f,roundMoney as y}from"../core/util.js"
import{addToBlacklist as k,blacklist as h,blockPrice as g,HARD_BLACKLIST as x,invalidateBlockCache as $,priceOverrides as v,removeFromBlacklist as w,setBlockPrice as P}from"./blocks.js"
function A(t){return t.getComponent("minecraft:equippable")?.getEquipment(e.Mainhand)}export function openShopAdmin(e,i){if(!r(e))return u(e,"Admins only.")
const a=t(),c=()=>openShopAdmin(e,i)
return s(e,{title:"Shop Editor",body:"§7Categories hold entries players can buy with /shop. §fGen Eggs§7 is built in and always follows the Gens admin panel, and §fBlocks§7 lets players buy any block that is not blocked below.",buttons:[...a.map((t,n)=>({text:`${t.name} §7(${t.entries.length})`,run:()=>C(e,n,c)})),{text:"§a+ Add Category",run:()=>async function(e,r){const i=await p(e,{title:"Add Category",fields:[{key:"name",type:"text",label:"Category name",placeholder:"Blocks"},{key:"icon",type:"text",label:"Icon texture path (optional)",placeholder:"textures/blocks/dirt"}]})
if(!i||!i.name)return r()
if(!o(e))return
const a=t()
return a.push({id:`cat_${Date.now()}`,name:i.name,icon:i.icon||void 0,entries:[]}),n(a),m(e,"Category added."),r()}(e,c)},{text:"§lBlocks: Prices§r\n§8default and per block",icon:"textures/blocks/cobblestone",run:()=>B(e,c)},{text:"§lBlocks: Blocked List§r\n§8blocks nobody can buy",icon:"textures/ui/hammer_l",run:()=>j(e,c)}],back:i})}function B(e,t){if(!o(e))return
const n=()=>B(e,t),r=v().sort((e,t)=>t.price-e.price),b=r.length?r.map(e=>`§f${e.id.replace("minecraft:","")} §8- §a${i(e.price)}`).join("\n"):"§7No per-block overrides yet - every block costs the default."
return s(e,{title:"Block Prices",body:`§7Default price per block: §a${i(l().blockDefaultPrice)}\n\n${b}`,buttons:[{text:"Set default block price",run:()=>async function(e,t){const n=await p(e,{title:"Default Block Price",fields:[{key:"price",type:"text",label:"What one block costs when it has no override",value:String(l().blockDefaultPrice)}]})
if(!n)return t()
if(!o(e))return
const r=d(n.price)
return!Number.isFinite(r)||r<=0||r>a?u(e,"The default price must be a positive number."):(c("blockDefaultPrice",r),m(e,`Blocks now cost ${i(r)} each by default.`),t())}(e,n)},{text:"§a+ Price the held block",run:()=>async function(e,t){const n=A(e)
return n?E(e,n.typeId,t):u(e,"Hold the block you want to price first.")}(e,n)},...r.map(t=>({text:`${f(t.id)} §7${i(t.price)}`,run:()=>E(e,t.id,n)}))],back:t})}async function E(e,t,n){const r=await p(e,{title:f(t),fields:[{key:"price",type:"text",label:`Price for one ${t.replace("minecraft:","")} (0 uses the default)`,value:String(g(t))}]})
if(!r)return n()
if(!o(e))return
const c=d(r.price)
return!Number.isFinite(c)||c<0||c>a?u(e,"Price must be a number."):(P(t,c),m(e,c>0?`${f(t)} now costs ${i(c)}.`:`${f(t)} is back to the default price.`),n())}function j(e,t){if(!o(e))return
const n=()=>j(e,t),r=h().filter(e=>!x.includes(e))
return s(e,{title:"Blocked Blocks",body:`§7${x.length} blocks are blocked permanently (bedrock, command blocks, spawners, portals, liquids and the like) and cannot be unblocked.\n§7Blocks a generator makes are blocked automatically - players buy the egg.\n\n`+(r.length?`§7Your own blocked list:\n${r.map(e=>`§f${e.replace("minecraft:","")}`).join("\n")}`:"§7You have not blocked anything else."),buttons:[{text:"§c+ Block the held block",run:()=>function(e,t){if(!o(e))return
const n=A(e)
return n?k(n.typeId)?($(),m(e,`Players can no longer buy ${f(n.typeId)}.`),t()):u(e,`${f(n.typeId)} is already blocked.`):u(e,"Hold the block you want to block first.")}(e,n)},...r.map(t=>({text:`§aUnblock ${f(t)}`,run:()=>function(e,t,n){return o(e)?w(t)?($(),m(e,`Players can buy ${f(t)} again.`),n()):u(e,"That block cannot be unblocked."):void 0}(e,t,n)}))],back:t})}function C(e,r,c){const l=t()[r]
return l?s(e,{title:l.name,buttons:[...l.entries.map((l,k)=>({text:`${l.name??f(l.item)} §7- ${i(l.price)}`,run:()=>function(e,r,c,l){const k=t()[r]?.entries[c]
return k?s(e,{title:k.name??f(k.item),body:`§7Amount §f${k.amount}  §7Price §a${i(k.price)}${k.enchants?.length?`\n§7Enchants §f${k.enchants.length}`:""}`,buttons:[{text:"Edit Price / Amount",run:()=>async function(e,r,i,c){const l=t()[r]?.entries[i]
if(!l)return c()
const s=await p(e,{title:"Edit Entry",fields:[{key:"amount",type:"text",label:"Amount per purchase",value:String(l.amount)},{key:"price",type:"text",label:"Price",value:String(l.price)}]})
if(!s)return c()
if(!o(e))return
const f=b(s.amount),k=d(s.price)
if(!Number.isFinite(f)||f<1||f>2304)return u(e,"Amount must be between 1 and 2304 (one inventory).")
if(!Number.isFinite(k)||k<=0||k>a)return u(e,"Price must be a positive number.")
const h=t()
return h[r]?.entries[i]?(h[r].entries[i]={...l,amount:Math.floor(f),price:y(k)},n(h),m(e,"Entry saved."),c()):c()}(e,r,c,l)},{text:"§cDelete",run:()=>function(e,r,i,a){if(!o(e))return
const c=t()
return c[r]?(c[r].entries.splice(i,1),n(c),m(e,"Entry deleted."),a()):a()}(e,r,c,l)}],back:l}):l()}(e,r,k,()=>C(e,r,c))})),{text:"§a+ Add Entry From Hand",run:()=>async function(e,r,i){const c=A(e)
if(!c)return u(e,"Hold the item you want to sell first.")
const l=await p(e,{title:`Add ${f(c.typeId)}`,fields:[{key:"amount",type:"text",label:"Amount per purchase",value:String(c.amount||1)},{key:"price",type:"text",label:"Price",placeholder:"500"},{key:"name",type:"text",label:"Display name (optional)",value:c.nameTag??""},{key:"lore",type:"text",label:"Lore lines, separated by ||",value:c.getLore().join(" || ")}]})
if(!l)return i()
if(!o(e))return
const s=b(l.amount),k=d(l.price)
if(!Number.isFinite(s)||s<1||s>2304)return u(e,"Amount must be between 1 and 2304 (one inventory).")
if(!Number.isFinite(k)||k<=0||k>a)return u(e,"Price must be a positive number.")
const h=c.getComponent("minecraft:enchantable"),g=h?h.getEnchantments().map(e=>({id:e.type.id,level:e.level})):[],x=t()
return x[r].entries.push({item:c.typeId,amount:Math.floor(s),price:y(k),name:l.name||void 0,lore:($=l.lore,$?$.split("||").map(e=>e.trim()).filter(Boolean):[]),enchants:g}),n(x),m(e,"Entry added."),i()
var $}(e,r,()=>C(e,r,c))},{text:"§cDelete This Category",run:()=>function(e,r,i){if(!o(e))return
const a=t()
return a.splice(r,1),n(a),m(e,"Category deleted."),i()}(e,r,c)}],back:c}):c()}