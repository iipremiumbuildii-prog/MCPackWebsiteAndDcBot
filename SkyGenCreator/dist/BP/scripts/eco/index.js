import{registerModule as e}from"../core/modules.js"
import"./reset.js"
import{fmtMoney as t,getMoney as n,MAX_MONEY as o}from"../core/money.js"
import{settings as r,setSetting as i}from"../core/settings.js"
import{isAdmin as s,requireAdmin as c}from"../core/perm.js"
import{clip as a,err as l,menu as m,modal as p,ok as u}from"../core/ui.js"
import{moneyNum as y,parseAmount as d}from"../core/util.js"
import{getRank as f,initRanks as b,openRankAdmin as g,openRankup as x}from"./ranks.js"
import{reportSale as h,sellContainer as j,sellMultiplier as w}from"./sell.js"
import{getBoosterSeconds as k}from"./boosters.js"
import{migrateShopV2 as v,openShop as S}from"./shop.js"
import{openShopAdmin as _}from"./shop_admin.js"
import{listPrices as M,migrateDroppedPrices as O,migrateEconomyV2 as G,setPrice as $}from"./prices.js"
import{openGenShop as P}from"./genshop.js"
import"./balance.js"
function B(){const e=M()
return e.length?e.map(e=>`§f${e.id.replace("minecraft:","")} §8- §a${t(e.price)}`).join("\n"):"§7Nothing is priced yet."}const E=["write","two-way","off"],F=["Write balances to the objective (safe)","Two-way: outside score edits change balances","Off: do not touch the objective"]
e({id:"eco",init(){b()
const e=G()
e&&console.warn(`[SkyGen] economy v2: ${e} sell prices moved to the new gen ladder.`)
const t=O()
t&&console.warn(`[SkyGen] economy: ${t} unobtainable items no longer sell.`),v()},adminMenu:[{id:"eco.prices",text:"Sell Prices\n§8what gen items sell for",icon:"textures/items/emerald",open:function e(t,n){return s(t)?m(t,{title:"Prices",body:B()+"\n\n§7Tip: hold an item and run §f/setprice <price>§7 to add or change one fast.",buttons:M().map(r=>({text:a(r.id.replace("minecraft:","")),run:()=>async function(e,t,n){const r=M().find(e=>e.id===t)?.price??0,i=await p(e,{title:t.replace("minecraft:",""),fields:[{key:"price",type:"text",label:"Price (0 removes)",value:String(r)}]})
if(!i)return n()
if(!c(e))return
const s=d(i.price)
return!Number.isFinite(s)||s<0||s>o?l(e,"Price must be a number (cents allowed: 0.05, 12.40)."):($(t,s),u(e,"Price saved."),n())}(t,r.id,()=>e(t,n))})),back:n}):l(t,"Admins only.")}},{id:"eco.shop",text:"Shop Editor\n§8categories, block prices",icon:"textures/ui/icon_recipe_item",open:_},{id:"eco.ranks",text:"Rank Ladder\n§8/rankup ranks",icon:"textures/ui/permissions_op_crown",open:g},{id:"eco.settings",text:"Economy Settings\n§8currency, start money",icon:"textures/ui/settings_glyph_color_2x",open:async function(e,t){const n=r(),s=await p(e,{title:"Economy Settings",fields:[{key:"currency",type:"text",label:"Currency symbol",value:n.currency},{key:"startingBalance",type:"text",label:"Starting balance for new players",value:String(n.startingBalance)},{key:"sellOnlyGenItems",type:"toggle",label:"Only items from generators can be sold\n§7On (recommended): only generator-tagged items sell, so shop blocks cannot be resold for profit.",value:n.sellOnlyGenItems},{key:"moneyMirror",type:"dropdown",label:"Money scoreboard objective\n§7Two-way lets command blocks pay players, but resetting the objective then wipes every balance.",options:F,value:Math.max(0,E.indexOf(n.moneyMirror))}]})
if(!s)return t()
if(!c(e))return
const a=d(s.startingBalance)
return!Number.isFinite(a)||a<0||a>o?l(e,"Starting balance must be a number."):(s.currency&&i("currency",s.currency),i("startingBalance",a),i("sellOnlyGenItems",!!s.sellOnlyGenItems),i("moneyMirror",E[s.moneyMirror]??"write"),u(e,"Economy settings saved."),t())}}],playerMenu:[{text:"Gen Shop",icon:"textures/items/egg",group:"economy",open:P},{text:"Shop",icon:"textures/items/emerald",open:S},{text:"Sell All",icon:"textures/items/iron_pickaxe",open:(e,t)=>{const n=e.getComponent("minecraft:inventory")?.container
return n?(h(e,j(e,n),t=>l(e,t)),t?.()):(l(e,"No inventory found."),t?.())}},{text:"Rank Up",icon:"textures/ui/permissions_op_crown",open:(e,t)=>x(e,t)}],hud(e){const t=k(e),o=f(e),r=w(e)
return{money:(i=n(e),y(i)),rank:o.name,multiplier:r.toFixed(2),booster:t>0?`${r.toFixed(2)}x (${Math.ceil(t/60)}m)`:"none"}
var i}})
