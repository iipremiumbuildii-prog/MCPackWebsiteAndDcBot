import{getPlayerData as t,setPlayerData as e}from"../core/db.js"
import{fmtMoney as r,getMoney as o}from"../core/money.js"
import{err as n,info as i,menu as a,modal as l,sound as u}from"../core/ui.js"
import{floorMoney as c,roundMoney as s}from"../core/util.js"
import{activeGame as d,askBet as f,chipMoney as b,casinoCfg as p,now as m,refundBet as $,registerGame as g,replayButtons as h,rngInt as y,roundOf as w,rtpOf as k,saveActive as v,settle as x,takeBet as M}from"./core.js"
import{casinoTitle as T}from"./look.js"
export const DICE_ID="dice"
const O="dice"
export const ROLLS=1e4
export const TARGET_MIN=2
export const TARGET_MAX=98
export const SIDES={under:"Under",over:"Over"}
const D=[10,25,50,75,90],R="dice_pick",j={game:"textures/ui/random_dice",under:"textures/ui/arrow_down",over:"textures/ui/up_arrow",bet:"textures/items/gold_ingot",target:"textures/blocks/target_top",exact:"textures/ui/book_edit_default",rules:"textures/items/book_normal"},C="§7How to play: §fpick a target, then roll Under or Over it. The roll is 0.00 - 99.99."
export function validPick(t,e){return("under"===t||"over"===t)&&Number.isInteger(e)&&e>=2&&e<=98}export function winCount(t,e){return"under"===t?100*e:9999-100*e}export function winChance(t,e){return winCount(t,e)/100}export function diceMult(t,e,r){return 1e4*r/winCount(t,e)}export function playable(t,e,r){return validPick(t,e)&&diceMult(t,e,r)>1}export function isWin(t,e,r){const o=100*e
return"under"===t?r<o:r>o}export function payoutOf(t,e,r,o,n){return isWin(e,r,n)?c(t*diceMult(e,r,o)):0}export function rollDice(){return y(1e4)}export const fmtRoll=t=>(t/100).toFixed(2)
export function fmtX(t,e=4){const r=10**e,o=Math.floor(Number(t)*r+1e-7)/r
return Number.isFinite(o)?`${o.toFixed(e).replace(/\.?0+$/,"")}x`:"0x"}const _=(t,e)=>`${SIDES[t]??"?"} ${e}`,N=t=>Math.round(1e4*t)/100+"%"
function P(t){return!!t&&"object"==typeof t&&validPick(t.side,t.target)&&Number(t.bet)>0&&Number(t.rtp)>0&&Number(t.rtp)<=1&&(void 0===t.roll||Number.isInteger(t.roll)&&t.roll>=0&&t.roll<1e4)}let X=0
function A(t,e){const r={...e}
void 0===r.roll&&(r.roll=rollDice(),v(t,O,r))
const o=w(t,O)?.bet??r.bet,n=payoutOf(o,r.side,r.target,r.rtp,r.roll),i=x(t,O,o,n,`${_(r.side,r.target)}: rolled ${fmtRoll(r.roll)}`)
return i.ok?{ok:!0,state:r,win:isWin(r.side,r.target,r.roll),mult:diceMult(r.side,r.target,r.rtp),bet:i.bet,pay:i.payout,balance:i.balance}:{ok:!1,error:i.error,state:r}}function S(t,e){if(P(e))return A(t,e)
const o=$(t,O)
return{ok:!1,error:`Your Dice round could not be read, so your ${r(o)} bet was refunded.`}}export function playRound(t,e,r,o){if(!validPick(e,r))return{ok:!1,error:"Pick Under or Over and a target of 2 - 98."}
const n=d(t,O)
if(void 0!==n)return{...S(t,n),resumed:!0}
const i=k(O)
if(!playable(e,r,i))return{ok:!1,error:`${_(e,r)} would pay back no more than your bet (${fmtX(diceMult(e,r,i))}). Pick a lower win chance.`}
w(t,O)&&$(t,O)
const a=M(t,O,o)
if(!a.ok)return{ok:!1,error:a.error}
const l={v:1,id:`${m().toString(36)}.${(++X).toString(36)}`,side:e,target:r,bet:a.amount,rtp:i}
return v(t,O,l)?A(t,l):($(t,O),{ok:!1,error:"That roll could not be saved - your bet was refunded."})}export function pickOf(e){const r=t(e,R,void 0),o=r&&"object"==typeof r?r:{}
return{target:validPick("under",o.target)?o.target:50,bet:Number(o.bet)>0?s(Number(o.bet)):void 0}}function E(t,r){try{e(t,R,{...pickOf(t),...r})}catch{}}const I=t=>t?void 0:"Close"
function U(t,e,r){const o=void 0===r?-1:Math.min(24,Math.floor(r/1e4*25))
let n=""
for(let r=0;r<25;r++){const i=(r+.5)/25*100
n+=r===o?"§f§lO§r":(("under"===t?i<e:i>e)?"§a":"§c")+"="}return`§70 ${n} §7100`}function B(t,e,o,n){const i=diceMult(t,e,o),a=`§f${_(t,e)}§7: ${winChance(t,e)}% chance, `
return playable(t,e,o)?`${a}§f${fmtX(i)}${n?`§7 = §a${r(c(n*i))}`:""}`:`${a}§c${fmtX(i)} - not offered`}function W(t,e,n){const{target:i,bet:l}=pickOf(t),u=k(O),c=r=>({text:`§lRoll ${_(r,i)}§r\n${playable(r,i,u)?`§7${winChance(r,i)}%, pays ${fmtX(diceMult(r,i,u),2)}`:"§cpays less than the bet"}`,icon:j[r],run:()=>F(t,e,r,i)})
return a(t,{title:T("table","§lDice"),body:[n&&`§c${n}`,`§7Target: §e§l${i}§r`,U("under",i),`§7Bet: §f${l?r(l):"you pick it when you roll"}   §7Balance: §a${r(o(t))}`,B("under",i,u,l),B("over",i,u,l),C].filter(Boolean).join("\n"),buttons:[c("under"),c("over"),{text:"Change bet\n§7"+(l?`now ${b(l)}`:"pick an amount"),icon:j.bet,run:()=>L(t,e)},{text:`Change target\n§7now ${i} (2 - 98)`,icon:j.target,run:()=>G(t,e)},{text:"How to play\n§7rules and payouts",icon:j.rules,run:()=>function(t,e){const r=k(O),o=(t,e)=>`§f${_(t,e)}§7 ${winChance(t,e)}% pays §f${fmtX(diceMult(t,e,r))}`
return a(t,{title:T("table","§lDice rules"),body:["§7Every bet is in-game money.","§fThe roll: §7a number from 0.00 to 99.99. All 10,000 values are equally likely.","§fTarget: §7any whole number from 2 to 98.","§fRoll Under: §7wins when the roll is below the target. Win chance: the target, in %.","§fRoll Over: §7wins when the roll is above the target. Win chance: 99.99 minus the target, in %.","§7A roll of exactly the target loses both ways.",`§fA win pays: §7your bet x RTP / win chance, your bet included (RTP ${N(r)}).`,`§7${o("under",50)}§7, ${o("over",50)}§7, ${o("under",10)}§7, ${o("over",90)}`,"§7A pick whose win would pay back no more than your bet is not offered.",`§7The roll is paid the moment it lands. A roll that is ever cut off is finished with the same roll when you open Dice again, or after ${p().timeoutMin} minutes.`].join("\n"),buttons:[],back:e})}(t,()=>W(t,e))}],back:e,closeText:I(e)})}async function F(t,e,r,o,n){let i=n??pickOf(t).bet
if(void 0===i&&(i=await f(t,O,()=>W(t,e)),void 0===i))return
E(t,{target:o,bet:i})
const a=playRound(t,r,o,i)
return a.ok?(u(t,a.pay>a.bet?"random.levelup":"note.bass"),H(t,e,a,a.resumed)):W(t,e,a.error)}async function L(t,e,r,o){const n=await f(t,O,()=>W(t,e))
if(void 0!==n)return r?F(t,e,r,o,n):(E(t,{bet:n}),W(t,e))}function G(t,e){const{target:r}=pickOf(t),o=k(O),n=()=>W(t,e)
return a(t,{title:T("grid3","§lDice - Target"),body:[`§7Target now: §e${r}`,"§7Under wins below the target, Over above it. A low target makes Under a long shot that pays big; a high one does the same for Over."].join("\n"),buttons:[...D.map(e=>({text:`${e===r?"§a":""}§lTarget ${e}§r\n§7U ${fmtX(diceMult("under",e,o),2)}, O ${fmtX(diceMult("over",e,o),2)}`,icon:j.target,run:()=>(E(t,{target:e}),n())})),{text:"§e§lExact§r\n§72 - 98",icon:j.exact,run:()=>async function(t,e){const r=await l(t,{title:"Dice target",fields:[{key:"target",type:"slider",label:"Target (2 - 98)",min:2,max:98,value:pickOf(t).target}]})
if(!r)return G(t,e)
const o=Math.round(Number(r.target))
return validPick("under",o)&&E(t,{target:o}),W(t,e)}(t,e)}],back:n})}function H(t,e,n,i){const l=n.state,u=_(l.side,l.target),c=fmtRoll(l.roll),d=s(n.pay-n.bet)
return a(t,{title:T("table","§lDice"),body:[i&&"§eYour last roll was still open - this is how it ended.",`§7Roll: ${n.win?"§a":"§c"}§l${c}§r   §7Target: §e${u}`,U(l.side,l.target,l.roll),n.win?`§a§l${c} is ${l.side} ${l.target} - you win!`:`§c§l${c} is not ${l.side} ${l.target} - you lose.`,`§7Bet: §f${r(n.bet)}§7 on §f${u}   §7Multiplier: §f${fmtX(n.mult)}§7 (${winChance(l.side,l.target)}% chance)`,n.pay>0?`§7Paid: §a${r(n.pay)}§7 (${d>=0?"+":"-"}${r(Math.abs(d))})`:`§7Lost: §c${r(n.bet)}`,`§7Balance: §a${r(o(t))}`].filter(Boolean).join("\n"),buttons:[...h(t,e,n.bet,()=>F(t,e,l.side,l.target,n.bet),()=>L(t,e,l.side,l.target),`${u}, ${r(n.bet)}`),{text:"Side or target\n§7back to the table",icon:j.game,run:()=>W(t,e)}]})}g({id:O,name:"Dice",icon:j.game,blurb:"roll under or over",open:function(t,e){const r=d(t,O)
if(void 0===r)return W(t,e)
const o=S(t,r)
return o.ok?H(t,e,o,!0):(n(t,o.error),W(t,e))},resolve:function(t,e){if(!P(e))return
const o=A(t,e)
if(o.ok){const n=o.pay>0?`paid ${r(o.pay)}`:`lost ${r(o.bet)}`
i(t,`Dice: rolled ${fmtRoll(o.state.roll)} on ${_(e.side,e.target)} - ${n}.`)}return o}})
