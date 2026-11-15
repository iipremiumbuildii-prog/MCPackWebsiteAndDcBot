import{EnchantmentTypes as t,EquipmentSlot as e,ItemStack as n,world as o}from"@minecraft/server"
import{getPlayerData as r,setPlayerData as i,Store as a}from"../core/db.js"
import{safe as s,warnThrottled as c}from"../core/events.js"
import{canAfford as m,fmtMoney as l,takeMoney as u}from"../core/money.js"
import{requireAdmin as d}from"../core/perm.js"
import{setSetting as p,settings as f}from"../core/settings.js"
import{err as k,menu as h,modal as y,ok as g}from"../core/ui.js"
import{duration as K,parseAmount as x,parseCount as w,roundMoney as v}from"../core/util.js"
import{getRank as b}from"../eco/ranks.js"
import{applyStarterEnchants as C,KIT_RULES_VERSION as R,STARTER as $,withKitTag as I,woodenId as S}from"./kit_rules.js"
import{spawnKeptItem as T}from"./vanish_items.js"
const j=new a("kits",()=>({})),L=[e.Head,e.Chest,e.Legs,e.Feet,e.Offhand]
export function snapshotItem(t){if(!t)return
const e=t.getComponent("minecraft:enchantable")
return{typeId:t.typeId,amount:t.amount,nameTag:t.nameTag,lore:t.getLore(),enchants:e?e.getEnchantments().map(t=>({id:t.type.id,level:t.level})):[]}}export function buildItem(e){let o
try{o=new n(e.typeId,e.amount)}catch(t){return void c(`kits.build.${e?.typeId}`,t)}e.nameTag&&(o.nameTag=e.nameTag)
try{e.lore?.length&&o.setLore(e.lore)}catch(t){c(`kits.lore.${e.typeId}`,t)}if(e.enchants?.length){const n=o.getComponent("minecraft:enchantable")
for(const o of e.enchants){const e=t.get(o.id)
if(e)try{n?.addEnchantment({type:e,level:Math.max(1,Math.min(o.level,e.maxLevel))})}catch(t){c(`kits.enchant.${o.id}`,t)}}}return o}export function captureFromPlayer(t){const e=t.getComponent("minecraft:inventory")?.container,n=[]
if(e)for(let t=0;t<e.size;t++){const o=e.getItem(t)
o&&n.push(snapshotItem(o))}const o=t.getComponent("minecraft:equippable"),r={}
if(o)for(const t of L){const e=o.getEquipment(t)
e&&(r[t]=snapshotItem(e))}return{items:n,armor:r}}export function starterSnap(t){const e=buildItem({...t,typeId:S(t.typeId)})
if(!e)return t
C(e)
const n=snapshotItem(e)
return n.lore=I(n.lore),n}export function applyKit(t,e){const n=t.getComponent("minecraft:inventory")?.container,o=t.getComponent("minecraft:equippable"),r=(t=>String(t?.name??"").toLowerCase()===$)(e)?starterSnap:t=>t
for(const i of L){const a=e.armor?.[i]
if(!a)continue
const s=buildItem(r(a))
if(s)if(o&&!o.getEquipment(i))o.setEquipment(i,s)
else{const e=n?.addItem(s)
e&&T(t.dimension,e,t.location)}}for(const o of e.items){const e=buildItem(r(o))
if(!e)continue
const i=n?.addItem(e)
i&&T(t.dimension,i,t.location)}}export function listKits(){return Object.values(j.data)}export function getKit(t){return j.data[String(t).toLowerCase()]}function A(t){const e=[...new Set((Array.isArray(t)?t:[]).map(t=>String(t??"").trim().toLowerCase()).filter(Boolean))]
return e.length?e:void 0}export function saveKit(t,e,n={}){const o=t.toLowerCase()
return o===$&&(e=function(t){const e={}
for(const[n,o]of Object.entries(t.armor??{}))o&&(e[n]=starterSnap(o))
return{items:(t.items??[]).map(starterSnap),armor:e}}(e)),j.data[o]={name:t,items:e.items,armor:e.armor,cooldown:Math.max(0,Math.trunc(n.cooldown??0)),cost:Math.max(0,v(n.cost??0)||0),oneTime:!!n.oneTime,rank:n.rank||void 0,chatRanks:A(n.chatRanks)},j.save(),j.data[o]}export function updateKitConfig(t,e){const n=getKit(t)
return n?(n.cooldown=Math.max(0,Math.trunc(e.cooldown??n.cooldown)),n.cost=Math.max(0,v(e.cost??n.cost)||0),n.oneTime=e.oneTime??n.oneTime,n.rank=e.rank||void 0,void 0!==e.chatRanks&&(n.chatRanks=A(e.chatRanks)),j.save(),{ok:!0,kit:n}):{ok:!1,error:`No kit named "${t}".`}}export function upgradeStarterKitOnce(){if((Number(f().starterKitRules)||0)>=R)return!1
const t=getKit($)
return t&&saveKit(t.name,t,t),p("starterKitRules",R),!!t}export function deleteKit(t){const e=String(t).toLowerCase()
return!!j.data[e]&&(delete j.data[e],j.save(),!0)}export function cooldownRemaining(t,e){const n=r(t,`kitcd_${e.name.toLowerCase()}`,0)
return Math.max(0,Math.ceil((n-Date.now())/1e3))}let M={held:t=>t.getTags().filter(t=>t.toLowerCase().startsWith("rank:")).map(t=>t.slice(5).trim().toLowerCase()),name:t=>t}
export function setChatRankReader(t){M=t}export function holdsKitChatRank(t,e){if(!e.chatRanks?.length)return!0
const n=new Set(M.held(t))
return e.chatRanks.some(t=>n.has(t))}export function canClaim(t,e){if(e.rank&&b(t).id!==e.rank)return{ok:!1,error:`Requires rank "${e.rank}".`}
if(!holdsKitChatRank(t,e))return{ok:!1,error:`Requires the ${e.chatRanks.map(t=>M.name(t)??t).join(" / ")} chat rank.`}
if(e.oneTime&&r(t,`kitused_${e.name.toLowerCase()}`,!1))return{ok:!1,error:"You have already claimed this kit."}
const n=cooldownRemaining(t,e)
return n>0?{ok:!1,error:`On cooldown for ${K(n)}.`}:e.cost>0&&!m(t,e.cost)?{ok:!1,error:`Costs ${l(e.cost)}.`}:{ok:!0}}export function claimKit(t,e){const n=getKit(e)
if(!n)return{ok:!1,error:`No kit named "${e}".`}
const o=canClaim(t,n)
return o.ok?n.cost>0&&!u(t,n.cost)?{ok:!1,error:"Not enough money."}:(applyKit(t,n),n.cooldown>0&&i(t,`kitcd_${n.name.toLowerCase()}`,Date.now()+1e3*n.cooldown),n.oneTime&&i(t,`kitused_${n.name.toLowerCase()}`,!0),{ok:!0,kit:n}):o}export async function promptKitConfig(t,e){const n=await y(t,{title:"Kit Settings",fields:[{key:"cooldown",type:"text",label:"Cooldown seconds (0 = none)",value:String(e.cooldown)},{key:"cost",type:"text",label:"Cost (0 = free)",value:String(e.cost)},{key:"oneTime",type:"toggle",label:"One-time claim per player",value:e.oneTime},{key:"rank",type:"text",label:"Required rank id (blank = any)",value:e.rank??""},{key:"chatRanks",type:"text",label:"Chat rank ids that may claim it, comma-separated (blank = anyone)",value:(e.chatRanks??[]).join(", ")}]})
if(!n)return
const o=w(n.cooldown),r=x(n.cost)
if(!Number.isFinite(o)||!Number.isFinite(r))return void k(t,"Cooldown and cost must be numbers.")
const i=String(n.chatRanks??"").split(",").map(t=>t.trim()).filter(Boolean)
return{cooldown:o,cost:r,oneTime:n.oneTime,rank:n.rank.trim()||void 0,chatRanks:i}}export async function runKitCreate(t,e){if(getKit(e))return{ok:!1,error:`A kit named "${e}" already exists.`}
const n=captureFromPlayer(t),o=await promptKitConfig(t,{cooldown:0,cost:0,oneTime:!1,rank:""})
return o?(saveKit(e,n,o),{ok:!0}):{ok:!1,error:"Cancelled."}}const _=["duelstash"]
o.afterEvents.playerSpawn.subscribe(s("kits.starter",t=>{if(!t.initialSpawn)return
const e=t.player
if(r(e,"gotStarterKit",!1))return
if(i(e,"gotStarterKit",!0),_.some(t=>void 0!==r(e,t,void 0)))return
const n=getKit("starter")
n&&applyKit(e,n)}))
export function openKitsPlayerMenu(t,e){const n=listKits()
return h(t,{title:"Kits",body:n.length?"":"§7No kits are available.",buttons:n.map(e=>{const n=cooldownRemaining(t,e),o=n>0?` §7(${K(n)})`:e.cost>0?` §7(${l(e.cost)})`:""
return{text:e.name+o,run:()=>function(t,e){const n=claimKit(t,e)
n.ok?g(t,`You received the "${e}" kit!`):k(t,n.error)}(t,e.name)}}),back:e})}export const kitsPlayerMenu={text:"Kits",icon:"textures/blocks/chest_front",open:openKitsPlayerMenu}
let P,N
export function setKitBoxAdmin(t){P=t}export function setKitPresetsFlow(t){N=t}export function openKitsAdmin(t,e){const n=listKits(),o=()=>openKitsAdmin(t,e)
return h(t,{title:"Kits",body:(n.length?"":"§7No kits yet. Create one from your current inventory.\n")+'§7The kit named "starter" is given to new players and fills the Kit Boxes. Its tools are always wooden with Efficiency I + Unbreaking I, every item that can hold it gets Curse of Vanishing, and every item carries a "Starter Kit" lore line.',buttons:[{text:"§aCreate from my inventory",run:()=>async function(t,e){const n=await y(t,{title:"New Kit",fields:[{key:"name",type:"text",label:"Kit name"}]})
if(!n?.name)return openKitsAdmin(t,e)
const o=await runKitCreate(t,n.name)
return o.ok?g(t,`Kit "${n.name}" created from your inventory.`):k(t,o.error),openKitsAdmin(t,e)}(t,e)},N&&{text:"§bAdd Preset Kits",run:()=>d(t)?N(t,o):void 0},P&&{text:"Kit Boxes\n§7green shulker boxes",icon:"textures/blocks/shulker_top_green",run:()=>P(t,o)},...n.map(n=>({text:n.name,run:()=>q(t,n.name,e)}))],back:e})}function q(t,e,n){const o=getKit(e)
if(!o)return k(t,"That kit no longer exists."),openKitsAdmin(t,n)
const r=`§7Items: §f${o.items.length}\n§7Cooldown: §f${o.cooldown}s\n§7Cost: §f${l(o.cost)}\n§7One-time: §f${o.oneTime}\n§7Rank: §f${o.rank??"any"}\n§7Chat ranks: §f${o.chatRanks?.join(", ")??"anyone"}`
return h(t,{title:o.name,body:r,buttons:[{text:"Re-capture my inventory",run:()=>(saveKit(o.name,captureFromPlayer(t),o),g(t,"Kit items updated."),q(t,e,n))},{text:"Edit Settings",run:()=>async function(t,e,n){const o=getKit(e),r=await promptKitConfig(t,o)
return r&&(updateKitConfig(e,r),g(t,"Kit settings saved.")),q(t,e,n)}(t,e,n)},{text:"§cDelete",run:()=>(deleteKit(e),g(t,"Kit deleted."),openKitsAdmin(t,n))}],back:()=>openKitsAdmin(t,n)})}export const kitsAdminMenu={text:"Kits",icon:"textures/blocks/chest_front",open:openKitsAdmin}
export function forgetKitClaims(t){for(const e of t.getDynamicPropertyIds())(e.startsWith("sg:kitcd_")||e.startsWith("sg:kitused_"))&&t.setDynamicProperty(e,void 0)
i(t,"gotStarterKit",void 0)}