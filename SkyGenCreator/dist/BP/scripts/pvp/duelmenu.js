import{world as e}from"@minecraft/server"
import{fmtMoney as o}from"../core/money.js"
import{topOf as n}from"../core/stats.js"
import{menu as t,modal as r}from"../core/ui.js"
import{commas as s}from"../core/util.js"
import{firstFreeArena as i,listArenas as l}from"./arenas.js"
import{pvp as u}from"./config.js"
import{challenge as a,duelRecord as c,inDuel as m,incomingRequest as d,openRequestForm as p}from"./duels.js"
import{isVanished as f}from"../staff/config.js"
export function openDuelsMenu(g,b){const x=u(),y=d(g.id),$=c(g),w=l().length,D=x.duelsEnabled?`§7Your record: §a${$.wins}W §7/ §c${$.losses}L\n§7Arenas: §f${w}§7 · ${i()?"§aone is free":"§call busy"}\n§7Max wager: §f${o(x.duelMaxWager)}`:"§cDuels are turned off on this server."
return t(g,{title:"Duels",body:D,buttons:[x.duelsEnabled&&{text:"§aChallenge a player",icon:"textures/items/iron_sword",run:()=>function(n,s){const i=e.getAllPlayers().filter(e=>e.id!==n.id&&!f(e))
return t(n,{title:"Challenge",body:i.length?"§7Pick someone to duel.":"§7Nobody else is online.",buttons:i.map(e=>({text:`${e.name}${m(e)?"\n§r§8already duelling":""}`,run:()=>async function(e,n,t){const s=await r(e,{title:`Duel ${n.name}`,fields:[{key:"wager",type:"text",label:`Wager §7(blank for none, max ${o(u().duelMaxWager)})`,placeholder:"0"}]})
return s?void a(e,n,s.wager):openDuelsMenu(e,t)}(n,e,s)})),back:()=>openDuelsMenu(n,s)})}(g,b)},y&&{text:`§ePending: ${y.fromName}\n§r§8tap to accept or deny`,icon:"textures/ui/confirm",run:e=>p(e,y)},{text:"Top duelists",icon:"textures/ui/permissions_op_crown",run:()=>function(e,o){const r=n("duelWins",10),i=r.length?r.map((e,o)=>`§7${o+1}. §f${e.name} §8- §a${s(e.value)}§7 wins`).join("\n"):"§7Nobody has won a duel yet."
return t(e,{title:"Top Duelists",body:i,buttons:[],back:()=>openDuelsMenu(e,o)})}(g,b)}],back:b})}export const duelsPlayerMenu={text:"Duels",icon:"textures/items/iron_sword",group:"pvp",open:openDuelsMenu}
