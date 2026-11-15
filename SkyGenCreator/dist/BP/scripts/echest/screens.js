import{casinoTitle as t}from"../casino/look.js"
import{fmtMoney as e,getMoney as o}from"../core/money.js"
import{err as r,menu as n,ok as s}from"../core/ui.js"
import{buySlot as c}from"./buy.js"
import{echestCfg as i,nextSlot as u,slotPrice as l,unlockedCount as a}from"./config.js"
import{SLOTS as f}from"./ids.js"
export const LOCK_ICON="textures/items/locked_slot"
export const BUY_ICON="textures/blocks/concrete_lime"
export const CANCEL_ICON="textures/blocks/concrete_red"
export const GRID_TITLE="BUY ENDER CHEST SLOT?"
export function gridTile(t){const e=t%9
return e<=3?"buy":4===e?"lock":"cancel"}function d(){try{return t("grid9",GRID_TITLE)}catch{return GRID_TITLE}}export async function askBuy(t,r,s,c=200){for(let i=0;i<5;i++){const i=await n(t,{title:d(),body:[`§fEnder chest slot §e${r}§f of ${f}`,`§fPrice: §a${e(s)}`,`§7You have ${e(o(t))}`,"§aGreen = Buy   §cRed = Cancel"].join("\n"),buttons:Array.from({length:f},(t,e)=>{const o=gridTile(e)
return{text:"",icon:"buy"===o?BUY_ICON:"lock"===o?LOCK_ICON:CANCEL_ICON,kind:o}}),wait:c})
if(!i)return!1
if("lock"!==i.kind)return"buy"===i.kind
c=200}return!1}export async function confirmAndBuy(t,o,n,i){if(!await askBuy(t,o,n,i))return!1
const u=c(t,o,n)
return u.ok?(s(t,`Ender chest slot ${o} unlocked for ${e(n)}. You have ${o}/${f} slots.`),!0):(r(t,u.reason),!1)}export const ECHEST_BUTTONS={buy:(t,o)=>`§2Buy Slot ${t}\n§8${e(o)}`,prices:"Price List\n§8every slot's price"}
export function openEchest(t,r){const s=i(),c=()=>openEchest(t,r)
if(!s.enabled)return n(t,{title:"Ender Chest Slots",body:"§7Every ender chest slot is open on this server - there is nothing to buy.",buttons:[],back:r,closeText:r?void 0:"Close"})
const d=a(t,s),y=u(t,s),p=[`§fUnlocked: §e${d}/${f}§f ender chest slots`,y?`§fNext: slot §e${y.slot}§f for §a${e(y.price)}`:"§aYou have every slot!",`§7Your cash: ${e(o(t))}`,"","§7Locked slots show a red lock in your ender chest. Click one to buy the next slot there too.","§7Slots unlock in order, and each costs more than the last."].join("\n")
return n(t,{title:"Ender Chest Slots",body:p,buttons:[y&&{text:ECHEST_BUTTONS.buy(y.slot,y.price),icon:LOCK_ICON,run:async()=>(await confirmAndBuy(t,y.slot,y.price),c())},{text:ECHEST_BUTTONS.prices,icon:"textures/items/paper",run:()=>function(t,o){const r=i(),s=a(t,r),c=[]
for(let t=r.start+1;t<=f;t++)c.push(`${t<=s?"§a":"§f"}Slot ${t}: ${e(l(t,r))}${t<=s?" §7(yours)":""}`)
return n(t,{title:"Ender Chest Prices",body:c.join("\n")||"§7Every slot is free.",buttons:[],back:o})}(t,c)}],back:r,closeText:r?void 0:"Close"})}