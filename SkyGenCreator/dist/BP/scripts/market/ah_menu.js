import{fmtMoney as e,getMoney as t}from"../core/money.js"
import{isAdmin as n,requireAdmin as i}from"../core/perm.js"
import{confirm as o,err as r,info as s,menu as a,modal as l,ok as u}from"../core/ui.js"
import{commas as c,parseAmount as m,roundMoney as f}from"../core/util.js"
import{adminRemove as d,buyNow as p,buyNowPrice as g,cancelListing as h,commissionOf as $,getListing as b,isAuction as y,listingsOf as x,minNextBid as w,placeBid as k,priceText as B,query as T,SORTS as C,timeText as v}from"./ah.js"
import{boxSummary as N,claimAll as S,claimItem as I,creditBoxMoney as L,peekBox as j}from"./box.js"
import{listingLimit as A,mcfg as E}from"./config.js"
import{CATEGORIES as _,categoryName as F,detailLines as M,itemLabel as P}from"./items.js"
let Y,D,H
export function setAdminOpener(e){Y=e}export function setSellOpeners(e,t){D=e,H=t}export const DEFAULT_VIEW=Object.freeze({sort:"newest",cat:"all",search:"",page:0})
export function openAuctionHouse(i,o){const r=()=>openAuctionHouse(i,o),s=E(),l=N(i.id),u=x(i.id).length,m=l.items||l.money?`§f${c(l.items)}§7 item(s), §a${e(l.money)}`:"§8empty"
return a(i,{title:"§lAuction House",body:(s.ahEnabled?"":"§cThe auction house is closed for new listings.\n")+`§7Balance: §a${e(t(i))}\n§7Your listings: §f${u}/${A(i)}\n§7Collection box: ${m}`,buttons:[{text:"Browse listings",icon:"textures/ui/magnifyingGlass",run:()=>openBrowse(i,DEFAULT_VIEW,r)},{text:"Sell item in hand",icon:"textures/items/gold_ingot",run:()=>D?.(i,r)},{text:`My listings (${u})`,icon:"textures/ui/book_edit_default",run:()=>H?.(i,r)},{text:"Collection box"+(l.items||l.money?" §a(!)":""),icon:"textures/blocks/chest_front",run:()=>openBox(i,r)},n(i)&&Y&&{text:"§cMarket admin",icon:"textures/ui/op",run:()=>Y(i,r)}],back:o})}function R(e,t){const n=e.seller===t.id?"§e(yours) ":""
return{text:`§f${P(e.item)}\n§r${n}${B(e)} §8${e.sellerName} ${v(e)}`}}export function openBrowse(e,t,n,i=!1){const o=T(t),r=o=>openBrowse(e,{...t,...o},n,i),s=C.findIndex(e=>e.id===t.sort),u=C[(s+1)%C.length],m=t.search?` §7Search: §f"${t.search}"`:""
return a(e,{title:i?"§lListings (admin)":"§lAuction House",body:`§7Page §f${o.page+1}/${o.pages}§7 - §f${c(o.total)}§7 listing(s)\n§7Sort: §f${C[Math.max(0,s)].name}§7  Category: §f${F(t.cat)}${m}`+(o.total?"":"\n\n§8Nothing here yet."),buttons:[...o.items.map(t=>({...R(t,e),run:()=>openListing(e,t.id,()=>r({page:o.page}))})),o.page+1<o.pages&&{text:"Next page »",run:()=>r({page:o.page+1})},o.page>0&&{text:"« Previous page",run:()=>r({page:o.page-1})},{text:`§8Sort: §f${u.name}`,run:()=>r({sort:u.id,page:0})},{text:"§8Filter by category",run:()=>async function(e,t,n){const i=await l(e,{title:"Category",fields:[{key:"cat",type:"dropdown",label:"Show",options:_.map(e=>e.name),value:Math.max(0,_.findIndex(e=>e.id===t.cat))}]})
return n(i?{cat:_[i.cat]?.id??"all",page:0}:{})}(e,t,r)},{text:"§8Search by name",run:()=>U(e,t,r)},t.search&&{text:"§8Clear search",run:()=>r({search:"",page:0})}],back:n})}async function U(e,t,n){const i=await l(e,{title:"Search",fields:[{key:"q",type:"text",label:"Item name, item id or seller",placeholder:"diamond",value:t.search}]})
return n(i?{search:i.q.slice(0,40),page:0}:{})}export function openSearch(e,t){return U(e,DEFAULT_VIEW,n=>openBrowse(e,{...DEFAULT_VIEW,...n},t))}function V(t,n){const i=[...M(t.item),""]
return i.push(`§7Category: §f${F(t.cat)}`),i.push(`§7Seller: §f${t.sellerName}${t.seller===n.id?" §e(you)":""}`),i.push(`§7Time left: §f${v(t)}`),y(t)?(i.push(t.bid?`§7Current bid: §a${e(t.bid)} §7by §f${t.bidderName} §8(${t.bids} bid(s))`:`§7Starting bid: §e${e(t.start)}`),i.push(`§7Next bid: at least §f${e(w(t))}`),t.buyNow&&i.push(`§7Buy now: §a${e(t.buyNow)}`)):i.push(`§7Price: §a${e(t.price)}`),t.seller===n.id&&i.push(`\n§8If it sells, ${E().commissionPct}% commission is taken from the price.`),i.join("\n")}export function openListing(s,c,f){const $=b(c)
if(!$)return r(s,"That listing is no longer available."),f?.()
const x=$.seller===s.id,B=g($),T=E()
return a(s,{title:y($)?"§lAuction":"§lListing",body:V($,s),buttons:[!x&&B>0&&{text:`§aBuy now\n§8${e(B)}`,run:()=>async function(n,i,s,a){const l=b(i)
if(!l)return r(n,"That listing is no longer available."),a?.()
const c=t(n)
if(await o(n,"Confirm purchase",`Buy §f${P(l.item)}§r from §f${l.sellerName}§r for §a${e(s)}§r?\n\n§7Your balance: §f${e(c)} §7-> §f${e(Math.max(0,c-s))}`,"Buy")){const t=p(n,i,s)
t.ok?"box"===t.where?u(n,`Bought ${P(t.listing.item)}§a! Your inventory is full, so it is in your collection box.`):u(n,`Bought ${P(t.listing.item)}§a for ${e(t.price)}.`):r(n,t.error)}return a?.()}(s,c,B,f)},!x&&y($)&&T.bidsEnabled&&{text:`§eBid\n§8at least ${e(w($))}`,run:()=>async function(t,n,i){const s=b(n)
if(!s)return r(t,"That listing is no longer available."),i?.()
const a=w(s),c=await l(t,{title:"Place a bid",fields:[{key:"bid",type:"text",label:`Your bid (at least ${e(a)}; 1.5k and 2m work too)`,placeholder:String(a),value:String(a)}]})
if(!c)return i?.()
const f=m(c.bid)
if(!Number.isFinite(f)||f<=0)return r(t,`"${c.bid}" is not an amount.`),i?.()
if(await o(t,"Confirm bid",`Bid §a${e(f)}§r on §f${P(s.item)}§r?\n\n§7The money is held now. If someone outbids you it is refunded; if you win, the item goes to your collection box.`,"Bid")){const i=k(t,n,f)
i.ok?u(t,`You are the highest bidder at ${e(i.bid)}.`):r(t,i.error)}return i?.()}(s,c,f)},x&&!($.bid>0)&&{text:"§cCancel listing",run:()=>async function(e,t,n){const i=b(t)
if(!i)return n?.()
if(await o(e,"Cancel listing",`Take down §f${P(i.item)}§r?\n\n§7The item goes to your collection box. The listing fee is not refunded.`,"Take down","Keep it")){const n=h(e,t)
n.ok?u(e,"Listing cancelled. The item is in your collection box."):r(e,n.error)}return n?.()}(s,c,f)},!x&&n(s)&&{text:"§cRemove (admin)",run:()=>async function(e,t,n){const s=b(t)
if(!s)return n?.()
if(await o(e,"Remove listing",`Remove §f${s.sellerName}§r's §f${P(s.item)}§r? The item goes to their collection box and any bid is refunded.`,"Remove")&&i(e)){const n=d(e,t)
n.ok?u(e,"Listing removed."):r(e,n.error)}return n?.()}(s,c,f)}],back:f})}export function openBox(t,n){const i=()=>openBox(t,n),o=j(t.id),l=o?.items??[],c=o?.money??0
return a(t,{title:"§lCollection box",body:l.length||c?`§7Money: §a${e(c)}\n§7Items: §f${l.length}\n\n§8Items stay here until you claim them.`:"§7Nothing waiting for you.",buttons:[c>0&&{text:`§aClaim ${e(c)}`,run:()=>function(t,n){const i=L(t)
return i>0&&u(t,`${e(i)} added to your balance.`),n()}(t,i)},l.length>0&&{text:"§aClaim everything",run:()=>function(t,n){const i=S(t)
return i.money&&u(t,`${e(i.money)} added to your balance.`),i.items&&u(t,`Claimed ${i.items} item stack(s).`),i.left&&s(t,`${i.left} item(s) are still waiting - make room in your inventory.`),n()}(t,i)},...l.slice(0,30).map(e=>({text:`§f${P(e.item)}\n§8${e.note}`,run:()=>function(e,t,n){const i=I(e,t)
return i.ok?i.left?s(e,`Took ${i.given}; ${i.left} did not fit and are still in the box.`):u(e,"Claimed."):r(e,i.error),n()}(t,e.id,i)}))],back:n})}export function termsText(t){const n=E(),i=Math.max(0,f(Number(n.listingFee)||0)||0),o=t?` (${e($(t))} at this price)`:""
return`§7Listing fee: §f${i?e(i):"free"}§7 (not refunded)\n§7Commission when it sells: §f${n.commissionPct}%${o}`}