import{command as t}from"../core/cmd.js"
import{flow as e,menu as o}from"../core/ui.js"
import{getStat as n,topOf as s}from"../core/stats.js"
import{commas as r,duration as a,moneyNum as i}from"../core/util.js"
import{settings as l}from"../core/settings.js"
function m(t){const e=e=>n(t,e),o=e("kills"),s=e("deaths"),m=s>0?(o/s).toFixed(2):String(o)
return[`§7Kills §f${r(o)}  §7Deaths §f${r(s)}  §7KDR §f${m}`,`§7Streak §f${r(e("streak"))}  §7Best §f${r(e("bestStreak"))}`,`§7Boss Kills §f${r(e("bosskills"))}`,`§7Mined §f${r(e("mined"))}  §7Sold §f${r(e("sold"))}`,`§7Earned §f${l().currency}${i(e("earned"))}`,`§7Playtime §f${a(e("playtime"))}`].join("\n")}function p(t,e,n){return o(t,{title:`${e.name}'s Stats`,body:m(e),buttons:[],back:n})}function f(t,e){const o=s(t,10)
return o.length?o.map((t,o)=>`§7${o+1}. §f${t.name} §8- §a${e(t.value)}`).join("\n"):"§7No data yet."}const u={money:{title:"Top Balances",format:t=>`${l().currency}${i(t)}`},kills:{title:"Top Kills",format:t=>r(t)},bosskills:{title:"Top Boss Kills",format:t=>r(t)},mined:{title:"Top Mined",format:t=>r(t)},playtime:{title:"Top Playtime",format:a}}
function c(t,e,n){const s=u[e]
return o(t,{title:s.title,body:f(e,s.format),buttons:[],back:n})}export function openStatsAndTop(t,e){return o(t,{title:"Stats & Top",buttons:[{text:"My Stats",run:()=>p(t,t,e)},{text:"Top Balances",run:()=>c(t,"money",e)},{text:"Top Kills",run:()=>c(t,"kills",e)},{text:"Top Boss Kills",run:()=>c(t,"bosskills",e)},{text:"Top Mined",run:()=>c(t,"mined",e)},{text:"Top Playtime",run:()=>c(t,"playtime",e)}],back:e})}t({name:"stats",description:"Show your stats, or another player's",params:[{name:"player",type:"player",optional:!0}]},(t,o)=>{const n=o?.[0]??t.player
if(!n)return t.fail("That player is not online.")
e(t.player,t=>p(t,n))}),t({name:"top",description:"Show a leaderboard",params:[{name:"key",type:"enum",values:["money","kills","bosskills","mined","playtime"]}]},(t,o)=>e(t.player,t=>c(t,o)))
