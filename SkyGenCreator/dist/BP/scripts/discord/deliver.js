import{system as e,world as t}from"@minecraft/server"
import{Store as n}from"../core/db.js"
import{warnThrottled as r}from"../core/events.js"
import{fmtMoney as a}from"../core/money.js"
import{sound as o}from"../core/ui.js"
import{commas as i,prettyId as s,template as d}from"../core/util.js"
import{findChatRank as l}from"../social/chatranks.js"
import{addLog as c}from"../staff/logs.js"
import{getKnown as p,resolveName as m}from"../staff/players.js"
import{banOf as f}from"../staff/punish.js"
import{finish as u,now as g,onCommand as k}from"./bridge.js"
import{dset as y}from"./config.js"
import{giveItemTo as v,giveMoneyTo as h,giveRankTo as $,itemExists as j}from"./give.js"
import{linkOf as w}from"./links.js"
import{findPackage as x,givePackageTo as b,snapshot as I}from"./packages.js"
import{plain as T}from"./protocol.js"
export const PENDING_MAX=500
export const JOIN_DELAY_TICKS=60
const D=new n("discord_pending",()=>({list:[]}))
function E(){return D.data.list??=[]}const N=e=>`name:${String(e??"").toLowerCase()}`
export function resolveTarget(e){const n=t.getAllPlayers()
let r=e.playerId?n.find(t=>t.id===e.playerId):void 0
if(r||e.playerId||(r=n.find(t=>t.name.toLowerCase()===String(e.name).toLowerCase())),r)return{player:r,id:r.id,name:r.name,known:!0}
if(e.playerId)return{id:e.playerId,name:e.name??p(e.playerId)?.n??w(e.playerId)?.n??e.playerId,known:!0}
const a=m(e.name)
return{id:a.id,name:a.name,known:!1!==a.known}}export const NEVER_JOINED="has never joined this server - check the spelling"
export function prepare(e){switch(e.type){case"give.item":return j(e.item)?{data:{item:e.item,amount:e.amount,name:e.name,lore:e.lore}}:{error:`"${e.item}" is not an item in this game`}
case"give.money":return{data:{amount:e.amount}}
case"give.rank":return l(e.rank)?{data:{rank:e.rank}}:{error:`there is no chat rank called "${e.rank}"`}
case"give.package":{const t=x(e.package)
return t?{data:{snap:I(t)}}:{error:`there is no package called "${e.package}"`}}default:return{error:`"${e.type}" is not a give`}}}export function apply(e,t,n,r){switch(e){case"give.item":return v(t,n)
case"give.money":return h(t,n.amount)
case"give.rank":return $(t,n.rank,r)
case"give.package":{const e=b(t,n.snap,r)
return e.ok?{...e,note:e.failed.length?`not given: ${e.failed.join(", ")}`:""}:{ok:!1,detail:e.failed.join(", ")}}default:return{ok:!1,detail:`"${e}" is not a give`}}}export function describeData(e,t){return"give.item"===e?`${i(t.amount)}x ${t.name?T(t.name):s(t.item)}`:"give.money"===e?a(t.amount):"give.rank"===e?`the ${t.rank} rank`:"give.package"===e?`the ${T(t.snap?.name)} package`:e}function P(e,t,n,a){let s
try{s=apply(t,e,n,a)}catch(e){r(`discord.give.${t}`,e),s={ok:!1,detail:`error: ${e?.message??e}`}}if(!s.ok)return s
!function(e,t,n,a=0){try{e.sendMessage(d(y().deliveryMsg,{what:t,by:n})),a>0&&e.sendMessage(`§e${i(a)} item${1===a?"":"s"} didn't fit and dropped at your feet (inventory full) - pick them up!`),o(e,"random.levelup")}catch(e){r("discord.tell",e)}}(e,s.what,a,s.dropped??0),c("mod",`Discord (${a})`,`gave ${s.what} to ${e.name}`)
const l=[s.dropped?`${s.dropped} dropped at their feet (inventory full)`:"",s.note??""].filter(Boolean).join("; ")
return{...s,detail:`gave ${s.what} to ${e.name}${l?` - ${l}`:""}`}}export function handleGive(e){const t=prepare(e)
if(t.error)return{ok:!1,status:"failed",detail:t.error}
const n=resolveTarget(e.target)
if(n.player&&!f(n.player.id)){const r=P(n.player,e.type,t.data,e.by)
return r.ok?{ok:!0,status:"done",detail:r.detail}:{ok:!1,status:"failed",detail:r.detail}}if(E().length>=500)return{ok:!1,status:"failed",detail:"500 deliveries are already waiting in game"}
E().push({c:e.id,t:e.type,k:n.id??N(n.name),n:n.name,d:t.data,at:g(),by:e.by}),D.flush()
const r=describeData(e.type,t.data)
if(!n.known)return{ok:!0,status:"queued",detail:`${n.name} ${NEVER_JOINED}; ${r} waits in case they do join`}
const a=n.player?"is banned":"is offline"
return{ok:!0,status:"queued",detail:`${n.name} ${a} - ${r} waits for their next join`}}for(const _ of["give.item","give.money","give.rank","give.package"])k(_,handleGive)
export function deliverTo(e){if(!e?.isValid||f(e.id))return 0
const t=function(e){return new Set([e.id,N(e.name)])}(e),n=E().filter(e=>t.has(e.k))
if(!n.length)return 0
D.data.list=E().filter(e=>!t.has(e.k)),D.flush()
let r=0
for(const t of n){const n=P(e,t.t,t.d,t.by)
n.ok&&r++,u(t.c,n.ok?{ok:!0,status:"delivered",detail:n.detail}:{ok:!1,status:"failed",detail:`on join: ${n.detail}`})}return r}const S=new Map
export function deliverSoon(t){S.set(t.id,e.currentTick),e.runTimeout(()=>{S.delete(t.id)
try{deliverTo(t)}catch(e){r("discord.join",e)}},60)}export function sweepPending(){if(!E().length)return
const n=e.currentTick
for(const e of t.getAllPlayers())n-(S.get(e.id)??-1/0)<=60||deliverTo(e)}export function pendingList(){return E().map(e=>({c:e.c,type:e.t,name:e.n,what:describeData(e.t,e.d),at:e.at,by:e.by,key:e.k})).sort((e,t)=>t.at-e.at)}export function pendingCount(){return E().length}export function cancelPending(e,t){return!!E().find(t=>t.c===e)&&(D.data.list=E().filter(t=>t.c!==e),D.flush(),u(e,{ok:!1,status:"failed",detail:`cancelled in game: ${t}`}),!0)}export function cancelPendingFor(e,t,n){const r=new Set([e,N(t)].filter(Boolean)),a=E().filter(e=>r.has(e.k)).map(e=>e.c)
for(const e of a)cancelPending(e,n)
return a.length}