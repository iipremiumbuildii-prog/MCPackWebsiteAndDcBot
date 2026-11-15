import{describeRewards as e}from"../core/rewards.js"
import{fmtMoney as o}from"../core/money.js"
import{menu as r}from"../core/ui.js"
import{requestTeleport as t}from"../world/warps.js"
import{afkIntervalSeconds as n,afkRewardsFor as i,afkSecondsIn as a,afkSecondsLeft as s,multText as m,unlockedTiers as l}from"./afk.js"
import{afkSession as p,toggleAfk as h}from"./afk_cmd.js"
import{luckyOdds as u,pctText as c,powerCfg as f,PRIZES as $,RARITIES as d}from"./afk_power.js"
import{destOf as y,whereText as w}from"./area.js"
import{eventSecondsLeft as b,isContested as g,scheduleActive as j}from"./hills.js"
import{afkCfg as k,captureSecondsOf as v,clock as x,kothCfg as K,listAfkZones as A,listHills as P,payoutSecondsOf as F}from"./store.js"
const H="textures/ui/permissions_op_crown"
function z(o){const r=o.holder?`§e${o.holder.name}`:"§7nobody",t=g(o)?" §c(contested)":""
return`§6${o.name}§7 at §f${w(o)}\n§7  King: ${r}${t}§7 · every §f${F(o)}s§7: ${e(o.rewards)}`}export function openKothPlayer(e,o){const n=P(),i=["event"!==K().mode?"§7King of the Hill is §aalways on§7.":j()?`§7A King of the Hill event is §alive§7 for §f${x(b())}§7 more.`:"§7King of the Hill runs as events - §enone is running right now§7. Watch chat for the next one.","§7Stand on a hill with no other player (teammates are fine) to capture it, then stay on it to be paid. Two players or teams on one hill = §ccontested§7: nobody is paid until one side is left. Players who have not moved their view for a while cannot capture.","",n.length?n.map(z).join("\n"):"§8There are no hills yet."].join("\n")
return r(e,{title:"King of the Hill",body:i,buttons:n.map(o=>({text:`Go to ${o.name}\n§8capture in ${v(o)}s`,icon:H,run:()=>t(e,y(o),o.name)})),back:o})}export function openAfkPlayer(b,g){const j=k(),v=A(),{level:K,mult:P,list:F}=i(b,j),H=s(b),z=j.tiers.filter(e=>e.rewards.length),R=new Set(l(K,j)),S=F.filter(e=>"money"===e?.type).reduce((e,o)=>e+(Number(o.amount)||0),0),_=[`§7Stand in an AFK zone for §f${x(n(j))}§7 (leaving resets the timer) to get: ${e(F)}`,`§7Your rebirth: §f${K}§7 - money ${m(P)}${S?` = §a${o(S)}§7 per reward`:""}. Higher rebirths get more.`]
z.length&&_.push(`§7Rebirth bonuses: ${z.map(o=>`${R.has(o)?"§a":"§7"}R${o.level}+: ${e(o.rewards)}`).join("§7; ")}`)
const G=f(j)
if(G.enabled){const e=u(b,j,G),r=e.ps
_.push("",`§ePower score: §f${r.score}§7/100 §7(rank ${r.parts.rank} + rebirth ${r.parts.rebirth} + gens ${r.parts.gens} + best gen ${r.parts.best})`,"§7Every reward also rolls a §elucky prize§7. Rank up, rebirth and better gens for better odds:",d.map((o,r)=>`${o.colour}${o.name} ${c(e.rarity[r])}`).join("§7, "),`§7Money prize now: §a${o(e.money)}§7 (from your gens' income) - key chances grow with it. Prizes: ${$.map(e=>`${d[e.rarity].colour}${e.name}`).join("§7, ")}`)}const M=a(b)
return void 0!==H&&_.push(`§bYou are AFK (${x(M??0)}): next reward in ${x(H)}.`),_.push("",v.length?v.map(e=>`§b${e.name}§7 at §f${w(e)}`).join("\n"):"§7There are no AFK zones yet."),r(b,{title:"AFK Rewards",body:_.join("\n"),buttons:[v.length&&{text:p(b)?.active?"Stop AFK\n§7back to where you were":"Go AFK\n§7same as /afk",icon:"textures/ui/timer",run:()=>{h(b)}},...v.map(e=>({text:`Go to ${e.name}`,icon:"textures/ui/timer",run:()=>t(b,y(e),e.name)}))],back:g})}export const kothPlayerMenu={text:"King of the Hill",icon:H,group:"pvp",open:openKothPlayer}
export const afkPlayerMenu={text:"AFK Rewards",icon:"textures/ui/timer",group:"economy",open:openAfkPlayer}
