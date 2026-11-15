import{fmtMoney as t,getMoney as e}from"../core/money.js"
import{err as o,menu as r,sound as n}from"../core/ui.js"
import{compact as i,floorMoney as a}from"../core/util.js"
import{activeGame as s,askBet as l,chipMoney as c,gameCfg as u,gameClosed as d,lastBet as f,now as p,refundBet as h,registerGame as m,replayButtons as $,rngInt as b,roundOf as g,rtpOf as x,saveActive as F,settle as y,takeBet as w}from"./core.js"
import{casinoTitle as k}from"./look.js"
export const TOWER_ID="tower"
const v="tower"
export const LEVELS=8
export const DOORS=3
export const DOOR_NAMES=["Left","Middle","Right"]
export const DIFFS={easy:{name:"Easy",color:"§a",traps:[1],say:"1 trap behind 3 doors"},medium:{name:"Medium",color:"§e",traps:[1,2],say:"1 or 2 traps (hidden)"},hard:{name:"Hard",color:"§c",traps:[2],say:"2 traps behind 3 doors"}}
export const DIFF_IDS=Object.keys(DIFFS)
const D={game:"textures/blocks/stonebrick_carved",cash:"textures/items/emerald",again:"textures/ui/refresh",easy:"textures/items/door_birch",medium:"textures/items/door_spruce",hard:"textures/items/door_iron"},S="§7How to play: pick one of 3 doors on each level. A safe door climbs one level and raises the multiplier; a trap is a fall and the bet is lost. Cash out any time after level 1, or reach level 8 for the top prize."
export function safeChance(t){const e=DIFFS[t].traps
return e.reduce((t,e)=>t+(3-e),0)/(3*e.length)}export function levelFactor(t){const e=DIFFS[t].traps
return 3*e.length/e.reduce((t,e)=>t+(3-e),0)}export function fairMult(t,e){return levelFactor(t)**e}export function towerMult(t,e,o=x(v)){return e>0?fairMult(t,e)*o:1}export function fmtX(t){const e=Math.floor(100*Number(t)+1e-7)/100
if(!Number.isFinite(e))return"x0.00"
if(e>=1e6)return`x${i(e)}`
const[o,r]=e.toFixed(2).split(".")
return`x${o.replace(/\B(?=(\d{3})+(?!\d))/g,",")}.${r}`}export function fmtXs(t){return t>=1e3?`x${i(Math.floor(100*t)/100)}`:fmtX(t)}export function buildTower(t){const e=DIFFS[t].traps
return Array.from({length:8},()=>function(t,e){const o=Array.from({length:3},(t,e)=>e),r=[]
for(let t=0;t<e&&o.length;t++)r.push(o.splice(b(o.length),1)[0])
return r.sort((t,e)=>t-e)}(0,e[b(e.length)]))}let I=0
const T=t=>Number.isInteger(t)&&t>=0&&t<3
function M(t){return!!t&&"object"==typeof t&&"string"==typeof t.id&&DIFF_IDS.includes(t.d)&&Array.isArray(t.b)&&8===t.b.length&&t.b.every(t=>Array.isArray(t)&&t.length>=1&&t.length<3&&t.every(T))&&Array.isArray(t.p)&&t.p.length<=8&&t.p.every(T)&&Number(t.r)>0}const A=(t,e=t.p.length)=>towerMult(t.d,e,Number(t.r)),O=t=>g(t,v)?.bet??0
export function startTower(t,e,o){if(!DIFF_IDS.includes(e))return{ok:!1,error:"Pick Easy, Medium or Hard."}
if(void 0!==s(t,v))return{ok:!1,error:"Finish your Tower round first."}
const r=w(t,v,o)
if(!r.ok)return r
const n={id:`${p().toString(36)}.${(++I).toString(36)}`,d:e,b:buildTower(e),p:[],r:x(v)}
return F(t,v,n)?{ok:!0,state:n,bet:r.total}:(h(t,v),{ok:!1,error:"That round could not be saved - your bet was refunded."})}function j(t,e,o,r,n="cashed"){const i=A(e),s=a(o*i)
return{kind:n,state:e,settled:y(t,v,o,s,`${r} ${fmtX(i)} L${e.p.length}/8 ${DIFFS[e.d].name}`),mult:i}}export function pickDoor(t,e,o){const r=s(t,v)
if(!M(r))return{kind:"gone"}
if(void 0!==o&&r.id!==o)return{kind:"stale",state:r}
const n=Number(e)
if(!T(n)||r.p.length>=8)return{kind:"none",state:r}
const i=r.p.length,a=O(t)
return r.b[i].includes(n)?(r.hit=n,{kind:"fall",state:r,settled:y(t,v,a,0,`fell on L${i+1}/8 ${DIFFS[r.d].name}`),mult:0}):(r.p.push(n),F(t,v,r),r.p.length>=8?j(t,r,a,"top","top"):{kind:"safe",state:r,mult:A(r)})}export function cashOutTower(t,e){const o=s(t,v)
return M(o)?void 0!==e&&o.id!==e?{kind:"stale",state:o}:0===o.p.length?{kind:"none",state:o}:j(t,o,O(t),"cashed out"):{kind:"gone"}}const C=new Map
export function levelText(t,e,o=!1){const r=!o&&e===t.p.length,n=Array.from({length:3},(r,n)=>function(t,e,o,r){const n=e<t.p.length
if(n&&t.p[e]===o)return"§a◆"
if(!r)return n?"§7■":"§f■"
const i=t.b[e].includes(o)
return i&&t.hit===o&&e===t.p.length?"§e§l✖§r":i?"§c✖":"§7◇"}(t,e,n,o)).join(" "),i=e<t.p.length?"§a":r?"§e":"§7"
return`${r?"§e» ":"§7   "}${i}L${e+1}  ${n}   ${i}${fmtX(A(t,e+1))}`}export function towerText(t,e=!1){return Array.from({length:8},(o,r)=>levelText(t,7-r,e)).join("\n")}function _(e,o){const r=e.p.length,n=DIFFS[e.d],i=A(e),s=[`§7Bet: §f${t(o)}   ${n.color}${n.name}`,`§7Level: §f${r}§7/8   §7Now: §e${fmtX(i)}`,r?`§7Cash out: §a${t(a(o*i))}`:"§7Pick a door to climb to level 1."]
if(r<8){const n=A(e,r+1),i=Math.round(1e3*safeChance(e.d))/10
s.push(`§7Level ${r+1}: §e${fmtX(n)} §7(§a${t(a(o*n))}§7)`,`§7Safe chance: §a${i}%`)}return s}export function openTower(t,e){return void 0!==s(t,v)?L(t,e):N(t,e)}async function N(o,n,i){const a=u(v),s=x(v),l=f(o,v),d=C.get(o.id),p=await r(o,{title:k("grid3","§lTower"),body:[i&&`§e${i}`,`§7Balance: §a${t(e(o))}   §7Bets: §f${t(a.minBet)} - ${t(a.maxBet)}`,S,["§fPick a difficulty:",...DIFF_IDS.map(t=>`${DIFFS[t].color}${DIFFS[t].name}§7: ${DIFFS[t].say}, top §e${fmtX(towerMult(t,8,s))}`)].join("\n")].filter(Boolean).join("\n\n"),buttons:[l&&d&&{text:`§a§lAgain§r\n§7${c(l)}, ${DIFFS[d].name}`,icon:D.again,diff:d,amount:l},...DIFF_IDS.map(t=>({text:`${DIFFS[t].color}§l${DIFFS[t].name}\n§7top ${fmtXs(towerMult(t,8,s))}`,icon:D[t],diff:t}))],back:n,closeText:n?void 0:"Close"})
if(p?.diff)return X(o,p.diff,n,p.amount)}async function X(t,e,r,n){let i,a=n
for(;;){if(void 0===a&&(a=await l(t,v,()=>N(t,r),i),void 0===a))return
const n=startTower(t,e,a)
if(n.ok)return C.set(t.id,e),L(t,r)
if(void 0!==s(t,v))return L(t,r)
const c=d(v)
if(c)return o(t,c),r?.()
i=n.error,a=void 0}}async function L(e,i){for(;;){const l=s(e,v)
if(void 0===l)return N(e,i,"That round is over - it was finished while it sat idle.")
if(!M(l)){const r=h(e,v)
return o(e,`That Tower round could not be read, so your bet of ${t(r)} was refunded.`),N(e,i)}const u=O(e),d=l.p.length,f=A(l),p=fmtXs(A(l,d+1)),m=await r(e,{title:k("grid3",`§lTower - Level ${Math.min(d+1,8)}`),body:[..._(l,u),"",towerText(l),"",S,"§7Closing this keeps the round open for later."].join("\n"),buttons:[...DOOR_NAMES.map((t,e)=>({text:`§f§l${t}\n§7${p}`,icon:D[l.d],door:e})),d>0?{text:`§a§lCash Out\n§a${c(a(u*f))}`,icon:D.cash,cash:!0}:{text:"§7Cash Out\n§7climb first",icon:D.cash,cash:!0}],back:i,closeText:i?void 0:"Close"})
if(!m||m.run||void 0===m.door&&!m.cash)return
const $=m.cash?cashOutTower(e,l.id):pickDoor(e,m.door,l.id)
if("safe"===$.kind)n(e,"random.orb")
else if("fall"===$.kind||"top"===$.kind||"cashed"===$.kind)return B(e,$,i)}}async function B(o,i,a){const s=i.state,l=i.settled??{},c=DIFFS[s.d],u="fall"===i.kind
n(o,u?"damage.fallbig":"random.levelup")
const d=`§7${fmtX(i.mult)} paid §a${t(l.payout??0)}§7 (${(l.profit??0)>=0?"§a+":"§c-"}${t(Math.abs(l.profit??0))}§7).`,f=u?`§c§lYou fell!§r §7A trap behind the ${DOOR_NAMES[s.hit].toLowerCase()} door on level §f${s.p.length+1}§7. You lost §c${t(l.bet??0)}§7.`:`§a§l${"top"===i.kind?"Top of the tower!":"Cashed out!"}§r ${d}`,[p,h,m]=$(o,a,l.bet,()=>X(o,s.d,a,l.bet),()=>X(o,s.d,a),t(l.bet??0))
await r(o,{title:k("grid3","§lTower"),body:[f,`§7Climbed: §f${s.p.length}§7/8 on ${c.color}${c.name}`,"",towerText(s,!0),"",`§7Balance: §a${t(e(o))}`].join("\n"),buttons:[p,h,{text:"§lNew game\n§7difficulty",icon:D.game,run:()=>N(o,a)},m],back:a,closeText:a?void 0:"Close"})}m({id:v,name:"Tower",icon:D.game,blurb:"climb 8 levels of doors",order:20,open:openTower,resolve:function(t,e,o){if(M(e))return j(t,e,o.bet,e.p.length?"idle, cashed out":"idle, bet back")}})
