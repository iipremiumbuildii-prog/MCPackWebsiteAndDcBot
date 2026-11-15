import{fmtMoney as t,getMoney as e}from"../core/money.js"
import{err as r,menu as o,sound as n}from"../core/ui.js"
import{compact as i,floorMoney as a}from"../core/util.js"
import{activeGame as s,askBet as c,chipMoney as u,gameClosed as l,now as d,refundBet as f,registerGame as h,replayButtons as m,rngInt as p,roundOf as $,rtpOf as g,saveActive as x,settle as k,takeBet as b}from"./core.js"
import{casinoTitle as w}from"./look.js"
export const HILO_ID="hilo"
const S="hilo"
export const RANKS=13
export const CARDS=52
export const MAX_MULT=1e6
const v=["A","2","3","4","5","6","7","8","9","10","J","Q","K"],y=["S","H","D","C"],O=["Spades","Hearts","Diamonds","Clubs"]
export const GUESSES=["hi","lo","eq"]
const H={hi:"Higher than",lo:"Lower than",eq:"Same as"},M={hi:"higher",lo:"lower",eq:"the same"},C={game:"textures/items/painting",hi:"textures/ui/up_arrow",lo:"textures/ui/down_arrow",eq:"textures/items/ender_eye",cash:"textures/items/emerald"},N="§7How to play: call the next card §fHigher§7, §fLower§7 or the §fSame§7. Aces are low, kings are high. Every right call raises the multiplier; a wrong call loses the bet. Cash out any time after your first right call."
export const rankOf=t=>t%13+1
export const cardName=t=>`${v[t%13]}-${y[Math.floor(t/13)]}`
export const cardLong=t=>`${v[t%13]} of ${O[Math.floor(t/13)]}`
const L=t=>1===Math.floor(t/13)||2===Math.floor(t/13)?"§c":"§f",R=t=>`${L(t)}${cardName(t)}`
export const drawCard=()=>p(52)
export function winRanks(t,e){return"hi"===e?13-t:"lo"===e?t-1:"eq"===e?1:0}export const canGuess=(t,e)=>winRanks(t,e)>0
export const chanceOf=(t,e)=>winRanks(t,e)/13
export function fairOdds(t,e){const r=winRanks(t,e)
return r>0?13/r:0}export function isRight(t,e,r){const o=rankOf(t),n=rankOf(r)
return"hi"===e?n>o:"lo"===e?n<o:"eq"===e&&n===o}export function fmtX(t){const e=Math.floor(100*Number(t)+1e-7)/100
if(!Number.isFinite(e))return"x0.00"
if(e>=1e6)return`x${i(e)}`
const[r,o]=e.toFixed(2).split(".")
return`x${r.replace(/\B(?=(\d{3})+(?!\d))/g,",")}.${o}`}export const fmtXs=t=>t>=1e3?`x${i(Math.floor(100*t)/100)}`:fmtX(t)
export function validState(t){return!!t&&"object"==typeof t&&"string"==typeof t.id&&Number.isInteger(t.c)&&t.c>=0&&t.c<52&&Number.isInteger(t.n)&&t.n>=0&&Number.isFinite(t.x)&&t.x>=1&&Number(t.r)>0&&Array.isArray(t.h)}export const multOf=t=>t.n>0?t.x*Number(t.r):1
export const nextMult=(t,e)=>t.x*fairOdds(rankOf(t.c),e)*Number(t.r)
const X=t=>$(t,S)?.bet??0
let j=0
export function newState(t=g(S)){return{id:`${d().toString(36)}.${(++j).toString(36)}`,c:drawCard(),n:0,x:1,r:t,h:[]}}export function stepState(t,e,r){if(!isRight(t.c,e,r))return{right:!1,state:t}
const o=t.x*fairOdds(rankOf(t.c),e)
return{right:!0,state:{...t,c:r,n:t.n+1,x:o,h:[...t.h,t.c].slice(-6)}}}export function startHilo(t,e){if(void 0!==s(t,S))return{ok:!1,error:"Finish your Hi-Lo round first."}
const r=b(t,S,e)
if(!r.ok)return r
const o=newState()
return x(t,S,o)?{ok:!0,state:o,bet:r.total}:(f(t,S),{ok:!1,error:"That round could not be saved - your bet was refunded."})}function A(t,e,r,o){const n=multOf(e)
return{kind:"cashed",state:e,settled:k(t,S,r,a(r*n),`${o} ${fmtX(n)} (${e.n} right)`),mult:n}}export function guessHilo(t,e,r){const o=s(t,S)
if(!validState(o))return{kind:"gone"}
if(void 0!==r&&o.id!==r)return{kind:"stale",state:o}
if(!GUESSES.includes(e)||!canGuess(rankOf(o.c),e))return{kind:"none",state:o}
const n=X(t),i=drawCard(),a=stepState(o,e,i),c={from:o.c,card:i,guess:e}
return a.right?(x(t,S,a.state),multOf(a.state)>=1e6?{...A(t,a.state,n,"top multiplier"),kind:"top",...c}:{kind:"right",state:a.state,mult:multOf(a.state),...c}):{kind:"wrong",state:o,settled:k(t,S,n,0,`${cardName(o.c)} ${M[e]}, got ${cardName(i)} (${o.n} right)`),mult:0,...c}}export function cashOutHilo(t,e){const r=s(t,S)
return validState(r)?void 0!==e&&r.id!==e?{kind:"stale",state:r}:r.n<1?{kind:"none",state:r}:A(t,r,X(t),"cashed out"):{kind:"gone"}}const E=(t,e)=>`${Math.round(100*chanceOf(t,e))}%`,q=t=>t.map(R).join(" ")
export function openHilo(t,e){return void 0!==s(t,S)?D(t,e):G(t,e)}function T(){const t=g(S)
return[N,`§7The riskier the call, the more it pays: Higher than a 7 is right ${E(7,"hi")} of the time and pays §e${fmtX(fairOdds(7,"hi")*t)}§7; Same pays §e${fmtX(fairOdds(7,"eq")*t)}§7. Every card comes from a freshly shuffled deck.`]}async function G(t,e,o,n){let i=o
for(;;){if(void 0===i&&(i=await c(t,S,e,n,{how:T()}),void 0===i))return
const o=startHilo(t,i)
if(o.ok||void 0!==s(t,S))return D(t,e)
const a=l(S)
if(a)return r(t,a),e?.()
n=o.error,i=void 0}}const B=t=>`§l${L(t)}[ ${cardLong(t)} ]§r`
function _(e,r,o){const n=multOf(e)
return[o,`§7Bet: §f${t(r)}   §7Right calls: §b${e.n}`,e.n?`§7Multiplier: §e${fmtX(n)}   §7Cash out: §a${t(a(r*n))}`:"§7Make one right call to be able to cash out.","",`§7Card: ${B(e.c)}`,e.h.length>0&&`§7Before: ${q(e.h)}`,"",N,"§7Back keeps this round open for later."].filter(t=>void 0!==t&&!1!==t).join("\n")}async function D(e,i){let c
for(;;){const l=s(e,S)
if(void 0===l)return G(e,i,void 0,"That round is over - it was finished while it sat idle.")
if(!validState(l)){const o=f(e,S)
return r(e,`That Hi-Lo round could not be read, so your bet of ${t(o)} was refunded.`),G(e,i)}const d=X(e),h=rankOf(l.c),m=multOf(l),p=await o(e,{title:w("table","§lHi-Lo"),body:_(l,d,c),buttons:[...GUESSES.filter(t=>canGuess(h,t)).map(t=>({text:`§l${H[t]} ${v[h-1]}§r §7(${E(h,t)})\n§e${fmtXs(nextMult(l,t))} §7- §a${u(a(d*nextMult(l,t)))}`,icon:C[t],guess:t})),l.n>0&&{text:`§a§lCash Out\n§a${u(a(d*m))} (${fmtXs(m)})`,icon:C.cash,cash:!0}],back:i,closeText:i?void 0:"Close"})
if(!p||p.run||!p.guess&&!p.cash)return
const $=p.cash?cashOutHilo(e,l.id):guessHilo(e,p.guess,l.id)
if(c=void 0,!$.settled||$.settled.ok)if("right"===$.kind)n(e,"random.orb"),c=`§a§lRight!§r §7${R($.from)}§7 then ${R($.card)}§7 - ${M[$.guess]}.`
else if("wrong"===$.kind||"top"===$.kind||"cashed"===$.kind)return F(e,$,i)}}function F(r,i,a){const s=i.state,c=i.settled??{},u="wrong"===i.kind
n(r,u?"note.bass":"random.levelup")
const l=c.profit??0,d=u?`§c§lWrong!§r §7After ${R(i.from)}§7 you called §f${M[i.guess]}§7 and got ${R(i.card)}§7. You lost §c${t(c.bet??0)}§7.`:`§a§l${"top"===i.kind?"Top multiplier!":"Cashed out!"}§r §7${fmtX(i.mult)} paid §a${t(c.payout??0)}§7 (${l>=0?"§a+":"§c-"}${t(Math.abs(l))}§7).`,f=u?[...s.h,s.c,i.card]:[...s.h,s.c]
return o(r,{title:w("table","§lHi-Lo"),body:[d,`§7Card: ${B(u?i.card:s.c)}`,`§7Right calls: §b${s.n}`,`§7Cards: ${q(f.slice(-7))}`,"",`§7Balance: §a${t(e(r))}`].join("\n"),buttons:m(r,a,c.bet,()=>G(r,a,c.bet),()=>G(r,a),`bet ${t(c.bet??0)}`)})}h({id:S,name:"Hi-Lo",icon:C.game,blurb:"higher or lower?",order:40,open:openHilo,resolve:function(t,e,r){if(validState(e))return A(t,e,r.bet,e.n?"idle, cashed out":"idle, bet back")}})
