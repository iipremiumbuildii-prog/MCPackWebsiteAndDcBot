import{BlockTypes as e,ItemTypes as t}from"@minecraft/server"
import{fmtMoney as o,MAX_MONEY as n}from"../core/money.js"
import{clip as r,err as i,menu as a,modal as l,ok as s}from"../core/ui.js"
import{parseAmount as c,prettyId as m}from"../core/util.js"
import{invalidateBlockCache as u,searchBlocks as d}from"../eco/blocks.js"
import{getPrice as f,setPrice as p}from"../eco/prices.js"
import{cleanTypeId as g,genNameFor as k,typeIdFor as b}from"./blockrules.js"
import{eggKindOf as y,eggName as h}from"./eggs.js"
import{baseTicks as $,fmtSecs as x,parseSeconds as v}from"./levels.js"
import{containerOf as w,giveEggs as N}from"./place.js"
import{allowDroppers as G,blockTypeDraft as S,createGenType as j,defaultDelayTicks as D,editGenType as I,ensureBlockType as _,findBlockType as B,getGenType as T,NAME_MAX as C,nameProblem as F,refuseReason as E}from"./registry.js"
let M
function q(){return M||(M=e.getAll().map(e=>e.id).filter(e=>!E(e)).map(e=>({id:e,name:m(e)})).sort((e,t)=>e.name.localeCompare(t.name))),M}function A(t){const o=w(t)?.getItem(t.selectedSlotIndex)
return o?e.get(o.typeId)?.id:void 0}function H(e){try{return e.getBlockFromViewDirection({maxDistance:10})?.block?.typeId}catch{return}}function P(e){const t=c(e)
return Number.isFinite(t)&&t>=0&&t<=n?t:NaN}export function openBlockGen(e,o){const n=e=>openBlockGen(e,o)
return a(e,{title:"Make any block a gen",body:'§7Pick any block. Its egg looks exactly like that block and is called "§f<Block> Generator§7"; everything it produces says "§fFrom: <Block> Generator§7".\n\n§8Refused: air, liquids, fire, portals, piston internals, doors, beds and two-tall plants - a gen regrows one single block.',buttons:[{text:"Search by name",icon:"textures/ui/magnifyingGlass",run:e=>async function(e,t){const o=await l(e,{title:"Find a block",fields:[{key:"q",type:"text",label:"Block name",placeholder:"e.g. pale moss, soul soil, ruby"}]})
if(!o)return t?.(e)
const n=String(o.q??"").trim()
if(!n)return t?.(e)
let s=d(n,30,q())
return s.length||(s=d(n.replace(/\s+/g,"_"),30,q())),s.length?a(e,{title:`Blocks: "${n}"`,body:`§7${s.length} result${1===s.length?"":"s"}${s.length>=30?" (type more of the name to narrow it)":""}. Tap one.`,buttons:s.map(e=>({text:`${r(`${e.name}${B(e.id)?" §a(a gen)":""}`)}\n§8${r(e.id)}`,run:o=>configure(o,e.id,t)})),back:t}):(i(e,`No block matches "${n}". Try a shorter word, like "moss" or "ore".`),t?.(e))}(e,n)},{text:"The block in my hand",icon:"textures/ui/icon_recipe_item",run:e=>L(e,A(e),"Hold a block first.",n)},{text:"The block I'm looking at",icon:"textures/ui/world_glyph_color",run:e=>L(e,H(e),"Look at a block (within 10 blocks) first.",n)},G()&&{text:"§7Make a drop machine",icon:"textures/ui/hammer_l",run:e=>async function(e,o){if(!G())return i(e,"Gens that pop items out are switched off (Admin > Gens > Gen settings)."),o?.(e)
const n=A(e)??H(e)
if(!n)return i(e,"Hold a block or look at one first - that block becomes the machine."),o?.(e)
const r=E(n)
if(r)return i(e,r),o?.(e)
const a=await l(e,{title:"New drop machine",submit:"Create",fields:[{key:"name",type:"text",label:`Name (block: ${n})`,value:k(n)},{key:"id",type:"text",label:"Id (letters, numbers, _)",value:g(`${b(n)}_machine`)},{key:"ticks",type:"slider",label:"Drop interval (ticks, 20 = 1 second)",min:5,max:600,step:5,value:100},{key:"item",type:"text",label:"Item it drops",value:"minecraft:coal"},{key:"amount",type:"slider",label:"Items per drop",min:1,max:64,value:1},{key:"price",type:"text",label:"Shop price of the egg (0 = not sold)",value:"1000"}]})
if(!a)return o?.(e)
const c=String(a.name||k(n)).trim(),u=F(c),d=P(a.price),f=String(a.item??"").trim()
if(u)return i(e,u)
if(Number.isNaN(d))return i(e,"The price must be a whole amount from 0 up.")
if(!t.get(f))return i(e,`"${f}" is not an item in this game.`)
const p=j(a.id,{name:c,mode:"drop",block:n,interval:a.ticks,item:f,amount:a.amount,price:d,upgradeCost:0,enabled:!0})
return p?(N(e,p.id,4),s(e,`Created the §f${p.name}§a machine from §f${m(n)}§a. Four eggs are in your inventory.`),o?.(e)):i(e,"That id is taken or invalid - pick another.")}(e,n)}],back:o})}function L(e,t,o,n){return t?configure(e,t,n):(i(e,o),n?.(e))}export async function configure(t,o,n){const r=E(o)
if(r||!e.get(o))return i(t,r??`"${o}" is not a block in this game.`),n?.(t)
const c=B(o),d=c??S(o),g=await l(t,{title:c?`Gen: ${c.name}`:`New gen: ${m(o)}`,submit:"Save",fields:[{key:"name",type:"text",label:`Display name - the egg is "<name> Generator" (at most ${C} characters)\n§7Block: ${o}`,value:d.name},{key:"useDefault",type:"toggle",label:`Use the default miner time (§f${x(D())}s§r)`,value:d.defaultDelay},{key:"secs",type:"text",label:"Its own miner time in seconds when the toggle is off (0.25 - 3600)",value:x(d.delay)},{key:"price",type:"text",label:"Egg price in the shop (0 = not sold)",value:String(d.price)},{key:"sell",type:"text",label:`Sell price of each ${m(d.product)} it produces (0 = cannot be sold)`,value:String(f(d.product))}]})
if(!g)return n?.(t)
const k=String(g.name||d.name).trim(),b=F(k)
if(b)return i(t,b),n?.(t)
const y=g.useDefault?void 0:v(g.secs)
if(Number.isNaN(y))return i(t,`"${g.secs}" is not a time between 0.25 and 3600 seconds.`),n?.(t)
const $=P(g.price),w=P(g.sell)
if(Number.isNaN($)||Number.isNaN(w))return i(t,"Prices must be whole amounts from 0 up (1500, 1.5k and 2m all work)."),n?.(t)
const G=c??_(o)
if(!G)return i(t,`§f${m(o)}§c could not be made a gen.`),n?.(t)
const j={name:k,price:$,defaultDelay:!!g.useDefault}
void 0!==y&&(j.delay=y),I(G.id,j),p(G.product,w),c||u()
const M=T(G.id)
return s(t,`${c?"Saved":"Created"} §f${M.name}§a (id §f${M.id}§a).`),function(e,t,o){return a(e,{title:`${t.name} Generator`,body:R(t),buttons:[{text:"Give me 1 egg",icon:"textures/ui/icon_recipe_item",run:e=>(N(e,t.id,1),s(e,`1x ${h(t,t.id)}§a is in your inventory.`),o?.(e))}],back:o})}(t,M,n)}function R(e){const t=f(e.product),n=y(e),r="genblock"===n?"the generator block itself":"block"===n?"it looks like the block itself":"a generic egg - this block has no item form"
return[`§7Block §f${e.block}`,`§7Egg §f${h(e,e.id)}§7 - ${r}`,`§7Miner time §f${x($(e))}s${e.defaultDelay?" §8(the default)":""}`,`§7Egg price §f${e.price>0?o(e.price):"not sold in the shop"}`,`§7Each ${m(e.product)} sells for §f${t>0?o(t):"nothing (not sellable)"}`,`§8More eggs any time: /givegen ${e.id}`].join("\n")}