import{fmtMoney as e}from"../core/money.js"
import{err as t,menu as n,modal as o,ok as u}from"../core/ui.js"
import{parseAmount as i}from"../core/util.js"
import{openCombatBasic as s,openPvpExtrasAdmin as l}from"../world/combat.js"
import{openArenasAdmin as a}from"./arenas.js"
import{openBountyAdmin as r}from"./bounties.js"
import{pvp as d,setPvp as m}from"./config.js"
export function openPvpAdmin(t,o){const u=d(),i=()=>openPvpAdmin(t,o)
return n(t,{title:"PvP & Combat",body:`§7Duels: §f${u.duelsEnabled?"on":"off"}§7 · max wager §f${e(u.duelMaxWager)}\n§7Bounties: §f${u.bountiesEnabled?"on":"off"}§7 · minimum §f${e(u.bountyMinimum)}§7 · tax §f${u.bountyTaxPercent}%`,buttons:[{text:"Combat Rules\n§8kill money, combat tag",icon:"textures/items/iron_sword",run:()=>s(t,i)},{text:"PvP Extras\n§8steal, cooldowns",icon:"textures/items/apple_golden",run:()=>l(t,i)},{text:"Duel Arenas",icon:"textures/ui/icon_recipe_equipment",run:()=>a(t,i)},{text:"Duel Settings",icon:"textures/ui/settings_glyph_color_2x",run:()=>b(t,i)},{text:"Bounty Settings",icon:"textures/ui/settings_glyph_color_2x",run:()=>c(t,i)},{text:"Clear a Bounty",icon:"textures/ui/cancel",run:()=>r(t,i)}],back:o})}async function b(e,n){const s=d(),l=await o(e,{title:"Duel Settings",fields:[{key:"duelsEnabled",type:"toggle",label:"Duels enabled",value:s.duelsEnabled},{key:"duelMaxWager",type:"text",label:"Largest wager (e.g. 1m)",value:String(s.duelMaxWager)},{key:"duelCountdownSeconds",type:"slider",label:"Countdown before FIGHT (seconds)",min:1,max:15,value:s.duelCountdownSeconds},{key:"duelRequestSeconds",type:"slider",label:"Request expires after (seconds)",min:5,max:120,step:5,value:s.duelRequestSeconds},{key:"duelTimeLimitSeconds",type:"slider",label:"Duel time limit (seconds)",min:30,max:900,step:30,value:s.duelTimeLimitSeconds}]})
if(!l)return n()
const a=i(l.duelMaxWager)
return!Number.isFinite(a)||a<0?(t(e,"Largest wager must be a number."),b(e,n)):(m("duelsEnabled",l.duelsEnabled),m("duelMaxWager",a),m("duelCountdownSeconds",l.duelCountdownSeconds),m("duelRequestSeconds",l.duelRequestSeconds),m("duelTimeLimitSeconds",l.duelTimeLimitSeconds),u(e,"Duel settings saved."),n())}async function c(e,n){const s=d(),l=await o(e,{title:"Bounty Settings",fields:[{key:"bountiesEnabled",type:"toggle",label:"Bounties enabled",value:s.bountiesEnabled},{key:"bountyMinimum",type:"text",label:"Smallest bounty a player may place",value:String(s.bountyMinimum)},{key:"bountyTaxPercent",type:"slider",label:"Tax kept from a payout (%)",min:0,max:100,value:s.bountyTaxPercent}]})
if(!l)return n()
const a=i(l.bountyMinimum)
return!Number.isFinite(a)||a<=0?(t(e,"The smallest bounty must be a positive number."),c(e,n)):(m("bountiesEnabled",l.bountiesEnabled),m("bountyMinimum",a),m("bountyTaxPercent",l.bountyTaxPercent),u(e,"Bounty settings saved."),n())}export const pvpAdminMenu={id:"pvp",text:"PvP & Combat\n§8duels, bounties, rules",icon:"textures/items/iron_sword",open:openPvpAdmin}
