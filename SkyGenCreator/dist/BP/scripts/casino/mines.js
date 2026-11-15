import{fmtMoney as t,getMoney as e}from"../core/money.js"
import{err as n,menu as o,modal as i,sound as r}from"../core/ui.js"
import{compact as s,floorMoney as a}from"../core/util.js"
import{activeGame as u,askBet as c,chipMoney as l,gameCfg as m,gameClosed as d,lastBet as f,lobbyButton as b,now as h,refundBet as p,registerGame as $,rngInt as x,roundOf as g,rtpOf as M,saveActive as k,settle as y,takeBet as N}from"./core.js"
import{casinoTitle as v}from"./look.js"
export const MINES_ID="mines"
const w="mines"
export const SIZE=5
export const TILES=25
export const MAX_MINES=24
export const MINE_CHOICES=[1,3,5,10,24]
const B="textures/blocks/tnt_side",T="textures/items/diamond",A="textures/blocks/tnt_side",C="textures/items/emerald",I="textures/ui/refresh",O="textures/ui/book_edit_default",S="§7How to play: tap a stone to dig it (or Random). A gem §b◆§7 raises the multiplier; TNT loses the bet. Cash out any time after your first gem."
export function fairMult(t,e){let n=1
for(let o=0;o<e;o++)n*=(25-o)/(25-t-o)
return n}export function survival(t,e){return 1/fairMult(t,e)}export function minesMult(t,e,n=M(w)){return e>0?fairMult(t,e)*n:1}export function fmtX(t){const e=Math.floor(100*Number(t)+1e-7)/100
if(!Number.isFinite(e))return"x0.00"
if(e>=1e6)return`x${s(e)}`
const[n,o]=e.toFixed(2).split(".")
return`x${n.replace(/\B(?=(\d{3})+(?!\d))/g,",")}.${o}`}export function fmtXs(t){return t>=1e3?`x${s(Math.floor(100*t)/100)}`:fmtX(t)}export const tileName=t=>`${"ABCDE"[Math.floor(t/5)]}${t%5+1}`
const X=(t,e,n)=>`${t} ${1===t?e:n}`
export function drawDistinct(t,e){const n=Array.from({length:t},(t,e)=>e),o=[]
for(let t=0;t<e&&n.length;t++)o.push(n.splice(x(n.length),1)[0])
return o.sort((t,e)=>t-e)}let _=0
export const newRoundId=()=>`${h().toString(36)}.${(++_).toString(36)}`
const j=t=>Number.isInteger(t)&&t>=0&&t<25
function E(t){return!!t&&"object"==typeof t&&"string"==typeof t.id&&Number.isInteger(t.m)&&t.m>=1&&t.m<=24&&Array.isArray(t.b)&&t.b.length===t.m&&t.b.every(j)&&new Set(t.b).size===t.m&&Array.isArray(t.o)&&t.o.every(e=>j(e)&&!t.b.includes(e))&&Number(t.r)>0&&Number(t.r)<=1}const R=(t,e=t.o.length)=>minesMult(t.m,e,Number(t.r)),D=t=>`${X(t.o.length,"gem","gems")}, ${X(t.m,"mine","mines")}`
export function startMines(t,e,n){const o=Number(e)
if(!Number.isInteger(o)||o<1||o>24)return{ok:!1,error:"Pick 1 - 24 mines."}
if(void 0!==u(t,w))return{ok:!1,error:"Finish your Mines round first."}
const i=N(t,w,n)
if(!i.ok)return i
const r={id:`${h().toString(36)}.${(++_).toString(36)}`,m:o,b:drawDistinct(25,o),o:[],r:M(w)}
return k(t,w,r)?{ok:!0,state:r,bet:i.total}:(p(t,w),{ok:!1,error:"That round could not be saved - your bet was refunded."})}function H(t,e,n,o){const i=R(e),r=a(n*i)
return{kind:"cashed",state:e,settled:y(t,w,n,r,`${o} ${fmtX(i)}: ${D(e)}`),mult:i}}function F(t,e){const n=g(t,w),o=n?.state
return E(o)?void 0!==e&&o.id!==e?{out:{kind:"stale",state:o}}:{st:o,bet:n.bet}:{out:{kind:"gone"}}}function G(t,e,n,o){return!j(o)||e.o.includes(o)?{kind:"none",state:e}:e.b.includes(o)?(e.hit=o,{kind:"mine",state:e,settled:y(t,w,n,0,`mine at ${tileName(o)}: ${D(e)}`),mult:0}):(e.o.push(o),k(t,w,e),e.o.length>=25-e.m?{...H(t,e,n,"cleared"),kind:"clear"}:{kind:"gem",state:e,mult:R(e)})}export function pickTile(t,e,n){const{st:o,bet:i,out:r}=F(t,n)
return r??G(t,o,i,Number(e))}export function pickRandom(t,e){const{st:n,bet:o,out:i}=F(t,e)
if(i)return i
const r=[]
for(let t=0;t<25;t++)n.o.includes(t)||r.push(t)
return G(t,n,o,r[x(r.length)])}export function cashOutMines(t,e){const{st:n,bet:o,out:i}=F(t,e)
return i||(n.o.length?H(t,n,o,"cash out"):{kind:"none",state:n})}const L=new Map
function z(t){return l(t)}function P(t,e,n){const o=tileName(e)
return t.o.includes(e)?{text:`§b${o}`,icon:T,tile:e}:n&&t.hit===e?{text:"§e§lBOOM",icon:A,tile:e}:n&&t.b.includes(e)?{text:`§c${o}`,icon:A,tile:e}:{text:`§7${o}`,icon:"textures/blocks/stone",tile:e}}function Y(e,n){const o=e.o.length,i=R(e),r=[`§7Bet: §f${t(n)}   §7Mines: §c${e.m}`,`§7Gems: §b${o}§7/${25-e.m}   §7Now: §e${fmtX(i)}`,o?`§7Cash out: §a${t(a(n*i))}`:"§7Tap a stone to start."]
if(o<25-e.m){const i=R(e,o+1),s=Math.round(e.m/(25-o)*1e3)/10
r.push(`§7Next gem: §e${fmtX(i)} §7(§a${t(a(n*i))}§7)`,`§7Mine chance: §c${s}%`)}return r}export function openMines(t,e){return void 0!==u(t,w)?J(t,e):Z(t,e)}async function Z(n,r,s){const a=m(w),u=M(w),c=f(n,w),d=L.get(n.id),b=await o(n,{title:v("grid3","§lMines"),body:[s&&`§e${s}`,`§7Balance: §a${t(e(n))}   §7Bets: §f${t(a.minBet)} - ${t(a.maxBet)}`,S,"§fHow many mines? More mines, bigger multipliers."].filter(Boolean).join("\n\n"),buttons:[c&&d&&{text:`§a§lAgain§r\n§7${l(c)}, ${X(d,"mine","mines")}`,icon:I,mines:d,amount:c},...MINE_CHOICES.map(t=>({text:`§f§l${X(t,"Mine","Mines")}\n§7gem ${fmtXs(minesMult(t,1,u))}`,icon:1===t?T:B,mines:t})),{text:"§eOther\n§71 - 24 mines",icon:O,other:!0}],back:r,closeText:r?void 0:"Close"})
if(!b||b.run||!b.mines&&!b.other)return
let h=b.mines
if(b.other){const t=await i(n,{title:"Mines",fields:[{key:"m",type:"slider",label:"Mines on the board",min:1,max:24,value:3}]})
if(!t)return Z(n,r)
h=Number(t.m)}return q(n,h,r,b.amount)}async function q(t,e,o,i){let r,s=i
for(;;){if(void 0===s&&(s=await c(t,w,()=>Z(t,o),r),void 0===s))return
const i=startMines(t,e,s)
if(i.ok)return L.set(t.id,e),J(t,o)
if(void 0!==u(t,w))return J(t,o)
const a=d(w)
if(a)return n(t,a),o?.()
r=i.error,s=void 0}}async function J(e,i){for(;;){const s=g(e,w),u=s?.state
if(void 0===u)return Z(e,i,"That round is over - it was finished while it sat idle.")
if(!E(u)){const o=p(e,w)
return n(e,`That Mines round could not be read, so your bet of ${t(o)} was refunded.`),Z(e,i)}const c=s.bet,l=R(u),m=await o(e,{title:v("grid5","§lMines"),body:[...Y(u,c),"",S,"§7Back keeps this round open for later."].join("\n"),buttons:[...Array.from({length:25},(t,e)=>P(u,e,!1)),u.o.length>0?{text:`§a§lCash Out\n§a${z(a(c*l))}`,icon:C,cash:!0}:{text:"§7Cash Out\n§7dig first",icon:C,cash:!0},{text:`§e§lRandom\n§7${fmtXs(R(u,u.o.length+1))}`,icon:"textures/ui/random_dice",random:!0}],back:i,closeText:i?void 0:"Close"})
if(!m||m.run||void 0===m.tile&&!m.cash&&!m.random)return
let d
if(d=m.cash?cashOutMines(e,u.id):m.random?pickRandom(e,u.id):pickTile(e,m.tile,u.id),"gem"===d.kind)r(e,"random.orb")
else if("mine"===d.kind||"clear"===d.kind||"cashed"===d.kind)return K(e,d,i)}}async function K(n,i,s){const a=i.state,u=i.settled??{},c="mine"===i.kind
let l
if(r(n,c?"random.explode":"random.levelup"),u.ok)if(c)l=`§c§lBOOM!§r §7TNT at §f${tileName(a.hit)}§7. You lost §c${t(u.bet)}§7.`
else{const e=u.profit>=0?"§a+":"§c-"
l=`§a§l${"clear"===i.kind?"Board cleared!":"Cashed out!"}§r §7${fmtX(i.mult)} paid §a${t(u.payout)}§7 (${e}${t(Math.abs(u.profit))}§7).`}else l="§eThat round was already finished - nothing more was paid."
const m=X(a.m,"mine","mines")
for(;;){const i=await o(n,{title:v("grid5","§lMines"),body:[l,`§7Gems found: §b${a.o.length}§7 with §c${m}§7.`,u.bet>0&&`§7Again = same bet, §f${t(u.bet)}§7, ${m}.`,`§7Balance: §a${t(e(n))}`].filter(Boolean).join("\n"),buttons:[...Array.from({length:25},(t,e)=>P(a,e,!0)),u.bet>0&&{text:`§a§lAgain\n§a${z(u.bet)}`,icon:I,run:()=>q(n,a.m,s,u.bet)},{text:"§lBet\n§7change",icon:"textures/items/gold_ingot",run:()=>q(n,a.m,s)},{text:"§lMines\n§7change",icon:O,run:()=>Z(n,s)},{...b(n,s),text:"§lLobby"}],back:s,closeText:s?void 0:"Close"})
if(void 0===i?.tile)return}}$({id:w,name:"Mines",icon:B,blurb:"find gems, dodge mines",order:10,open:openMines,resolve:function(t,e,n){if(E(e))return H(t,e,n.bet,e.o.length?"idle":"idle, bet back")}})
