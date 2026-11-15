import{system as t,world as e}from"@minecraft/server"
import{Store as n}from"../core/db.js"
import{onInteractBefore as o,PRIORITY as r,safe as i}from"../core/events.js"
import{isGenItem as a}from"../core/genitem.js"
import{isAdmin as s,requireAdmin as c}from"../core/perm.js"
import{clip as u,err as m,flow as l,formBusy as f,info as h,menu as d,modal as p,ok as x}from"../core/ui.js"
import{floorVec as b,posKey as g,prettyId as k,vecStr as y}from"../core/util.js"
import{isGenEgg as v}from"../gens/eggs.js"
import{inDuel as K}from"../pvp/duels.js"
import{inCombat as w}from"./combat.js"
import{buildItem as B,getKit as $,setKitBoxAdmin as I,starterSnap as S}from"./kits.js"
import{CATEGORIES as j,categoryById as A,categoryOf as T,DEFAULT_STARTER as O,iconOf as _,STARTER as E}from"./kit_rules.js"
import{getGlobalBuild as L,regionAt as M}from"./regions.js"
export const KIT_BOX_ID="minecraft:green_shulker_box"
export const UNSTACKABLE_MAX=36
const C=r.TOOLS-.5,F="You cannot use the Starter Kit in combat or a duel.",N="Your inventory is full.",D=/^§8#/,V=new n("kitboxes",()=>({}))
function z(t,e){return V.data[g(t,b(e))]}export function setKitBoxMark(t,e,n){const o=g(t,b(e))
void 0===n?delete V.data[o]:V.data[o]=!!n,V.save()}export function isKitBox(t,e,n){const o=z(e,n)
if(!0===o||!1===o)return o
const r=M(e,n)
return!function(t){return!!t&&String(t.name).startsWith("plot_")&&t.owners.length>0}(r)&&!function(t,e){return e?!!e.owners.includes(t.id)||!1!==e.flags.build:L()}(t,r)}export function boxKit(){const t=$(E)
return t?{kit:t,builtIn:!1}:{kit:O,builtIn:!0}}function W(t){if(v(t))return"gen egg"
if(String(t.typeId).startsWith("sg:"))return"pack item"
if(a(t))return"generator item"
let e=[]
try{e=t.getLore()}catch{e=[]}return e.some(t=>t.startsWith("§8#key:"))?"crate key":e.some(t=>D.test(t))?"tagged item":""}function X(t){const e=(t.enchants??[]).map(t=>`${t.id}:${t.level}`).sort()
return JSON.stringify([t.typeId,t.nameTag??"",t.lore??[],e])}const Y={vanishing:"Curse of Vanishing",binding:"Curse of Binding"},H=t=>String(t).replace(/^minecraft:/,""),P=t=>String(t).replace(/§./g,"")
function R(){const{kit:t}=boxKit(),e=new Map,n=new Set
for(const o of[...Object.values(t.armor??{}),...t.items??[]]){if(!o?.typeId)continue
const t=S({...o,amount:1}),r=B(t)
if(!r)continue
const i=t.nameTag||k(t.typeId),a=W(r)
if(a){n.add(`${P(i)} (${a})`)
continue}const s=X(t)
if(e.has(s))continue
const c=T(t.typeId,r),u=r.maxAmount>1
e.set(s,{key:s,snap:t,name:i,category:c,icon:_(t.typeId,c),enchanted:(t.enchants??[]).some(t=>!Y[H(t.id)]),stackable:u,max:u?Math.min(64,r.maxAmount):36})}return{entries:[...e.values()],leftOut:[...n]}}export function boxEntries(){return R().entries}export function boxLeftOut(){return R().leftOut}const U=["","I","II","III","IV","V"],G=t=>w(t)||K(t)
function J(t,e){if(!t)return!1
if(t.emptySlotsCount>0)return!0
if(!e.stackable)return!1
const n=B({...e.snap,amount:1})
if(!n)return!1
for(let e=0;e<t.size;e++){const o=t.getItem(e)
if(o&&o.amount<o.maxAmount&&o.isStackableWith(n))return!0}return!1}export function claimFromBox(t,e,n){if(G(t))return{ok:!1,error:F}
const o=boxEntries().find(t=>t.key===e)
if(!o)return{ok:!1,error:"That item is no longer in the Starter Kit."}
const r=t.getComponent("minecraft:inventory")?.container
if(!J(r,o))return{ok:!1,error:N}
const i=Math.max(1,Math.min(o.max,Math.floor(Number(n))||1)),a=o.stackable?i:1
let s=0
for(;s<i;){const t=B({...o.snap,amount:a})
if(!t)break
const e=r.addItem(t)
if(s+=a-(e?.amount??0),e)break}return s?{ok:!0,entry:o,given:s,wanted:i}:{ok:!1,error:"That item could not be made. Tell an admin."}}export function openKitBox(t){const{builtIn:e}=boxKit(),{entries:n,leftOut:o}=R(),r=function(t){return j.map(e=>({cat:e,entries:t.filter(t=>t.category===e.id)})).filter(t=>t.entries.length)}(n),i=s(t)
if(!r.length&&!i)return void h(t,"The Starter Kit is empty right now.")
const a=["§7Free starter gear. Pick a category, then an item and how many you want.","§7Starter Kit items vanish if you drop them or die."]
return i&&(a.push("","§eAdmins: sneak + use the box with an empty hand to open the box itself (in survival only where the zone allows containers)."),a.push(e?'§eThese are the built-in items. Save a kit named "starter" (Admin > Rewards & Events > Kits) to change them.':'§eThese are the items of the kit named "starter" (Admin > Rewards & Events > Kits).'),o.length&&a.push(`§eLeft out of the box (only the first-join kit gives them): §f${o.join(", ")}`)),d(t,{title:"Starter Kit",body:a.join("\n"),buttons:r.map(e=>({text:`${e.cat.name}\n§7${e.entries.length} item${1===e.entries.length?"":"s"}`,icon:e.cat.icon,run:()=>q(t,e.cat.id)})),closeText:"Close"})}function q(t,e){const n=boxEntries().filter(t=>t.category===e),o=()=>openKitBox(t)
return n.length?d(t,{title:`Starter Kit: ${A(e).name}`,body:"§7Tap an item to choose how many.",buttons:n.map(n=>({text:`${u(n.name)}\n${n.enchanted?"§dEnchanted":"§7Free"}`,icon:n.icon,run:()=>async function(t,e,n){if(G(t))return void m(t,F)
if(!J(t.getComponent("minecraft:inventory")?.container,e))return m(t,N),q(t,n)
const o=(e.snap.enchants??[]).map(t=>Y[H(t.id)]??`${k(H(t.id))} ${U[t.level]??t.level}`).join(", "),r=await p(t,{title:"How many?",fields:[{key:"n",type:"slider",label:`§f${e.name}${o?`\n§d${o}`:""}\n§7How many do you want?`,min:1,max:e.max,value:1}],submit:"Get"})
return r&&function(t,e){if(!e.ok)return m(t,e.error)
const n=`${e.given}x ${e.entry.name}`
x(t,e.given<e.wanted?`You got ${n} from the Starter Kit - all that fit (you asked for ${e.wanted}).`:`You got ${n} from the Starter Kit.`)}(t,claimFromBox(t,e.key,r.n)),q(t,n)}(t,n,e)})),back:o}):o()}function Q(t){const e=g(t.dimension,b(t.location))
e in V.data&&(delete V.data[e],V.save())}o(C,e=>{const n=e.block
if(n.typeId!==KIT_BOX_ID)return!1
const o=e.player
return!(!isKitBox(o,n.dimension,n.location)||o.isSneaking&&s(o)||(e.cancel=!0,e.isFirstEvent&&(t.run(i("kitbox.open",()=>{o.isValid&&(G(o)?m(o,F):f(o)||l(o,t=>openKitBox(t)))})),0)))},"kitbox.interact"),e.afterEvents.playerBreakBlock.subscribe(i("kitbox.broken",t=>Q(t.block))),e.afterEvents.playerPlaceBlock.subscribe(i("kitbox.placed",t=>Q(t.block)))
const Z="§7Using a green shulker box opens the Starter Kit menu wherever the player cannot build: spawn, protected zones, free plot spaces. On a plot someone holds it stays that plot's box.\n§7Admins sneak + use a Kit Box with an empty hand to open the box itself (in survival only where the zone allows containers)."
function tt(){const t=boxLeftOut()
return t.length?`\n§eLeft out of the boxes (only the first-join kit gives them): §f${t.join(", ")}`:""}export function openKitBoxAdmin(t,e){let n
try{n=t.getBlockFromViewDirection({maxDistance:8})?.block}catch{n=void 0}const o=Object.keys(V.data).length
if(n?.typeId!==KIT_BOX_ID)return d(t,{title:"Kit Boxes",body:`${Z}${tt()}\n\n§eLook at a green shulker box (at most 8 blocks away), then open this again to change that one box.\n§7Boxes set by hand: §f${o}`,buttons:[],back:e})
const r=n.dimension,i=b(n.location),a=z(r,i),s=!0===a?"Always a Kit Box":!1===a?"Never a Kit Box":"Automatic (a Kit Box where the player cannot build)",u=(n,o)=>()=>{if(c(t))return setKitBoxMark(r,i,n),x(t,`The green shulker box at ${y(i)} is now: ${o}.`),openKitBoxAdmin(t,e)}
return d(t,{title:"Kit Boxes",body:`${Z}${tt()}\n\n§7This box: §f${y(i)}\n§7Now: §f${s}`,buttons:[!0!==a&&{text:"Always a Kit Box",icon:"textures/blocks/shulker_top_green",run:u(!0,"always a Kit Box")},!1!==a&&{text:"Never a Kit Box",icon:"textures/blocks/chest_front",run:u(!1,"never a Kit Box")},void 0!==a&&{text:"Automatic",run:u(void 0,"automatic")}],back:e})}I(openKitBoxAdmin)
