import{Store as t}from"../core/db.js"
import{fmtMoney as e}from"../core/money.js"
import{menu as o}from"../core/ui.js"
import{roundMoney as n}from"../core/util.js"
const a=new t("casino_stats",()=>({tot:{p:0,w:0,o:0},pl:{}})),s=t=>Number.isFinite(Number(t))?Number(t):0
export function recordRound(t,e,o,i){const r=a.data
r.pl??={},r.tot??={p:0,w:0,o:0}
const p=r.pl[t.id]??={n:t.name,p:0,v:0,w:0,o:0,b:0}
p.n=t.name,p.p=s(p.p)+1,p.w=n(s(p.w)+o),p.o=n(s(p.o)+i),i>o&&(p.v=s(p.v)+1,i>s(p.b)&&(p.b=i,p.bg=String(e),p.bx=o>0?Math.round(i/o*100)/100:0)),r.tot.p=s(r.tot.p)+1,r.tot.w=n(s(r.tot.w)+o),r.tot.o=n(s(r.tot.o)+i),a.save()}export function playerStats(t){const e=function(t){const e=a.data.pl?.[t]
return e&&"object"==typeof e?e:void 0}(t)??{},o=s(e.w),i=s(e.o)
return{name:e.n,played:s(e.p),won:s(e.v),wagered:o,paid:i,net:n(i-o),biggest:s(e.b),biggestGame:e.bg,biggestX:s(e.bx)}}export function topWinners(t=10){return Object.keys(a.data.pl??{}).map(t=>({id:t,...playerStats(t)})).filter(t=>t.net>0).sort((t,e)=>e.net-t.net).slice(0,t)}export function biggestWins(t=5){return Object.keys(a.data.pl??{}).map(t=>({id:t,...playerStats(t)})).filter(t=>t.biggest>0).sort((t,e)=>e.biggest-t.biggest).slice(0,t)}export function casinoTotals(){const t=a.data.tot??{},e=s(t.w),o=s(t.o)
return{played:s(t.p),wagered:e,paid:o,house:n(e-o)}}export function dropPlayerStats(t){return!!a.data.pl?.[t]&&(delete a.data.pl[t],a.save(),!0)}export function clearAllStats(){a.data={tot:{p:0,w:0,o:0},pl:{}}}const i=t=>t>=0?`§a+${e(t)}`:`§c-${e(-t)}`
export function openMyStats(t,n,a){const s=playerStats(t.id),r=s.played?[`§7Rounds played: §f${s.played}§7 (won §f${s.won}§7, ${Math.round(s.won/s.played*100)}%)`,`§7Wagered: §f${e(s.wagered)}`,`§7Paid out to you: §f${e(s.paid)}`,`§7Net: ${i(s.net)}`,s.biggest>0?`§7Biggest win: §a${e(s.biggest)}§7 on §f${s.biggestGame}§7 (${s.biggestX}x)`:"§7Biggest win: §fnone yet"]:["§7You have not played any casino games yet."]
if(n?.length){r.push("","§lRecent rounds§r")
for(const t of n){const o=t.payout>0?`§a${e(t.payout)}`:"§clost"
r.push(`§f${t.game}§7: ${e(t.bet)} -> ${o}${t.detail?` §7(${t.detail})`:""}`)}}return o(t,{title:"My Casino Stats",body:r.join("\n"),buttons:[],back:a})}export function openTopWinners(t,n){const a=topWinners(),s=biggestWins(),r=a.length?a.map((t,e)=>`§e#${e+1} §f${t.name??"?"} ${i(t.net)} §7(${t.played} rounds)`):["§7Nobody is ahead of the house yet."]
return s.length&&(r.push("","§lBiggest single wins§r"),s.forEach((t,o)=>r.push(`§e#${o+1} §f${t.name??"?"} §a${e(t.biggest)}§7 on ${t.biggestGame} (${t.biggestX}x)`))),r.push("","§7Ranked by net winnings: paid out minus wagered."),o(t,{title:"Top Winners",body:r.join("\n"),buttons:[],back:n})}