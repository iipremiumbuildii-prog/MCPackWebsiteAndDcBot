import{world as e}from"@minecraft/server"
import{getPlayerData as t,setPlayerData as n,Store as o}from"../core/db.js"
import{warnThrottled as r}from"../core/events.js"
import{addMoney as a,fmtMoney as i,getMoney as s,MAX_MONEY as u,takeMoney as c,withMoneyReason as m}from"../core/money.js"
import{clip as d,err as l,info as f,menu as p,modal as b}from"../core/ui.js"
import{settings as g}from"../core/settings.js"
import{clamp as x,floorMoney as h,parseAmount as B,roundMoney as y}from"../core/util.js"
import{casinoTitle as $}from"./look.js"
import{openMyStats as v,openTopWinners as k,recordRound as w}from"./stats.js"
export const CASINO_DEFAULTS={enabled:!0,broadcastAt:1e5,timeoutMin:10}
export const GAME_DEFAULTS={enabled:!0,minBet:10,maxBet:1e6,rtp:97}
export const RTP_MIN=50
const A=12e4,M="casino",C=new o("casino",()=>({cfg:{},games:{}})),T=(e,t=0)=>null!==e&&""!==e&&Number.isFinite(Number(e))?Number(e):t
let N=()=>Date.now(),G=()=>Math.random()
export const now=()=>N()
export function setCasinoTestHooks(e={}){e.now&&(N=e.now),e.rng&&(G=e.rng)}export function rng(){const e=Number(G())
return Number.isFinite(e)?x(e,0,.9999999999999999):0}export function rngInt(e){return Math.floor(rng()*Math.max(1,Math.floor(e)))}const F=[]
export function registerGame(e){if(!e?.id||"function"!=typeof e.open)throw new Error("registerGame needs an id and open(player, back)")
if(F.some(t=>t.id===e.id))throw new Error(`casino game "${e.id}" is registered twice`)
const t={name:e.id,blurb:"",icon:"textures/items/gold_nugget",order:50,...e}
return F.push(t),t}export function getGame(e){return F.find(t=>t.id===e)}export function listGames(){return F.map((e,t)=>({g:e,i:t})).sort((e,t)=>e.g.order-t.g.order||e.i-t.i).map(e=>e.g)}function S(){const e={...CASINO_DEFAULTS,...C.data.cfg??{}}
return{enabled:!1!==e.enabled,broadcastAt:Math.max(0,T(e.broadcastAt,CASINO_DEFAULTS.broadcastAt)),timeoutMin:x(Math.floor(T(e.timeoutMin,CASINO_DEFAULTS.timeoutMin)),1,120)}}export function gameCfg(e){const t={...GAME_DEFAULTS,...getGame(e)?.defaults??{},...C.data.games?.[e]??{}},n=x(y(T(t.minBet,GAME_DEFAULTS.minBet)),.01,u),o=x(y(T(t.maxBet,GAME_DEFAULTS.maxBet)),n,u),r=x(T(t.rtp,GAME_DEFAULTS.rtp),50,100)
return{enabled:!1!==t.enabled,minBet:n,maxBet:o,rtp:r,edge:Math.round(1e6*(100-r))/1e8}}export function rtpOf(e){return gameCfg(e).rtp/100}export function casinoCfg(){return{...S(),games:Object.fromEntries(listGames().map(e=>[e.id,gameCfg(e.id)]))}}export function setCasinoCfg(e){const t={...C.data.cfg??{}}
if("enabled"in e&&(t.enabled=!!e.enabled),"broadcastAt"in e){const n=Number(e.broadcastAt)
if(!Number.isFinite(n)||n<0)return{ok:!1,error:"The announce amount must be 0 or more."}
t.broadcastAt=y(Math.min(n,u))}if("timeoutMin"in e){const n=Number(e.timeoutMin)
if(!Number.isInteger(n)||n<1||n>120)return{ok:!1,error:"Idle rounds must be finished after 1 - 120 minutes."}
t.timeoutMin=n}return C.data.cfg=t,C.save(),{ok:!0}}export function setGameCfg(e,t){if(!getGame(e))return{ok:!1,error:"That game does not exist."}
const n=gameCfg(e),o={enabled:n.enabled,minBet:n.minBet,maxBet:n.maxBet,rtp:n.rtp}
"enabled"in t&&(o.enabled=!!t.enabled)
for(const e of["minBet","maxBet","rtp"])e in t&&(o[e]=Number(t[e]))
return!Number.isFinite(o.minBet)||o.minBet<.01?{ok:!1,error:"The minimum bet must be at least 0.01."}:!Number.isFinite(o.maxBet)||o.maxBet<o.minBet?{ok:!1,error:"The maximum bet must be at least the minimum bet."}:o.maxBet>u?{ok:!1,error:"That maximum bet is more than the economy can hold."}:!Number.isFinite(o.rtp)||o.rtp<50||o.rtp>100?{ok:!1,error:"RTP must be 50 - 100 (%)."}:(C.data.games??={},C.data.games[e]={...o,minBet:y(o.minBet),maxBet:y(o.maxBet)},C.save(),{ok:!0})}export function gameClosed(e){const t=getGame(e)
return t?S().enabled?gameCfg(e).enabled?void 0:`${t.name} is closed right now.`:"The casino is closed right now.":"That casino game does not exist."}function _(e){const n=t(e,M,void 0),o=e=>e&&"object"==typeof e&&!Array.isArray(e)?e:{}
return n&&"object"==typeof n?{r:o(n.r),l:o(n.l),h:Array.isArray(n.h)?n.h:[]}:{r:{},l:{},h:[]}}function E(e,t){n(e,M,t)}export function roundOf(e,t){const n=_(e).r[t]
return n?{bet:y(T(n.a)),started:T(n.t),updated:T(n.u??n.t),state:n.s}:void 0}export function activeGame(e,t){return _(e).r[t]?.s??void 0}export function saveActive(e,t,n){const o=_(e),a=now()
o.r[t]={a:0,t:a,...o.r[t]??{},s:n,u:a}
try{return E(e,o),!0}catch(e){return r(`casino.save.${t}`,e),!1}}export function clearActive(e,t){const n=_(e),o=n.r[t]
o&&void 0!==o.s&&(delete o.s,o.u=now(),T(o.a)>0||delete n.r[t],E(e,n))}export function recentRounds(e){return _(e).h.map(([e,t,n,o,r])=>({t:e,game:t,bet:n,payout:o,detail:r}))}export function forgetPlayer(e){for(const t of Object.keys(_(e).r))refundBet(e,t)
n(e,M,void 0)}export function checkBet(e,t,n,o=!1){const r=getGame(t)
if(!r)return"That casino game does not exist."
if(r.external)return`${r.name} takes its bets itself.`
const a=o?void 0:gameClosed(t)
if(a)return a
const u=gameCfg(t),c=y(Number(n))
if(!Number.isFinite(c)||c<=0)return"That is not an amount."
if(c<u.minBet||c>u.maxBet)return`Bets on ${r.name} are ${i(u.minBet)} - ${i(u.maxBet)}.`
const m=s(e)
return m<c?`You need ${i(c)} for that bet - you have ${i(m)}.`:void 0}export function takeBet(e,t,n){let o=_(e),r=o.r[t]
r&&void 0===r.s&&now()-T(r.u??r.t)>=A&&(refundBet(e,t),o=_(e),r=void 0)
const a=!!r,u=checkBet(e,t,n,a)
if(u)return{ok:!1,error:u}
const d=y(Number(n))
if(!m(`casino ${t}`,()=>c(e,d)))return{ok:!1,error:`You need ${i(d)} for that bet.`}
const l=now()
return r=r?{...r,a:y(T(r.a)+d),u:l}:{a:d,t:l,u:l},o.r[t]=r,o.l[t]=a?o.l[t]??d:d,E(e,o),{ok:!0,amount:d,total:r.a,balance:s(e)}}export function settle(t,n,o,u,c){const l=getGame(n),f=l?.name??n,p=_(t),b=p.r[n]
if(!b)return r(`casino.settle.${n}`,`settle() for ${t.name} with no open ${n} bet - nothing paid`),{ok:!1,error:"That round is already over."}
const g=y(Math.max(0,T(b.a)))
void 0!==o&&Math.abs(T(o)-g)>=.01&&r(`casino.bet.${n}`,`settle() was told a ${o} bet; ${g} was taken - the taken amount counts`)
let x=h(Math.max(0,T(u)))
g>0||(x=0),delete p.r[n],p.h=[[now(),f,g,x,d(String(c??""),40)],...p.h].slice(0,5),E(t,p),x>0&&m(`casino ${n} win`,()=>a(t,x,!1)),w(t,f,g,x)
const B=y(x-g),$=S().broadcastAt
if($>0&&B>=$)try{e.sendMessage(`§6[Casino] §f${t.name}§7 won §a${i(x)}§7 on §f${f}§7!`)}catch(e){r("casino.broadcast",e)}return{ok:!0,bet:g,payout:x,profit:B,balance:s(t)}}export function refundBet(e,t){const n=_(e),o=n.r[t]
if(!o)return 0
delete n.r[t],E(e,n)
const r=y(Math.max(0,T(o.a)))
return r>0&&m("casino refund",()=>a(e,r,!1)),r}const j=new Set
export function resolveRound(e,t,n="timeout"){const o=`${e.id}|${t}`,a=_(e).r[t]
if(!a||j.has(o))return
const s=getGame(t),u=s?.name??t
j.add(o)
const c=()=>{j.delete(o)
const n=_(e).r[t]
if(!n||n.t!==a.t)return
const r=refundBet(e,t)
r>0&&f(e,`Your ${u} bet of ${i(r)} was refunded - that round could not be finished.`)}
if("timeout"===n&&void 0!==a.s&&f(e,`Your ${u} round was left open, so it was finished for you.`),s?.resolve&&!s.external&&void 0!==a.s)try{const o=s.resolve(e,a.s,{bet:y(T(a.a)),started:T(a.t),updated:T(a.u??a.t),reason:n})
if(o&&"function"==typeof o.then)return void o.then(c,e=>{r(`casino.resolve.${t}`,e),c()})}catch(e){r(`casino.resolve.${t}`,e)}c()}export function sweepPlayer(e){const t=6e4*S().timeoutMin,n=now()
for(const[o,r]of Object.entries(_(e).r)){const a=n-T(r.u??r.t);(a>=t||void 0===r.s&&a>=A)&&resolveRound(e,o,"timeout")}}export function sweepRounds(){for(const t of e.getAllPlayers())try{sweepPlayer(t)}catch(e){r("casino.sweep",e)}}export function openCasino(e,t){const n=()=>openCasino(e,t),o=casinoCfg(),r=_(e).r,a=e=>void 0!==r[e.id]?.s,u=listGames().filter(e=>a(e)||o.enabled&&o.games[e.id]?.enabled),c=[`§7Balance: §a${i(s(e))}`,o.enabled?"§7Tap a game. Every bet is in-game money.":"§cThe casino is closed right now."]
return p(e,{title:$("grid3","§lCasino"),body:c.join("\n"),buttons:[...u.map(t=>({text:a(t)?`§e§l${d(t.name,12)}§r\n§eround in progress`:`§l${d(t.name,12)}`,icon:t.icon,run:()=>openGame(e,t.id,n)})),{text:"§lMy Stats",icon:"textures/items/book_writable",run:()=>v(e,recentRounds(e),n)},{text:"§lTop Wins",icon:"textures/ui/trophy",run:()=>k(e,n)}],back:t})}export function openGame(e,t,n){const o=getGame(t)
if(!o)return l(e,`There is no casino game called "${t}".`)
const r=void 0===activeGame(e,t)?gameClosed(t):void 0
return r?(l(e,r),n?.()):o.open(e,n)}export function lastBet(e,t){const n=Number(_(e).l[t])
return n>0?y(n):void 0}export function lobbyButton(e,t){return{text:"§lLobby\n§7all games",icon:"textures/blocks/gold_block",run:t??(()=>openCasino(e))}}export function replayButtons(e,t,n,o,r,a){return[n>0&&{text:`§a§lPlay again§r\n§7${d(a??`same bet, ${chipMoney(n)}`)}`,icon:"textures/ui/refresh",run:o},{text:"§lChange bet\n§7pick a chip",icon:"textures/items/gold_ingot",run:r},lobbyButton(e,t)]}export function chipValue(e){if(!(e>0&&Number.isFinite(e)))return 0
const t=10**Math.floor(Math.log10(e)+1e-9),n=e/t
return y((n>=5?5:n>=2.5?2.5:n>=2?2:1)*t)}export function chipMoney(e){if(e<1e4)return i(e)
const[t,n]=[["T",1e12],["B",1e9],["M",1e6],["K",1e3]].find(([,t])=>e>=t),o=e/n,r=(o>=100?Math.floor(o):Math.floor(10*o)/10).toString()
return`${g().currency}${r}${t}`}export function betChips(e,t,n){const o=h(Math.min(t,e.maxBet)),r="textures/items/gold_ingot",a=[["last bet",n,"textures/ui/refresh"],["x2",n&&2*n,r],["half",n&&h(n/2),r],["min",e.minBet,"textures/items/gold_nugget"],...[1,5,10,25].map(e=>[`${e}%`,chipValue(t*e/100),r]).filter(e=>e[1]<o),[t>e.maxBet?"max":"all in",o,"textures/blocks/gold_block"]],i=new Set,s=[]
for(const[t,n,r]of a){const a=y(Number(n))
!Number.isFinite(a)||a<e.minBet||a>o||i.has(a)||(i.add(a),s.push({label:t,amount:a,icon:r}))}return s}export async function askBet(e,t,n,o,r){const a=gameClosed(t)
if(a)return void l(e,a)
const u=getGame(t),c=gameCfg(t),m=s(e),d=Array.isArray(r)?r:r?.tiles??[],f=[o&&`§c${o}`,...Array.isArray(r)?[]:[r?.how].flat(),`§7Balance: §a${i(m)}   §7Bets: §f${i(c.minBet)} - ${i(c.maxBet)}`,m<c.minBet?`§cYou need at least ${i(c.minBet)} to play.`:"§fTap a chip - the round starts at once."],g=await p(e,{title:$("grid4",`§l${u.name} - Bet`),body:f.filter(Boolean).join("\n"),buttons:[...betChips(c,m,lastBet(e,t)).map(e=>({text:`§l${chipMoney(e.amount)}§r\n§7${e.label}`,icon:e.icon,amount:e.amount})),m>=c.minBet&&{text:"§e§lCustom§r\n§7type it",icon:"textures/ui/book_edit_default",typed:!0},...d],back:n,closeText:n?void 0:"Close"})
if(void 0!==g?.amount)return g.amount
if(!g?.typed)return
const x=await b(e,{title:"Your bet",fields:[{key:"amount",type:"text",label:`Bet (${i(c.minBet)} - ${i(c.maxBet)}; 1.5k and 2m work)`,placeholder:String(c.minBet)}]})
if(!x)return askBet(e,t,n,void 0,r)
const h=B(x.amount)
if(!Number.isFinite(h))return askBet(e,t,n,`"${x.amount}" is not an amount.`,r)
const y=checkBet(e,t,h)
return y?askBet(e,t,n,y,r):h}