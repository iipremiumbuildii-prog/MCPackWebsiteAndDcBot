import{fmtMoney as t}from"../core/money.js"
import{confirm as e,err as o,menu as n,modal as r,ok as i}from"../core/ui.js"
import{parseAmount as a}from"../core/util.js"
import{checkDraft as s,createListing as u,listingsOf as l,prepareSale as m,priceText as c,timeText as p}from"./ah.js"
import{openListing as y,setSellOpeners as d,termsText as f}from"./ah_menu.js"
import{defaultDurationIndex as b,durationChoices as h,mcfg as $}from"./config.js"
import{detailLines as w,itemLabel as k}from"./items.js"
const x=t=>t%24==0?`${t/24} day${24===t?"":"s"}`:`${t} hour${1===t?"":"s"}`
export async function openSell(l,c){const p=m(l)
if(!p.ok)return o(l,p.error),c?.()
const y=$(),d=p.snap,g=await n(l,{title:"§lSell",body:`§7From hotbar slot §f${p.slot+1}§7:\n${w(d).join("\n")}\n\n${f(0)}\n\n§8Name, lore, enchantments and durability are kept exactly. The stack must stay in that slot until you confirm.`,buttons:[{text:"§aFixed price\n§8the first buyer takes it",mode:"fixed"},y.bidsEnabled&&{text:"§eAuction\n§8highest bid wins",mode:"auction"}],back:c})
return g?.mode?async function(n,l,m,c){const p=l.snap,y=h(),d="auction"===m,$=await r(n,{title:d?"Start an auction":"Sell for a fixed price",fields:[p.amount>1&&{key:"amount",type:"slider",label:`How many (you hold ${p.amount})`,min:1,max:p.amount,value:p.amount},!d&&{key:"price",type:"text",label:"Price for all of them (500, 1.5k, 2m...)",placeholder:"500"},d&&{key:"start",type:"text",label:"Starting bid",placeholder:"100"},d&&{key:"buyNow",type:"text",label:"Buy-now price (optional)",placeholder:"leave empty for none"},{key:"hours",type:"dropdown",label:"Listing runs for",options:y.map(x),value:b()}],submit:"Next"})
if(!$)return c?.()
const w={slot:l.slot,snap:p,cat:l.cat,type:m,amount:p.amount>1?$.amount:1,price:d?0:a($.price),start:d?a($.start):0,buyNow:d&&$.buyNow?a($.buyNow):0,hours:y[$.hours]??y[y.length-1]}
if(d&&$.buyNow&&!Number.isFinite(w.buyNow))return o(n,`"${$.buyNow}" is not an amount.`),c?.()
const g=s(w)
if(!g.ok)return o(n,g.error),c?.()
const N={...p,amount:g.amount},j=d?w.start:w.price,S=d?`§7Starting bid: §e${t(w.start)}${w.buyNow?`\n§7Buy now: §a${t(w.buyNow)}`:""}`:`§7Price: §a${t(w.price)}`
if(!await e(n,"Confirm listing",`List §f${k(N)}§r for ${x(w.hours)}?\n\n${S}\n${f(j)}\n\n§8The items leave your inventory now. Unsold items come back through your collection box.`,"List it"))return c?.()
const v=u(n,w)
return v.ok?i(n,`Listed ${k(v.listing.item)}§a${v.fee?` (fee ${t(v.fee)})`:""}.`):o(n,v.error),c?.()}(l,p,g.mode,c):void 0}export function openMine(t,e){const o=()=>openMine(t,e),r=l(t.id).sort((t,e)=>e.created-t.created)
return n(t,{title:"§lMy listings",body:r.length?"§7Tap a listing to see it or take it down.":"§7You have nothing for sale. Hold an item and use Sell.",buttons:r.map(e=>({text:`§f${k(e.item)}\n§r${c(e)} §8${p(e)}`,run:()=>y(t,e.id,o)})),back:e})}d(openSell,openMine)
