import{addMoney as e,fmtMoney as a,getMoney as n,MAX_MONEY as t,setMoney as r,takeMoney as o}from"../core/money.js"
import{isAdmin as i}from"../core/perm.js"
import{playerChatRanks as s}from"../social/chatranks.js"
import{topOf as l}from"../core/stats.js"
import{command as m}from"../core/cmd.js"
import{flow as p,menu as y,ok as c}from"../core/ui.js"
import{parseAmount as u}from"../core/util.js"
import{settings as f}from"../core/settings.js"
function h(){const e=l("money",10)
return e.length?e.map((e,n)=>`§7${n+1}. §f${e.name} §8- §a${a(e.value)}`).join("\n"):"§7Nobody has any money yet."}m({name:"bal",description:"Show your balance, or another player's",params:[{name:"player",type:"player",optional:!0}]},(e,t)=>{const r=t?.[0]??e.player
if(!r)return e.fail("That player is not online.")
r===e.player?c(e.player,`Your balance: ${a(n(r))}`):e.reply(`${r.name}'s balance: ${a(n(r))}`)}),m({name:"pay",description:"Send money to another online player",params:[{name:"player",type:"player"},{name:"amount",type:"string"}]},(n,r,i)=>{const s=r[0]
if(!s)return n.fail("That player is not online.")
if(s===n.player)return n.fail("You cannot pay yourself.")
const l=u(i)
if(!Number.isFinite(l)||l<=0)return n.fail(`"${i}" is not a valid amount (e.g. 250, 12.50, 1.5k).`)
if(l>t)return n.fail("That is more money than the economy can count.")
if(!s.isValid)return n.fail("That player just left.")
if(!o(n.player,l))return n.fail("You do not have that much money.")
try{e(s,l,!1)}catch(a){return e(n.player,l,!1),console.warn(`[SkyGen] /pay refunded: ${a}`),n.fail("That player just left - your money was not taken.")}c(n.player,`You paid ${s.name} ${a(l)}.`),c(s,`${n.player.name} paid you ${a(l)}.`)}),m({name:"baltop",description:"Show the richest players"},e=>p(e.player,e=>y(e,{title:"Balance Top 10",body:h(),buttons:[]})))
const d=[{name:"action",type:"enum",values:["give","take","set","reset"]},{name:"player",type:"player"},{name:"amount",type:"string",optional:!0}]
export const MONEY_RANKS=["owner","admin"]
export function canUseMoney(e){return!!e&&(i(e)||s(e).some(e=>MONEY_RANKS.includes(String(e.id).toLowerCase())))}function $(i,s,l,m){if(1!==l?.length)return i.fail(l?.length?"Pick one player.":"Player not found (they must be online).")
const p=l[0]
if("reset"===s)return r(p,f().startingBalance),i.reply(`Reset ${p.name}'s balance to ${a(f().startingBalance)}.`)
const y=u(m)
return!Number.isFinite(y)||y<0?i.fail(`"${m}" is not a valid amount (e.g. 250, 12.50, 1.5k).`):y>t?i.fail(`The most the economy can count is ${a(t)}.`):p.isValid?("give"===s?e(p,y,!1):"set"===s?r(p,y):"take"!==s||o(p,y)||r(p,0),void i.reply(`${p.name}'s balance is now ${a(n(p))}.`)):i.fail("That player just left.")}m({name:"money",description:"Owner / Admin rank: give, take, set or reset a player's balance",visible:canUseMoney,params:d},(e,a,n,t)=>canUseMoney(e.player)?$(e,a,n,t):e.fail("Only players with the Owner or Admin rank can use /money.")),m({name:"eco",description:"Give, take, set or reset a player's balance",permission:"admin",console:!0,params:d},(e,a,n,t)=>$(e,a,n,t))
