import{ItemStack as t,ItemTypes as e,PlayerPermissionLevel as r}from"@minecraft/server"
import{keepItems as o}from"../anticheat/items_permit.js"
import{addMoney as n,fmtMoney as a,withMoneyReason as i}from"../core/money.js"
import{commas as m,prettyId as s}from"../core/util.js"
import{makeKey as c}from"../crates/keys.js"
import{giveChatRank as p,rankDisplay as u}from"../social/chatranks.js"
import{spawnKeptItem as f}from"../world/vanish_items.js"
import{plain as h}from"./protocol.js"
export function itemExists(t){try{return!!e.get(t)}catch{return!1}}export function giveStackKept(t,e){const r=t.getComponent("minecraft:inventory")?.container,o=r?r.addItem(e):e
return o?(f(t.dimension,o,t.location),o.amount):0}export function giveKeysKept(t,e,r){let o=Math.max(0,Math.floor(Number(r)||0)),n=0
for(;o>0;){const r=c(e,o)
o-=r.amount,n+=giveStackKept(t,r)}return n}export function giveItemTo(e,{item:r,amount:n,name:a,lore:i}){if(!itemExists(r))return{ok:!1,detail:`"${r}" is not an item in this game`}
let c
try{c=Math.max(1,new t(r,1).maxAmount)}catch(t){return{ok:!1,detail:`"${r}" cannot be given: ${t?.message??t}`}}o(e,[r])
let p=n,u=0
for(;p>0;){const o=new t(r,Math.min(c,p))
if(p-=o.amount,a&&(o.nameTag=a),i?.length)try{o.setLore(i)}catch{}u+=giveStackKept(e,o)}return{ok:!0,what:`${m(n)}x ${a?h(a):s(r)}`,dropped:u}}export function giveMoneyTo(t,e){return i("discord",()=>n(t,e,!1)),{ok:!0,what:a(e)}}export function giveRankTo(t,e,o){const n=p(t,e,function(t){return{id:"discord",name:`Discord (${h(t)||"staff"})`,playerPermissionLevel:r.Operator,hasTag:()=>!0}}(o))
return n.ok?{ok:!0,what:`the ${h(u(n.rank))} rank`}:/already has/.test(n.error??"")?{ok:!0,what:`the ${h(e)} rank (already had it)`}:{ok:!1,detail:h(n.error??"the rank could not be given")}}