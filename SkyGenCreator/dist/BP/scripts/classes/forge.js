import{EnchantmentTypes as e,EquipmentSlot as t,ItemStack as n}from"@minecraft/server"
import{warnThrottled as o}from"../core/events.js"
import{clip as r,confirm as s,err as c,info as a,menu as i,ok as u,sound as l}from"../core/ui.js"
import{classById as f}from"./data.js"
import{DUST_ID as m,dustLore as d,ENCH_NAME as g,forgeCost as h,forgeLore as p,forgeMax as $,forgePieces as v,FORGE_COSTS as k,roman as y}from"./forge_data.js"
import{pieceName as x}from"./gear_pieces.js"
import{getClassId as b}from"./state.js"
export{DUST_ID,forgeText}from"./forge_data.js"
const w=["Head","Chest","Legs","Feet","Offhand"]
export function dustStack(e,t=1){const o=new n(m(e),t),r=f(e)
return r&&o.setLore(d(r)),o}function I(e){try{return e.getComponent("minecraft:inventory")?.container}catch{return}}function E(e){try{return e.getComponent("minecraft:equippable")}catch{return}}export function countDust(e,t){const n=I(e),o=m(t)
let r=0
for(let e=0;n&&e<n.size;e++){const t=n.getItem(e)
t?.typeId===o&&(r+=t.amount)}return r}function C(e){try{return e.getComponent("minecraft:enchantable")}catch{return}}function D(t,n){const o=C(t),r=n.enchant?e.get(n.enchant):void 0
if(!o||!r)return{level:0,max:0,blocked:"cannot hold enchantments"}
let s=0
try{s=o.getEnchantment(r)?.level??0}catch{}const c=$(n.enchant,r.maxLevel)
if(s>=c)return{level:s,max:c,full:!0}
const a=s+1,i=`${g[n.enchant]} ${y(a)}`
let u=!1
try{const e=C(t.clone())
e?.hasEnchantment(r)&&e.removeEnchantment(r),u=!!e?.canAddEnchantment({type:r,level:a})}catch{u=!1}return u?{level:s,max:c,next:a,cost:h(a)}:{level:s,max:c,blocked:`cannot take ${i}`}}function j(e,t,n){const o=D(t,n),s=x(n.id),c=e.startsWith("equip:"),a=c?"equip:Offhand"===e?" (offhand)":" (worn)":"",i=o.blocked?"§ccannot be forged":o.full?"§7fully forged":`§7to +${o.next}: ${o.cost} dust${a}`
return{at:e,typeId:n.id,name:s,kind:n.kind,enchant:n.enchant,worn:c,...o,button:`${r(`${s} +${o.level}`)}\n${i}`}}export function forgeList(e){const n=f(b(e))
if(!n)return[]
const o=v(n),r=[],s=E(e)
for(const e of w){const n=s?.getEquipment(t[e]),c=n&&o.get(n.typeId)
c&&r.push(j(`equip:${e}`,n,c))}const c=I(e)
for(let e=0;c&&e<c.size;e++){const t=c.getItem(e),n=t&&o.get(t.typeId)
n&&r.push(j(`inv:${e}`,t,n))}return r}export function forgePiece(n,r,s=void 0){const c=f(b(n))
if(!c)return{ok:!1,error:"Join a class first - the forge works on class gear."}
const a=function(e,n){const[o,r]=String(n).split(":")
if("inv"===o){const t=I(e),n=Number(r)
return t&&Number.isInteger(n)&&n>=0&&n<t.size?t.getItem(n):void 0}if("equip"===o&&w.includes(r))return E(e)?.getEquipment(t[r])}(n,r),i=a&&v(c).get(a.typeId)
if(!i)return{ok:!1,error:`That is not ${c.name} gear, or it has moved - open the forge again.`}
const u=x(i.id),l=D(a,i)
if(void 0!==s&&l.level!==s)return{ok:!1,error:`${u} changed since the forge opened - open it again.`}
if(l.blocked)return{ok:!1,error:`${u} ${l.blocked} - the forge skips it.`}
if(l.full)return{ok:!1,error:`${u} is fully forged (+${l.level}).`}
const d=countDust(n,c.id)
if(d<l.cost)return{ok:!1,error:`Forging ${u} to +${l.next} takes ${l.cost} ${c.name} Dust - you have ${d}.`}
try{!function(t,n,o){const r=C(t),s=e.get(n.enchant)
if(!r||!s)throw new Error(`${n.id} cannot hold enchantments`)
const c=r.getEnchantment(s)
c&&r.removeEnchantment(s)
try{r.addEnchantment({type:s,level:o})}catch(e){throw c&&r.addEnchantment(c),e}}(a,i,l.next),a.setLore(p(a.getLore(),c,l.next,i.enchant))}catch(e){return o("classes.forge",e),{ok:!1,error:`${u} refused ${g[i.enchant]} ${y(l.next)} - the forge skips it.`}}return function(e,t,n){const o=I(e),r=m(t)
let s=n
for(let e=o?o.size-1:-1;e>=0&&s>0;e--){const t=o.getItem(e)
if(t?.typeId!==r)continue
const n=Math.min(t.amount,s)
s-=n,n===t.amount?o.setItem(e,void 0):(t.amount-=n,o.setItem(e,t))}}(n,c.id,l.cost),function(e,n,o){const[r,s]=String(n).split(":")
"inv"===r?I(e)?.setItem(Number(s),o):E(e)?.setEquipment(t[s],o)}(n,r,a),{ok:!0,level:l.next,cost:l.cost,name:u,enchant:i.enchant}}function F(e,t,n){const o=n.filter(e=>e.blocked).map(e=>`§c${e.name}§7 ${e.blocked} - skipped.`),r=k.map((e,t)=>`+${t+1} §f${e}§7`).join(", ")
return[`${e.color}${e.name} Dust: §f${t}`,`§7Bosses drop the dust. Each forge level adds one enchantment level to a piece of your class gear: weapons gain Sharpness (bows Power), armour Protection, up to its maximum.\n§7Dust per level: ${r}.`,n.length?"":`§7You carry and wear no ${e.name} gear. The Class Armory in My Class gives lost pieces back.`,o.join("\n")].filter(Boolean).join("\n\n")}export async function openForge(e,t){const n=f(b(e))
if(!n)return c(e,"Join a class first - the Class Forge works on class gear."),t?.()
const o=()=>openForge(e,t),r=forgeList(e)
return i(e,{title:`${n.color}Class Forge`,body:F(n,countDust(e,n.id),r),buttons:r.filter(e=>!e.blocked).map(t=>{return{text:t.button,icon:(r=t,"armor"===r.kind?"textures/items/iron_chestplate":"minecraft:power"===r.enchant?"textures/items/bow_standby":"textures/items/iron_sword"),run:()=>async function(e,t,n,o){if(n.full)return a(e,`${n.name} is fully forged (+${n.level}).`),o()
const r=countDust(e,t.id)
if(r<n.cost)return c(e,`Forging ${n.name} to +${n.next} takes ${n.cost} ${t.name} Dust - you have ${r}.`),o()
const i=`${g[n.enchant]} ${y(n.next)}`,f=`Forge §f${n.name}§r to §6+${n.next}§r (${i})?\n\nCost: §f${n.cost}§r ${t.color}${t.name} Dust§r (you have ${r}).`
if(!await s(e,`${t.color}Class Forge`,f,"Forge","Cancel"))return o()
const m=forgePiece(e,n.at,n.level)
return m.ok?(u(e,`${m.name} forged to +${m.level}: ${i}. §7(-${m.cost} ${t.name} Dust)`),l(e,"random.anvil_use")):c(e,m.error),o()}(e,n,t,o)}
var r}),back:t,closeText:t?void 0:"Close"})}