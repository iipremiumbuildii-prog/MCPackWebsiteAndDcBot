import{fmtMoney as o,getMoney as t}from"../core/money.js"
import{err as e,info as n,menu as r,sound as s}from"../core/ui.js"
import{floorMoney as i,roundMoney as a}from"../core/util.js"
import{activeGame as d,askBet as l,chipMoney as u,casinoCfg as p,checkBet as c,now as f,refundBet as $,registerGame as b,replayButtons as y,rngInt as h,roundOf as m,rtpOf as x,saveActive as w,settle as k,takeBet as P}from"./core.js"
import{casinoTitle as D}from"./look.js"
const O="craps"
export const WAYS={4:3,5:4,6:5,8:5,9:4,10:3}
export const PASS_WIN=244/495
export const DONT_WIN=949/1980
export const DONT_PUSH=1/36
export const ODDS_MAX=3
export const SIDES={pass:"Pass Line",dont:"Don't Pass"}
export function lineMult(o,t){return"dont"===o?(t-DONT_PUSH)/DONT_WIN:t/PASS_WIN}export function oddsMult(o,t,e){const n=WAYS[t]
return n?"dont"===o?e*(n+6)/6:e*(n+6)/n:0}export function throwDice(){return[1+h(6),1+h(6)]}export function judge(o,t,e){const n="dont"!==o
return t?e===t?n?"win":"lose":7===e?n?"lose":"win":"roll":7===e||11===e?n?"win":"lose":2===e||3===e?n?"lose":"win":12===e?n?"lose":"push":"point"}export function applyRoll(o,t){const e=t[0]+t[1],n=judge(o.side,o.point,e),r={...o,n:(o.n??0)+1,rolls:[...o.rolls??[],t].slice(-12)}
return"point"===n&&(r.point=e),{state:r,outcome:n,total:e,dice:t}}export function payoutOf(o,t){const e=o.odds>0?o.odds:0
if("push"===t)return{line:o.bet,odds:e,total:a(o.bet+e)}
if("win"!==t)return{line:0,odds:0,total:0}
const n=i(o.bet*lineMult(o.side,o.rtp)),r=e?i(e*oddsMult(o.side,o.point,o.rtp)):0
return{line:n,odds:r,total:a(n+r)}}export function storyOf(o,t,e){return"push"===e?"12 on the come-out, a push":o?7===t?`seven out on ${o}`:`point ${o} hit`:7===t||11===t?`${t} on the come-out`:`craps ${t}`}function S(o){return!!o&&"object"==typeof o&&!!SIDES[o.side]&&o.bet>0&&o.rtp>0&&(0===o.point||!!WAYS[o.point])&&Array.isArray(o.rolls)}const M=(o,t,e)=>`${"dont"===o.side?"Don't":"Pass"}${o.odds>0?" +odds":""}: ${storyOf(o.point,t,e)}`
export function startRound(o,t,e){if(!SIDES[t])return{ok:!1,error:"Pick Pass Line or Don't Pass."}
if(void 0!==d(o,O))return{ok:!1,error:"Finish your Craps round first."}
m(o,O)&&$(o,O)
const n=P(o,O,e)
if(!n.ok)return{ok:!1,error:n.error}
const r={v:1,t0:f(),side:t,bet:n.amount,odds:0,point:0,rtp:x(O),n:0,rolls:[]}
return w(o,O,r)?{ok:!0,state:r}:($(o,O),{ok:!1,error:"Your Craps round could not be saved, so your bet was refunded."})}export function oddsOpen(o){return S(o)&&!!o.point&&!(o.odds>0)&&oddsMult(o.side,o.point,o.rtp)>1}export function oddsChoices(o,t){if(!oddsOpen(t))return[]
const e=[]
for(let n=1;n<=3;n++){const r=a(t.bet*n)
c(o,O,r,!0)||e.push({k:n,amount:r,pays:i(r*oddsMult(t.side,t.point,t.rtp))})}return e}export function placeOdds(t,e,n){const r=d(t,O)
if(!S(r)||void 0!==n&&r.t0!==n)return{ok:!1,error:"That Craps round is already over."}
if(!r.point)return{ok:!1,error:"Odds go on once the point is set."}
if(r.odds>0)return{ok:!1,error:"Your odds bet is already on."}
if(!oddsOpen(r))return{ok:!1,error:"Odds are not offered at this table's payouts."}
const s=a(Number(e)),i=a(3*r.bet)
if(!(s>0)||s>i)return{ok:!1,error:`Odds can be up to 3x your bet (${o(i)}).`}
const l=P(t,O,s)
return l.ok?(r.odds=l.amount,w(t,O,r),{ok:!0,state:r}):{ok:!1,error:l.error}}export function rollRound(o,t){const e=d(o,O)
if(!S(e)||void 0!==t&&e.t0!==t)return{ok:!1,error:"That Craps round is already over."}
const n=applyRoll(e,throwDice())
if("point"===n.outcome||"roll"===n.outcome)return w(o,O,n.state),{ok:!0,...n,done:!1}
const r=payoutOf(n.state,n.outcome),s=k(o,O,a(e.bet+e.odds),r.total,M(n.state,n.total,n.outcome))
return{ok:s.ok,error:s.error,...n,done:!0,pay:r,res:s}}const v=o=>Math.floor(1e3*o+1e-6)/1e3+"x",C=o=>o[0]+o[1],g=o=>`§f[${o[0]}] [${o[1]}]§7 = §e${C(o)}`,j=o=>o?void 0:"Close",R=D("table","§lCraps")
function T(o){return o.point?"pass"===o.side?`roll a ${o.point} again before a 7 to win.`:`a 7 before another ${o.point} wins.`:"pass"===o.side?"7 or 11 wins; 2, 3 or 12 loses; any other total is the point.":"2 or 3 wins; 7 or 11 loses; 12 is a push; any other total is the point."}function I(e,n,s){const i=x(O),a=()=>I(e,n)
return r(e,{title:R,body:[s&&`§c${s}`,"§7How to play: §fbet Pass Line or Don't Pass, then roll two dice. How to play has the full rules.",`§7Balance: §a${o(t(e))}`,`§7Wins pay: §fPass Line ${v(lineMult("pass",i))}§7, §fDon't Pass ${v(lineMult("dont",i))}`].filter(Boolean).join("\n"),buttons:[{text:`§lPass Line§r\n§7wins pay ${v(lineMult("pass",i))}`,icon:"textures/items/bone",run:()=>L(e,"pass",n)},{text:`§lDon't Pass§r\n§7wins pay ${v(lineMult("dont",i))}`,icon:"textures/blocks/bone_block_side",run:()=>L(e,"dont",n)},{text:"How to play\n§7rules and payouts",icon:"textures/items/paper",run:()=>A(e,a)}],back:n,closeText:j(n)})}async function L(o,t,e,n){if(void 0!==d(o,O))return _(o,e)
const r=`§7How to play: §f${SIDES[t]} - ${T({side:t,point:0})}`,s=n??await l(o,O,()=>I(o,e),void 0,{how:r})
if(void 0===s)return
const i=startRound(o,t,s)
return i.ok?_(o,e):I(o,e,i.error)}function _(e,i,l){const c=d(e,O)
if(!S(c))return I(e,i)
const f=lineMult(c.side,c.rtp),$=c.point?oddsMult(c.side,c.point,c.rtp):0,b=payoutOf(c,"win").total,h=c.rolls[c.rolls.length-1],m="pass"===c.side?`a ${c.point} before a 7`:`a 7 before a ${c.point}`,x=oddsChoices(e,c).length>0
return r(e,{title:R,body:[l&&`§c${l}`,c.point?`§7Point: §e§l${c.point}§r   §7need §f${m}`:"§7Next: §f§lthe come-out roll§r",h&&`§7Last roll: §l${g(h)}§r`,c.rolls.length>1&&`§7Rolls: §f${c.rolls.map(C).join(", ")}`,"",`§7Bet: §f${SIDES[c.side]} §a${o(c.bet)}${c.odds>0?`§7 + odds §a${o(c.odds)}`:""}`,`§7Multiplier: §f${v(f)}${c.odds>0?`§7, odds §f${v($)}`:""}`,`§7Potential payout: §a${o(b)}`,`§7How to play: §f${T(c)}`,`§7You can close this: the round waits for you (${p().timeoutMin} min, then it is rolled out).`].filter(o=>void 0!==o&&!1!==o&&null!==o).join("\n"),buttons:[{text:"§l§aRoll the dice§r\n§7"+(c.point?`need ${m}`:"the come-out roll"),icon:"textures/ui/refresh",run:()=>function(e,i,d){const l=rollRound(e,d)
if(!l.dice)return n(e,"That Craps round was already finished."),I(e,i)
if(!l.done)return s(e,"random.click"),_(e,i)
const u=l.res?.bet??0
return s(e,l.pay.total>u?"random.levelup":"push"===l.outcome?"random.pop":"note.bass"),function(e,n,s){const i=s.state,d=s.res?.bet??a(i.bet+i.odds),l=s.pay.total,u=storyOf(i.point,s.total,s.outcome),p="win"===s.outcome?`§a§l${u} - you win!`:"push"===s.outcome?`§e§l${u}: your bet is back.`:`§c§l${u} - you lose.`
return r(e,{title:R,body:[`§7Roll: §l${g(s.dice)}§r`,p.replace(/^((?:§.)+)(.)/,(o,t,e)=>t+e.toUpperCase()),"",`§7Bet: §f${SIDES[i.side]} ${o(i.bet)}${i.odds>0?` + odds ${o(i.odds)}`:""}`,l>d?`§7Paid: §a${o(l)} §7(+${o(a(l-d))})`:l>0?`§7Returned: §f${o(l)}`:`§7Lost: §c${o(d)}`,i.rolls.length>1&&`§7Rolls: §f${i.rolls.map(C).join(", ")}`,`§7Balance: §a${o(t(e))}`,"§7How to play: §fPlay again keeps the side and the bet; Other side switches Pass and Don't."].filter(o=>void 0!==o&&!1!==o).join("\n"),buttons:[...y(e,n,i.bet,()=>L(e,i.side,n,i.bet),()=>L(e,i.side,n),`${SIDES[i.side]} ${o(i.bet)}`),{text:"Other side\n§7Pass or Don't Pass",icon:"textures/items/bone",run:()=>I(e,n)}]})}(e,i,l)}(e,i,c.t0)},x&&{text:`§lAdd odds§r\n§7up to 3x, pays ${v($)}`,icon:"textures/ui/color_plus",run:()=>function(e,n,s){const i=d(e,O),a=()=>_(e,n)
if(!S(i)||i.t0!==s||!i.point||i.odds>0)return a()
const l="pass"===i.side?`a ${i.point} before a 7`:`a 7 before a ${i.point}`,p=oddsChoices(e,i)
return r(e,{title:D("grid3","§lCraps - Odds"),body:[`§7How to play: §fodds ride with your ${SIDES[i.side]} bet and win with it (${l}).`,`§7Odds pay §f${v(oddsMult(i.side,i.point,i.rtp))}§7 (the true odds x RTP).`,`§7Your bet: §f${o(i.bet)}§7, point §e${i.point}`,`§7Balance: §a${o(t(e))}`,!p.length&&"§cYou cannot add odds right now."].filter(Boolean).join("\n"),buttons:p.map(o=>({text:`§l${o.k}x odds: ${u(o.amount)}§r\n§7pays ${u(o.pays)}`,icon:"textures/ui/color_plus",run:()=>{const t=placeOdds(e,o.amount,s)
return _(e,n,t.ok?void 0:t.error)}})),back:a})}(e,i,c.t0)},{text:"How to play\n§7rules and payouts",icon:"textures/items/paper",run:()=>A(e,()=>_(e,i))}],back:i,closeText:j(i)})}function A(o,t){const e=x(O),n=o=>`§7${o} or ${14-o}: §fPass ${v(oddsMult("pass",o,e))}§7, §fDon't ${v(oddsMult("dont",o,e))}`
return r(o,{title:D("table","§lCraps rules"),body:["§7Two dice are rolled; only their total counts. Every bet is in-game money.","§fPass Line: §7the first roll (the come-out) wins on 7 or 11 and loses on 2, 3 or 12. Any other total becomes the point: keep rolling - the point again wins, a 7 loses.","§fDon't Pass: §7the opposite. 2 or 3 wins, 7 or 11 loses, 12 is a push (your bet comes back). Once the point is set, a 7 wins and the point loses.","§fOdds: §7once the point is set you can add 1x - 3x your bet. They win or lose with your line bet and pay the true odds x RTP:",n(4),n(5),n(6),`§fLine wins pay: §7Pass Line ${v(lineMult("pass",e))}, Don't Pass ${v(lineMult("dont",e))} (your bet included; RTP ${Math.round(1e3*e)/10}%).`,`§7Your round is saved: close the form and come back any time. Left for ${p().timeoutMin} minutes, it is rolled out for you.`].join("\n"),buttons:[],back:t})}b({id:O,name:"Craps",icon:"textures/items/bone",blurb:"pass or don't pass",open:function(t,n){const r=d(t,O)
if(void 0===r)return I(t,n)
if(!S(r)){const r=$(t,O)
return e(t,`Your Craps round could not be read, so your ${o(r)} bet was refunded.`),I(t,n)}return _(t,n)},resolve:function(t,e,r){if(!S(e))return
let s=e
for(let e=0;e<1e3;e++){const e=applyRoll(s,throwDice())
if(s=e.state,"point"===e.outcome||"roll"===e.outcome)continue
const i=payoutOf(s,e.outcome),a=k(t,O,r.bet,i.total,M(s,e.total,e.outcome))
if(a.ok){const r=i.total>0?`paid ${o(i.total)}`:`lost ${o(a.bet)}`
n(t,`Craps: ${s.n} roll(s), ${storyOf(s.point,e.total,e.outcome)} - ${r}.`)}return a}}})
