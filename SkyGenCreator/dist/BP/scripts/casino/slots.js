import{fmtMoney as e,getMoney as n}from"../core/money.js"
import{clip as t,err as o,menu as r,sound as i}from"../core/ui.js"
import{commas as s,floorMoney as a}from"../core/util.js"
import{activeGame as l,askBet as u,gameCfg as c,gameClosed as p,now as d,recentRounds as m,refundBet as f,registerGame as b,replayButtons as y,rngInt as S,roundOf as w,rtpOf as $,saveActive as k,settle as x,takeBet as h}from"./core.js"
import{casinoTitle as L}from"./look.js"
export const SLOTS_ID="slots"
const M="slots",O="Slots"
export const SYMBOLS=[{id:"creeper",name:"Creeper",many:"Creepers",c:"§2",w:1,pay:250},{id:"diamond",name:"Diamond",many:"Diamonds",c:"§b",w:1,pay:100},{id:"emerald",name:"Emerald",many:"Emeralds",c:"§a",w:2,pay:50},{id:"gold",name:"Gold",many:"Gold",c:"§6",w:3,pay:25},{id:"iron",name:"Iron",many:"Iron",c:"§f",w:5,pay:5},{id:"coal",name:"Coal",many:"Coal",c:"§7",w:8,pay:2}]
export const WILD=0
export const DIAMOND=1
export const TWO_DIAMONDS=6
export const BASE_RTP=.97
export const REELS=3
export const STRIP=SYMBOLS.flatMap((e,n)=>Array.from({length:e.w},()=>n))
const g="textures/items/book_normal",B="§7How to play: pick a bet and spin. Three of a kind wins - a §2Creeper§7 is wild and counts as any block. Diamonds pay even without three: 2 Diamonds win, 1 gives your bet back."
export function lineWin(e){const n=e.filter(e=>0!==e)
if(!n.length)return{kind:"triple",sym:0,base:SYMBOLS[0].pay}
if(n.every(e=>e===n[0]))return{kind:"triple",sym:n[0],base:SYMBOLS[n[0]].pay}
const t=e.filter(e=>1===e).length
return t>=2?{kind:"two",base:6}:1===t?{kind:"one",base:1}:{kind:"none",base:0}}export function winLabel(e){return"triple"===e.kind?`3 ${SYMBOLS[e.sym].many}`:"two"===e.kind?"2 Diamonds":"one"===e.kind?"1 Diamond":"No win"}export function multOf(e,n=1){return"one"===e.kind?1:e.base*n}const Y=STRIP.length**3,v=new Map
let T=0,D=0
for(let _=0;_<SYMBOLS.length;_++)for(let W=0;W<SYMBOLS.length;W++)for(let G=0;G<SYMBOLS.length;G++){const H=SYMBOLS[_].w*SYMBOLS[W].w*SYMBOLS[G].w,J=lineWin([_,W,G]),K=winLabel(J),q=v.get(K)??{win:J,n:0}
q.n+=H,v.set(K,q),"one"===J.kind?T+=H:D+=H*J.base}export function scaleFor(e){const n=(Number(e)*Y-T)/D
return Number.isFinite(n)?Math.max(0,Math.round(1e9*n)/1e9):1}export function exactReturn(e){return(T+e*D)/Y}export function paytable(e=scaleFor($(M))){return["3 Creepers","3 Diamonds","3 Emeralds","3 Gold","3 Iron","3 Coal","2 Diamonds","1 Diamond","No win"].map(n=>{const{win:t,n:o}=v.get(n)
return{label:n,win:t,mult:multOf(t,e),n:o,chance:o/Y}})}export const TOTAL_LINES=Y
export function spinReels(){return Array.from({length:3},()=>STRIP[S(STRIP.length)])}export function fmtX(e){const n=Math.floor(100*Number(e)+1e-7)/100
return Number.isFinite(n)?Number.isInteger(n)?`x${s(n)}`:`x${n.toFixed(2)}`:"x0"}const N=e=>{const n=1/e
return n>=10?`1 in ${s(Math.round(n))}`:`1 in ${n.toFixed(1)}`}
export const reelText=e=>e.map(e=>`§7[ ${SYMBOLS[e].c}§l${SYMBOLS[e].name}§r§7 ]`).join(" ")
let I=0
function P(e){return!!e&&"object"==typeof e&&Array.isArray(e.reels)&&3===e.reels.length&&e.reels.every(e=>Number.isInteger(e)&&e>=0&&e<SYMBOLS.length)&&Number.isFinite(Number(e.k))&&Number(e.k)>=0}function C(e,n,o,r){const i=lineWin(n.reels),s=multOf(i,Number(n.k)),l="none"===i.kind?"no win":fmtX(s),u=x(e,M,o,a(o*s),t(`${c=n.reels,c.map(e=>SYMBOLS[e].name).join(" ")}: ${l}${r??""}`,40))
var c
return{ok:u.ok,reels:n.reels,win:i,mult:s,settled:u,bet:u.bet??o}}export function spinSlots(e,n){if(void 0!==l(e,M))return{ok:!1,error:"Your last spin is still being paid."}
const t=h(e,M,n)
if(!t.ok)return{ok:!1,error:t.error}
const o={id:`${d().toString(36)}.${(++I).toString(36)}`,reels:spinReels(),k:scaleFor($(M))}
return k(e,M,o)?C(e,o,t.total):(f(e,M),{ok:!1,error:"That spin could not be saved - your bet was refunded."})}export function finishPending(n,t){const r=l(n,M)
if(void 0===r)return
const i=w(n,M)?.bet??0
if(!P(r)){const t=f(n,M)
return void o(n,`That Slots spin could not be read, so your bet of ${e(t)} was refunded.`)}return C(n,r,i,t)}export function openSlots(e,n){if(void 0!==l(e,M)){const t=finishPending(e)
if(t?.ok)return F(e,t),z(e,t,n,"Your last spin was cut off - here it is, paid.")}return R(e,n)}function j(n){const t=m(n).find(e=>e.game===O)
return t&&`§7Last spin: §f${t.detail}§7 (${e(t.bet)} -> ${t.payout>0?"§a":"§c"}${e(t.payout)}§7)`}function A(e,n){return{how:[B,`§7Top prize: §23 Creepers §e${fmtX(paytable()[0].mult)}§7 the bet.`,j(e)].filter(Boolean),tiles:[{text:"§lPaytable\n§7prizes",icon:g,run:()=>X(e,()=>openSlots(e,n))}]}}async function R(e,n,t){let r,i=t
for(;;){if(void 0===i&&(i=await u(e,M,n,r,A(e,n)),void 0===i))return
const t=spinSlots(e,i)
if(t.ok)return F(e,t),z(e,t,n)
if(void 0!==l(e,M))return openSlots(e,n)
const s=p(M)
if(s)return o(e,s),n?.()
r=t.error,i=void 0}}function E(n){const t=n.settled,o=winLabel(n.win)
if("none"===n.win.kind)return`§c§lNo win.§r §7You lost §c${e(t.bet)}§7.`
const r=t.profit>0?`§a+${e(t.profit)}`:t.profit<0?`§c-${e(-t.profit)}`:"§fyour bet back"
return`${"triple"===n.win.kind&&0===n.win.sym?"§6§lJACKPOT! ":"§a§l"}${o}!§r §7${fmtX(n.mult)} pays §a${e(t.payout)}§7 (${r}§7).`}function F(e,n){const t=n.settled
"triple"===n.win.kind&&n.mult>=25?i(e,"random.levelup"):t.profit>0?i(e,"random.orb"):t.payout>0?i(e,"random.pop"):i(e,"note.bass")}function z(t,o,i,s){const l=o.settled,u=paytable()[0]
return r(t,{title:L("table","§lSlots"),body:[s&&`§e${s}`,(c=o.reels,[`§6§l>> §r${reelText(c)} §6§l<<`,"§6§l--------- PAYLINE ---------"].join("\n")),E(o),`§7Bet: §f${e(l.bet)}   §7Multiplier: §e${fmtX(o.mult)}   §7Payout: §a${e(l.payout)}`,`§7Top prize at this bet: §23 Creepers §e${fmtX(u.mult)}§7 = §a${e(a(l.bet*u.mult))}`,`§7Balance: §a${e(n(t))}`].filter(Boolean).join("\n\n"),buttons:[...y(t,i,l.bet,()=>R(t,i,l.bet),()=>R(t,i),`spin for ${e(l.bet)}`),{text:"§fPaytable\n§7prizes and chances",icon:g,run:()=>X(t,()=>z(t,o,i))}]})
var c}async function X(e,n){const t=c(M),o=paytable(),i=o.filter(e=>"none"!==e.win.kind).map(e=>{const n="triple"===e.win.kind?SYMBOLS[e.win.sym].c:SYMBOLS[1].c,t="one"===e.win.kind?"bet back":fmtX(e.mult)
return`${n}${e.label}§7 - §e${t}§7 - ${N(e.chance)}`}),s=1-o.find(e=>"none"===e.win.kind).chance,a=SYMBOLS.map(e=>`${e.c}${e.name} ${e.w}`).join("§7, ")
return r(e,{title:L("table","§lSlots - Paytable"),body:["§fPrizes pay x the bet (your bet included). The best prize on the line pays.",i.join("\n"),"§7A §2Creeper§7 is wild: it counts as any block, so §bDiamond Creeper Diamond§7 is 3 Diamonds.",`§7Any prize: ${N(s)} (${(100*s).toFixed(1)}%). Return to player: §f${t.rtp}%§7 of every bet over time.`,`§7Each reel has ${STRIP.length} stops: ${a}§7.`].join("\n\n"),buttons:[],back:n,closeText:n?void 0:"Close"})}b({id:M,name:O,icon:"textures/blocks/diamond_ore",blurb:"3 reels, Creepers wild",order:30,open:openSlots,resolve:function(e,n,t){if(P(n))return C(e,n,t.bet," (idle)")}})
