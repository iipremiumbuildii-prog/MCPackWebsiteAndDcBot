import{Store as e}from"../core/db.js"
import{canAfford as t,fmtMoney as i,takeMoney as n,withMoneyReason as o}from"../core/money.js"
import{clamp as r,duration as s,floorMoney as a,roundMoney as d}from"../core/util.js"
import{flushBox as l,notify as u,oweItem as c,oweMoney as m,settle as b,giveOrBox as f}from"./box.js"
import{excludedReason as h,listingLimit as g,mcfg as p,now as w}from"./config.js"
import{categoryOf as y,creativeBlocked as N,inventoryOf as x,itemLabel as $,itemName as T,plain as v,sameItem as k,snap as L,storeUnsafeReason as S}from"./items.js"
const P={listed:0,sold:0,volume:0,commission:0,fees:0,expired:0,cancelled:0,removed:0,trades:0},A=new e("market_ah",()=>({seq:0,listings:{},stats:{...P}}))
export const PER_PAGE=8
export const SORTS=[{id:"newest",name:"Newest"},{id:"cheapest",name:"Cheapest"},{id:"ending",name:"Ending soon"}]
function M(){return A.data.stats??={...P}}export function bumpStat(e,t=1){M()[e]=(M()[e]??0)+t,A.save()}export function flushAh(){A.flush()}function j(){A.flush(),l()}const B=e=>({ok:!1,error:e}),Y=(e,t,i)=>o(i,()=>n(e,t))
export function getListing(e){return A.data.listings[e]}export function allListings(){return Object.values(A.data.listings)}export function listingsOf(e){return allListings().filter(t=>t.seller===e)}export function isAuction(e){return"auction"===e.type}export function secondsLeft(e){return Math.max(0,Math.ceil((e.ends-w())/1e3))}export function currentPrice(e){return isAuction(e)?e.bid||e.start:e.price}export function buyNowPrice(e){return isAuction(e)?e.buyNow||0:e.price}export function minNextBid(e){if(!e.bid)return e.start
const t=p(),i=Math.ceil(e.bid*(Number(t.minBidStepPct)||0)-1e-6)/100,n=Math.max(.01,d(Number(t.minBidStep)||0)||0,i)
return d(e.bid+n)}export function commissionOf(e){const t=r(Number(p().commissionPct)||0,0,100)
return a(e*t/100)}export function priceText(e){if(!isAuction(e))return`§a${i(e.price)}`
const t=e.bid?`§a${i(e.bid)} bid`:`§e${i(e.start)} start`
return e.buyNow?`${t} §8/ §a${i(e.buyNow)} now`:t}export function timeText(e){const t=secondsLeft(e)
return t>0?s(t):"ending"}export function query({sort:e="newest",cat:t="all",search:i="",page:n=0}={}){let o=allListings()
t&&"all"!==t&&(o=o.filter(e=>e.cat===t))
const s=v(i).trim().toLowerCase()
s&&(o=o.filter(e=>`${v(T(e.item))} ${e.item.typeId} ${e.sellerName}`.toLowerCase().includes(s))),"cheapest"===e?o.sort((e,t)=>currentPrice(e)-currentPrice(t)||e.created-t.created):"ending"===e?o.sort((e,t)=>e.ends-t.ends):o.sort((e,t)=>t.created-e.created)
const a=Math.max(1,Math.ceil(o.length/8)),d=r(Math.floor(n)||0,0,a-1)
return{items:o.slice(8*d,8*(d+1)),page:d,pages:a,total:o.length}}export function marketStats(){const e=allListings()
return{...P,...M(),active:e.length,auctions:e.filter(isAuction).length,escrow:e.reduce((e,t)=>e+(t.bid||0),0),sellers:new Set(e.map(e=>e.seller)).size}}function C(e,t){return p().ahEnabled?N(e)?"Switch to survival to sell items.":t?h(t)??S(t):"Hold the item you want to sell in your hand.":"The auction house is closed."}export function prepareSale(e){const t=x(e),i=e.selectedSlotIndex,n=t?.getItem(i),o=C(e,n)
return o?B(o):{ok:!0,slot:i,snap:L(n),cat:y(n)}}export function checkDraft(e){const t=p(),n=Math.floor(Number(e.amount))
if(!(n>=1&&n<=e.snap.amount))return B(`Choose an amount between 1 and ${e.snap.amount}.`)
const o=e=>Number.isFinite(e)&&e>=t.minPrice&&e<=t.maxPrice,r=`between ${i(t.minPrice)} and ${i(t.maxPrice)}`
if("auction"===e.type){if(!t.bidsEnabled)return B("Auctions are turned off on this server.")
if(!o(e.start))return B(`The starting bid must be ${r}.`)
if(e.buyNow&&(!o(e.buyNow)||e.buyNow<=e.start))return B(`The buy-now price must be above the starting bid and ${r}.`)}else if(!o(e.price))return B(`The price must be ${r}.`)
const s=Math.floor(Number(e.hours))
return s>=1&&s<=720?{ok:!0,amount:n,hours:s}:B("Choose how long the listing runs.")}export function createListing(e,n){const o=p(),r=checkDraft(n)
if(!r.ok)return r
const s=g(e),a=listingsOf(e.id).length
if(a>=s)return B(`You already have ${a} of your ${s} listings. Cancel one or wait for it to sell.`)
if(allListings().length>=o.maxTotalListings)return B("The auction house is full right now. Try again later.")
const l=Math.max(0,d(Number(o.listingFee)||0)||0)
if(l>0&&!t(e,l))return B(`Listing costs ${i(l)}.`)
const u=x(e),c=u?.getItem(n.slot)
if(!c||!k(L(c),n.snap))return B("The item in that slot changed while the menu was open, so nothing was listed.")
const m=C(e,c)
if(m)return B(m)
if(l>0&&!Y(e,l,"auction house fee"))return B(`Listing costs ${i(l)}.`)
const b=c.amount-r.amount
if(b>0){const e=c.clone()
e.amount=b,u.setItem(n.slot,e)}else u.setItem(n.slot,void 0)
A.data.seq=(A.data.seq??0)+1
const f=`a${A.data.seq.toString(36)}`,h="auction"===n.type,y={id:f,seller:e.id,sellerName:e.name,item:{...n.snap,amount:r.amount},cat:n.cat??"other",type:h?"auction":"fixed",price:h?0:d(n.price),start:h?d(n.start):0,buyNow:h&&n.buyNow?d(n.buyNow):0,bid:0,bids:0,created:w(),ends:w()+36e5*r.hours}
return A.data.listings[f]=y,M().listed++,M().fees+=l,A.flush(),{ok:!0,listing:y,fee:l}}function E(e,t){const i=getListing(t)
return i?i.seller===e.id?B("You cannot buy or bid on your own listing."):w()>=i.ends?B("That listing has just ended."):N(e)?B("Switch to survival to use the auction house."):{ok:!0,listing:i}:B("Too late - that listing was just sold or taken down.")}export function buyNow(e,t,n){const o=E(e,t)
if(!o.ok)return o
const r=o.listing,s=buyNowPrice(r)
if(!s)return B("That auction has no buy-now price.")
if(void 0!==n&&s!==n)return B("The price changed. Have another look before buying.")
if(!Y(e,s,"auction house purchase"))return B(`You need ${i(s)} to buy that.`)
delete A.data.listings[t]
const a=commissionOf(s),l=$(r.item)
m(r.seller,r.sellerName,d(s-a),!0),u(r.seller,r.sellerName,`${e.name} bought your §f${l}§7 for §a${i(s)}§7 (you got §a${i(s-a)}§7 after commission).`),r.bid>0&&r.bidder&&(m(r.bidder,r.bidderName,r.bid,!1),u(r.bidder,r.bidderName,`${l}§7 was bought outright - your ${i(r.bid)} bid was refunded.`))
const c=M()
return c.sold++,c.volume+=s,c.commission+=a,j(),b(r.seller),r.bidder&&b(r.bidder),{ok:!0,listing:r,price:s,where:f(e,r.item,`Bought from ${r.sellerName}`)}}export function placeBid(e,t,n){const o=p()
if(!o.bidsEnabled)return B("Bidding is turned off on this server.")
const r=E(e,t)
if(!r.ok)return r
const s=r.listing
if(!isAuction(s))return B("That listing is not an auction.")
const a=d(Number(n))
if(!Number.isFinite(a)||a<=0)return B("Enter a bid.")
const c=minNextBid(s)
if(a<c)return B(`The lowest bid you can make is ${i(c)}.`)
if(s.buyNow&&a>=s.buyNow)return B(`That is the buy-now price or more - use Buy now (${i(s.buyNow)}) instead.`)
if(a>o.maxPrice)return B(`Bids are capped at ${i(o.maxPrice)}.`)
const f=s.bidder===e.id,h=f?d(a-s.bid):a
if(!Y(e,h,"auction house bid"))return B(`You need ${i(h)} to bid that.`)
const g=!f&&s.bid>0?{pid:s.bidder,name:s.bidderName,amount:s.bid}:void 0
s.bid=a,s.bidder=e.id,s.bidderName=e.name,s.bids=(s.bids??0)+1
const y=1e3*Math.max(0,Number(o.antiSnipeSeconds)||0)
return y>0&&s.ends-w()<y&&(s.ends=w()+y),g&&(m(g.pid,g.name,g.amount,!1),u(g.pid,g.name,`You were outbid on §f${$(s.item)}§7 (${i(a)}). Your ${i(g.amount)} bid was refunded.`)),j(),g&&b(g.pid),u(s.seller,s.sellerName,`${e.name} bid §a${i(a)}§7 on your §f${$(s.item)}§7.`),l(),{ok:!0,listing:s,bid:a,cost:h}}function I(e,t){delete A.data.listings[e.id],c(e.seller,e.sellerName,e.item,t),e.bid>0&&e.bidder&&(m(e.bidder,e.bidderName,e.bid,!1),u(e.bidder,e.bidderName,`The auction for §f${$(e.item)}§7 was taken down - your ${i(e.bid)} bid was refunded.`))}export function cancelListing(e,t){const i=getListing(t)
return i?i.seller!==e.id?B("That is not your listing."):i.bid>0?B("Someone has already bid, so this auction can no longer be cancelled."):(I(i,"Cancelled listing"),M().cancelled++,j(),{ok:!0,listing:i}):B("That listing is already gone.")}export function adminRemove(e,t){const i=getListing(t)
return i?(I(i,"Removed by an admin"),M().removed++,j(),u(i.seller,i.sellerName,`An admin took down your §f${$(i.item)}§7 listing. The item is in your collection box.`),l(),i.bidder&&b(i.bidder),{ok:!0,listing:i}):B("That listing is already gone.")}export function dropPlayerFromAuctions(e,t){const i={listings:0,bids:0},n=new Set
for(const o of allListings())o.seller===e?(I(o,"Taken down: player reset"),M().removed++,o.bidder&&n.add(o.bidder),i.listings++):o.bidder===e&&o.bid>0&&(m(e,t??o.bidderName,o.bid,!1),u(o.seller,o.sellerName,`The top bid on your §f${$(o.item)}§7 was withdrawn (an admin reset that player).`),o.bid=0,delete o.bidder,delete o.bidderName,n.add(e),i.bids++)
if(!i.listings&&!i.bids)return i
j()
for(const e of n)b(e)
return i}export function sweepListings(){const e=w(),t=allListings().filter(t=>e>=t.ends)
if(!t.length)return 0
const n=new Set
for(const e of t){const t=$(e.item)
if(isAuction(e)&&e.bid>0&&e.bidder){delete A.data.listings[e.id]
const o=commissionOf(e.bid)
c(e.bidder,e.bidderName,e.item,`Won from ${e.sellerName}`),m(e.seller,e.sellerName,d(e.bid-o),!0),u(e.bidder,e.bidderName,`You won §f${t}§7 for §a${i(e.bid)}§7! Claim it from your collection box (/ah collect).`),u(e.seller,e.sellerName,`Your auction for §f${t}§7 sold to ${e.bidderName} for §a${i(e.bid)}§7 (you got §a${i(e.bid-o)}§7).`)
const r=M()
r.sold++,r.volume+=e.bid,r.commission+=o,n.add(e.seller)}else delete A.data.listings[e.id],c(e.seller,e.sellerName,e.item,"Expired listing"),u(e.seller,e.sellerName,`Your listing of §f${t}§7 expired. It is in your collection box (/ah collect).`),M().expired++}j()
for(const e of n)b(e)
return t.length}