import{casinoCfg as t,gameCfg as a,gameClosed as e,activeGame as n,askBet as o,chipMoney as r,registerGame as s,replayButtons as c,rngInt as l,saveActive as d,settle as i,takeBet as u}from"./core.js"
import{casinoTitle as h}from"./look.js"
import{fmtMoney as f,getMoney as p}from"../core/money.js"
import{clip as b,err as k,info as y,menu as w,sound as $}from"../core/ui.js"
import{floorMoney as m,roundMoney as j}from"../core/util.js"
export const ID="blackjack"
export const DECKS=6
export const NATURAL_RTP=.99537
export const WIN_SHARE=.46165
const x=["A","2","3","4","5","6","7","8","9","10","J","Q","K"],g=["S","H","D","C"],D="§7How to play: get closer to 21 than the dealer without going over."
export const cardName=t=>`${x[t%13]}-${g[Math.floor(t/13)]}`
const v=t=>`${(t=>1===Math.floor(t/13)||2===Math.floor(t/13))(t)?"§c":"§f"}${cardName(t)}`,B=t=>t.map(v).join(" ")
export function cardValue(t){const a=t%13
return 0===a?1:Math.min(10,a+1)}export function handTotal(t){let a=0,e=!1
for(const n of t){const t=cardValue(n)
a+=t,1===t&&(e=!0)}const n=e&&a+10<=21
return{total:n?a+10:a,soft:n}}export const isBlackjack=t=>2===t.length&&21===handTotal(t).total
export function drawCard(t){const a=new Array(52).fill(6),e=(t=>[...t.dealer,...t.hands.flatMap(t=>t.cards)])(t)
for(const t of e)a[t]--
let n=l(312-e.length)
for(let t=0;t<52;t++){if(n<a[t])return t
n-=a[t]}return 51}export function paysFor(t){let a=1+(Number(t)/100-.99537)/.46165;(!Number.isFinite(a)||Math.abs(a-1)<.002)&&(a=1),a=Math.max(0,a)
const e=t=>Math.round(1e4*t)/1e4
return{win:e(1+a),bj:e(1+1.5*a)}}export const DEFAULT_RTP=Math.round(995.37)/10
export const fmtX=t=>`${Number(Number(t).toFixed(3))}x`
const T=t=>2.5===t.bj?"3:2 (2.5x)":fmtX(t.bj)
export function deal(t,a){const e={v:1,n:0,bet:t,win:a.win,bj:a.bj,dealer:[],hands:[{cards:[],bet:t,done:!1}],cur:0,split:!1,phase:"play"},n=e.hands[0]
return n.cards.push(drawCard(e)),e.dealer.push(drawCard(e)),n.cards.push(drawCard(e)),e.dealer.push(drawCard(e)),(isBlackjack(e.dealer)||isBlackjack(n.cards))&&(n.done=!0,e.phase="done"),e}const I=t=>"play"===t.phase?t.hands[t.cur]:void 0
export function canDouble(t){const a=I(t)
return!!a&&!a.done&&2===a.cards.length}export function canSplit(t){const a=I(t)
return!!a&&!t.split&&1===t.hands.length&&2===a.cards.length&&cardValue(a.cards[0])===cardValue(a.cards[1])}function A(t){for(;t.cur<t.hands.length&&t.hands[t.cur].done;)t.cur++
t.cur<t.hands.length||(t.cur=t.hands.length-1,function(t){if(!t.hands.every(t=>handTotal(t.cards).total>21))for(;handTotal(t.dealer).total<17;)t.dealer.push(drawCard(t))}(t),t.phase="done")}export function applyMove(t,a){const e=I(t)
if(!e||e.done)return t
if("hit"===a)e.cards.push(drawCard(t)),handTotal(e.cards).total>=21&&(e.done=!0)
else if("stand"===a)e.done=!0
else if("double"===a&&canDouble(t))e.bet=j(2*e.bet),e.doubled=!0,e.cards.push(drawCard(t)),e.done=!0
else{if("split"!==a||!canSplit(t))return t
{const a=1===cardValue(e.cards[0])
t.split=!0,t.hands=e.cards.map(t=>({cards:[t],bet:e.bet,done:!1}))
for(const e of t.hands)e.cards.push(drawCard(t)),a&&(e.aces=!0),(a||21===handTotal(e.cards).total)&&(e.done=!0)}}return t.n++,A(t),t}export function standAll(t){if("play"!==t.phase)return t
for(const a of t.hands)a.done=!0
return t.n++,A(t),t}export function results(t){const a=handTotal(t.dealer).total,e=isBlackjack(t.dealer),n=t.hands.map(n=>{const o=handTotal(n.cards).total,r=!t.split&&isBlackjack(n.cards)
let s
s=e?r?"push":"lose":r?"blackjack":o>21?"bust":a>21||o>a?"win":o===a?"push":"lose"
const c="blackjack"===s?n.bet*t.bj:"win"===s?n.bet*t.win:"push"===s?n.bet:0
return{total:o,res:s,bet:n.bet,pay:c}}),o=j(n.reduce((t,a)=>t+a.bet,0))
return{dealer:a,dealerBJ:e,hands:n,bet:o,payout:n.reduce((t,a)=>t+a.pay,0)}}function M(t){if(t.dealerBJ)return"push"===t.hands[0].res?"push, both blackjack":"dealer blackjack"
const a=t.hands.every(t=>"bust"===t.res||"blackjack"===t.res)?"":` vs ${t.dealer}`
return`${t.hands.length>1?"split: ":""}${t.hands.map(t=>"blackjack"===t.res?"blackjack":"bust"===t.res?`bust ${t.total}`:`${t.res} ${t.total}`).join(", ")}${a}`}const S=t=>{const a=handTotal(t)
return isBlackjack(t)?"§6blackjack":a.total>21?`§c${a.total} bust`:`§f${a.soft?"soft ":""}${a.total}`}
function C(t,a){const e=a?results(t).hands:[],n={win:"§a win",blackjack:"§6 blackjack!",push:"§e push",lose:"§c lose",bust:"§c bust"}
return t.hands.map((o,r)=>{const s=t.hands.length>1?`Hand ${r+1}`:"You",c=[o.doubled&&"§6 (doubled)",a&&"bust"!==e[r].res&&n[e[r].res],!a&&t.hands.length>1&&r===t.cur&&"§e < your move"]
return`§7${s}: §l${B(o.cards)} §7= §l${S(o.cards)}§r${c.filter(Boolean).join("")}`})}function N(a,e,n){const o=e.dealer[0],s=e.hands[e.cur],c=(t=>j(t.hands.reduce((t,a)=>t+a.bet,0)))(e),l=[`§7Dealer: §l${v(o)} §7[?]§r  §7shows §f${1===cardValue(o)?"A":cardValue(o)}`,"",...C(e,!1),"",`§7Bet: §a${f(c)}§7${e.hands.length>1?" (2 hands)":""}  Win pays §f${fmtX(e.win)}§7 = §a${f(m(c*e.win))}`,`§7Blackjack pays §f${T(e)}§7. Dealer stands on 17.`,`§7Balance: §a${f(p(a))}`,D,`§7Back keeps your hand; after ${t().timeoutMin} min idle it stands.`],d=p(a)>=s.bet
return{title:h("table","§lBlackjack"),body:l.join("\n"),buttons:[{text:"§lHit\n§7take a card",icon:"textures/ui/color_plus",act:"hit"},{text:`§lStand\n§7stay on ${handTotal(s.cards).total}`,icon:"textures/ui/confirm",act:"stand"},canDouble(e)&&d&&{text:`§lDouble\n§7${b(`+${r(s.bet)}, one card`)}`,icon:"textures/items/gold_ingot",act:"double"},canSplit(e)&&d&&{text:`§lSplit\n§7${b(`+${r(s.bet)}, two hands`)}`,icon:"textures/ui/copy",act:"split"},{text:"How to play\n§7rules and payouts",icon:"textures/items/book_normal",act:"rules"}],back:n}}async function H(a,e){const n=["§fBeat the dealer: finish closer to 21 without going over (bust).","§72-10 count their number, J Q K count 10, an ace counts 1 or 11.",`§7Blackjack = an ace and a ten as your first two cards. It pays §f${T(e)}§7.`,`§7A win pays §f${fmtX(e.win)}§7 back (your bet included). A tie (push) returns your bet.`,"§7The dealer draws to 16 and stands on every 17, soft 17 too.","§7Showing an ace or a ten, the dealer checks for blackjack first.","§fHit§7: take a card.  §fStand§7: keep your hand.","§fDouble§7: on your first two cards, bet the same again and take exactly one card.","§fSplit§7: a pair of the same value becomes two hands, each with its own bet. Once per round. Split aces get one card each; 21 after a split is not a blackjack.","§7No insurance, no surrender. A 6-deck shoe, shuffled every round.",`§7Leave the table any time: your hand waits. After ${t().timeoutMin} minutes idle it stands for you.`]
return w(a,{title:h("table","How to play"),body:n.join("\n"),buttons:[],back:()=>{}})}function _(t,a){const e=results(a),n=i(t,ID,e.bet,e.payout,M(e))
return{...e,ok:n.ok,paid:n.payout??0,profit:n.profit??0}}function F(t){return t.dealerBJ&&"lose"===t.hands[0].res?"§c§lDealer blackjack - you lose.":1===t.hands.length&&"blackjack"===t.hands[0].res?`§6§lBlackjack! You win ${f(t.profit)}.`:t.profit>0?`§a§lYou win ${f(t.profit)}!`:0===t.profit?"§e§lPush - your bet is back.":t.hands.every(t=>"bust"===t.res)?"§c§lBust - you lose.":"§c§lDealer wins."}async function V(t,a,e,n){$(t,e.profit>0?"random.orb":0===e.profit?"random.click":"note.bass")
const o=[F(e),"",`§7Dealer: §l${B(a.dealer)} §7= §l${S(a.dealer)}§r`,...C(a,!0),"",`§7Bet §f${f(e.bet)}§7 -> paid §a${f(e.paid)}§7 (${e.profit>=0?"§a+":"§c-"}${f(Math.abs(e.profit))}§7)`,`§7Balance: §a${f(p(t))}`],[r,s,l]=c(t,n,a.bet,()=>{},()=>{},`bet ${f(a.bet)}`)
return w(t,{title:h("table","§lBlackjack"),body:o.join("\n"),buttons:[r&&{...r,again:a.bet},{...s,change:!0},l]})}async function R(t,a){for(;;){const e=n(t,ID)
if(!e)return
if("done"===e.phase){const n=_(t,e)
if(!n.ok)return void k(t,"That hand was already finished.")
const o=await V(t,e,n,a)
return void 0!==o?.again?{again:o.again}:o?.change?{change:!0}:void 0}const o=await w(t,N(t,e,a))
if(!o?.act)return
if("rules"===o.act){if(!await H(t,e))return
continue}const r=n(t,ID)
if(!r)return void k(t,"That hand was already finished - it sat idle too long.")
if(r.n!==e.n)continue
const s=J(t,r,o.act)
s&&k(t,s)}}function J(t,a,e){if("double"===e||"split"===e){if(!("double"===e?canDouble(a):canSplit(a)))return"You cannot do that with this hand."
const n=u(t,ID,a.hands[a.cur].bet)
if(!n.ok)return n.error}applyMove(a,e),d(t,ID,a)}function X(t,e){const n=paysFor(a(ID).rtp)
return{how:[D,`§7A win pays §f${fmtX(n.win)}§7, blackjack §f${T(n)}§7. Dealer stands on 17.`],tiles:[{text:"§lRules\n§7how to play",icon:"textures/items/book_normal",run:async()=>await H(t,n)?E(t,e):void 0}]}}async function E(t,r){let s,c
for(;;){if(!n(t,ID)){const n=s??await o(t,ID,r,c,X(t,r))
if(void 0===n)return
const l=u(t,ID,n)
if(!l.ok){if(e(ID))return k(t,l.error),r?.()
c=l.error,s=void 0
continue}c=void 0,d(t,ID,deal(l.amount,paysFor(a(ID).rtp)))}const l=await R(t,r)
if(!l)return
s=l.again}}s({id:ID,name:"Blackjack",icon:"textures/items/paper",blurb:"beat the dealer to 21",order:20,defaults:{rtp:DEFAULT_RTP},open:E,resolve(t,a){const e=_(t,standAll(a))
return e.ok&&y(t,`Blackjack: ${M(e)} - paid ${f(e.paid)} on a ${f(e.bet)} bet.`),e}})
