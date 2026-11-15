import{world as e}from"@minecraft/server"
import{command as r}from"../core/cmd.js"
import{every as o,safe as t}from"../core/events.js"
import{registerModule as a}from"../core/modules.js"
import"./reset.js"
import{err as i,flow as n}from"../core/ui.js"
import{sweepListings as m}from"./ah.js"
import{openMarketAdmin as p}from"./ah_admin.js"
import{DEFAULT_VIEW as s,openAuctionHouse as l,openBox as c,openBrowse as u,openSearch as d,setAdminOpener as y}from"./ah_menu.js"
import{openMine as f,openSell as v}from"./ah_sell.js"
import{onJoin as h}from"./box.js"
import{openCoinflipMenu as j,startCoinflip as x,sweepFlips as b}from"./coinflip.js"
import{onTradeLeave as g,sweepTrades as w}from"./trade.js"
import{openTradeMenu as k,sendRequest as _}from"./trade_menu.js"
y(p),r({name:"ah",description:"Open the auction house (browse, sell the item in your hand, your listings, collection box)",params:[{name:"action",type:"enum",values:["browse","sell","mine","collect","search"],optional:!0}]},(e,r)=>n(e.player,e=>{switch(r){case"browse":return u(e,s,void 0)
case"sell":return v(e,void 0)
case"mine":return f(e,void 0)
case"collect":return c(e,void 0)
case"search":return d(e,void 0)
default:return l(e,void 0)}})),r({name:"coinflip",description:"Start a coinflip for an amount, or open the coinflip menu",params:[{name:"amount",type:"string",optional:!0}]},(e,r)=>void 0===r?n(e.player,e=>j(e,void 0)):x(e.player,r)),r({name:"trade",description:"Send (or accept) a trade request, or open your current trade",params:[{name:"player",type:"player",optional:!0}]},(e,r)=>{if(void 0===r)return n(e.player,e=>k(e,void 0))
const o=r[0]
return o?r.length>1?i(e.player,"Pick one player to trade with."):_(e.player,o):i(e.player,"That player is not online.")}),a({id:"market",init:function(){e.afterEvents.playerSpawn.subscribe(t("market.join",e=>{e.initialSpawn&&h(e.player)})),e.afterEvents.playerLeave.subscribe(t("market.leave",e=>g(e.playerId,e.playerName))),o(20,"market.sweep",()=>{m(),b(),w()})},adminMenu:{text:"Market",icon:"textures/items/emerald",open:p},playerMenu:[{text:"Auction House",icon:"textures/items/gold_ingot",group:"economy",open:l},{text:"Coinflip",icon:"textures/items/emerald",group:"economy",open:j},{text:"Trade",icon:"textures/items/emerald",group:"economy",open:k}]})
