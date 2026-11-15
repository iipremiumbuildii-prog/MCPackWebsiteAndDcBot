import{system as e,world as t}from"@minecraft/server"
import{Store as n}from"../core/db.js"
import{onItemUseBefore as r,PRIORITY as o,safe as s}from"../core/events.js"
import{getModule as i}from"../core/modules.js"
import{isAdmin as a}from"../core/perm.js"
import{runRewardCommand as m}from"../core/rewards.js"
import{err as u,flow as c,menu as p}from"../core/ui.js"
import{getRank as d,listRanks as l,openRanks as f}from"../eco/ranks.js"
import{reportSale as g,sellContainer as k}from"../eco/sell.js"
import{openShop as x}from"../eco/shop.js"
import{openPlotsMenu as h}from"../plots/menu.js"
import{getWarp as v,openWarpsPlayerMenu as y,requestTeleport as E}from"../world/warps.js"
import{fill as M}from"./common.js"
import{openNickMenu as S}from"./nick.js"
import{openPrestige as I}from"./prestige.js"
export const MENU_LORE="§8#menu:"
export const BUTTON_TYPES=["command","menu","warp","screen","none"]
export const MAX_BUTTONS=24
export const SCREENS=[{id:"shop",name:"Shop",open:(e,t)=>x(e,t)},{id:"sellall",name:"Sell all",open:e=>function(e){const t=e.getComponent("minecraft:inventory")?.container
return t?g(e,k(e,t),t=>u(e,t)):u(e,"Your inventory could not be read.")}(e)},{id:"ranks",name:"Ranks",open:(e,t)=>f(e,t)},{id:"prestige",name:"Prestige",open:(e,t)=>I(e,t)},{id:"plots",name:"Plots",open:(e,t)=>h(e,t)},{id:"warps",name:"Warp list",open:(e,t)=>y(e,t)},{id:"nick",name:"Nickname",open:(e,t)=>S(e,t)},{id:"crates",name:"Crates",module:"crates"},{id:"quests",name:"Quests",module:"quests"},{id:"market",name:"Market",module:"market"}]
function b(e){const t=i(e)?.playerMenu
return Array.isArray(t)?t[0]:t}export function availableScreens(){return SCREENS.filter(e=>!e.module||b(e.module))}export function openScreen(e,t,n){const r=SCREENS.find(e=>e.id===t)
if(!r)return u(e,`That screen ("${t}") does not exist.`)
if(r.module){const t=b(r.module)
return t?t.open(e,n):u(e,`${r.name} is not installed on this server.`)}return r.open(e,n)}const j=new n("server_menus",()=>({menus:{}}))
export function menusData(){return j.data.menus}export function getCustomMenu(e){return j.data.menus[String(e??"").toLowerCase()]}export function saveMenus(){j.save()}export function rankName(e){return l().find(t=>t.id===e)?.name??e}export function meetsRank(e,t){if(!t||a(e))return!0
const n=l(),r=n.findIndex(e=>e.id===t)
return!(r<0)&&n.findIndex(t=>t.id===d(e).id)>=r}function C(e,t){const n=M(t.text||"Button",{player:e.name})
return meetsRank(e,t.rank)?n:`${n}\n§c(${rankName(t.rank)}§r§c rank)`}export function pressButton(e,t,n){if(!meetsRank(e,t.rank))return u(e,`That needs the ${rankName(t.rank)}§r§c rank or higher.`),n?.()
switch(t.msg&&e.sendMessage(M(t.msg,{player:e.name})),t.type){case"command":{const n=(t.commands??[]).filter(Boolean)
let r=0
for(const t of n)m(e,t)&&r++
return void(n.length&&!r&&u(e,"That button's command could not run - tell an admin."))}case"menu":return openCustomMenu(e,t.target,n)
case"warp":{const n=v(t.target)
return n?E(e,n,n.name??t.target):u(e,`The warp "${t.target}" does not exist any more.`)}case"screen":return openScreen(e,t.target,n)
default:return}}export function openCustomMenu(e,t,n){const r=getCustomMenu(t)
if(!r)return u(e,`There is no menu called "${t}".`)
const o=()=>openCustomMenu(e,r.id,n)
return p(e,{title:M(r.title||r.id,{player:e.name}),body:r.body?M(r.body,{player:e.name}):void 0,buttons:(r.buttons??[]).map(t=>({text:C(e,t),icon:t.icon||void 0,run:()=>pressButton(e,t,o)})),back:n})}export function customPlayerEntries(){return Object.values(j.data.menus).filter(e=>e.player).map(e=>({text:e.title||e.id,icon:e.icon||void 0,group:e.group||"server",custom:!0,open:(t,n)=>openCustomMenu(t,e.id,n)}))}export function menuIdOnItem(e){if(!e)return
const t=e.getLore().find(e=>e.startsWith(MENU_LORE))
return t?t.slice(8):void 0}function N(e){const t=e.getComponent("minecraft:inventory")?.container
return{container:t,slot:e.selectedSlotIndex,stack:t?.getItem(e.selectedSlotIndex)}}export function bindHeldItem(e,t){const{container:n,slot:r,stack:o}=N(e)
if(!o)return{ok:!1,error:"Hold the item that should open the menu."}
const s=o.getLore().filter(e=>!e.startsWith(MENU_LORE))
return s.length>=20?{ok:!1,error:"That item already has the most lore lines an item can carry."}:(s.push(`${MENU_LORE}${t}`),o.setLore(s),n.setItem(r,o),{ok:!0})}export function unbindHeldItem(e){const{container:t,slot:n,stack:r}=N(e)
return!(!r||!menuIdOnItem(r)||(r.setLore(r.getLore().filter(e=>!e.startsWith(MENU_LORE))),t.setItem(n,r),0))}function O(e){if("sg:openmenu"!==e.id)return
const n=[e.initiator,e.sourceEntity].find(e=>"minecraft:player"===e?.typeId)
if(!n)return
const r=t.getAllPlayers().find(e=>e.id===n.id)
r&&c(r,t=>openCustomMenu(t,e.message.trim(),void 0))}r(o.TOOLS+5,t=>{const n=menuIdOnItem(t.itemStack)
if(!n)return!1
t.cancel=!0
const r=t.source
return e.run(()=>c(r,e=>openCustomMenu(e,n,void 0))),!0},"server.menuItem")
export function initMenus(){e.afterEvents.scriptEventReceive.subscribe(s("server.scriptevent",O),{namespaces:["sg"]})}