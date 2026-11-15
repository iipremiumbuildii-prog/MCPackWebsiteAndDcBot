import{addResetPart as o}from"../core/reset.js"
import{dropPlayerFromAuctions as r}from"./ah.js"
import{clearBox as i}from"./box.js"
import{cancelFlip as d,flippingNow as e,openFlips as m,settleFlip as t}from"./coinflip.js"
import{onTradeLeave as s}from"./trade.js"
o({id:"market",label:"Market (listings, bids, flips)",order:40,world:o=>{r(o.id,o.name)
for(const r of m())r.pid===o.id&&d(void 0,r.id,!0)
for(const r of e())r.pid!==o.id&&r.joiner!==o.id||t(r.id)
s(o.id,o.name,"was reset")}}),o({id:"marketbox",label:"Market box (unclaimed)",order:45,world:o=>i(o.id)})
