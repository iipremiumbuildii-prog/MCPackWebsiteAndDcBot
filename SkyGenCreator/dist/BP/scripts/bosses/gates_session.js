import{system as t,world as e}from"@minecraft/server"
import{every as n,safe as o,warnThrottled as r}from"../core/events.js"
import{addMoney as s,withMoneyReason as a}from"../core/money.js"
import{flow as i,formBusy as c,menu as u}from"../core/ui.js"
import{exempt as f}from"../anticheat/core.js"
import{bossById as d,formOf as p}from"./data.js"
import{fightOfEntity as y}from"./tracker.js"
import{bossSpot as l,fightFormOf as m,gateOfBoss as b,yawOf as h}from"./gates_data.js"
import{readyArena as g}from"./gates_arena.js"
import{blockAt as x,isOpen as w}from"./spot.js"
export const COUNTDOWN_S=3
export const ABANDON_S=30
export const GONE_S=5
export const RETURN_S=10
export const VANISH_CHECK_TICKS=2
const T=new Map
function k(t){try{return!!t?.isValid}catch{return!1}}function v(t){try{return e.getDimension(t)}catch{return}}function A(t){return e.getAllPlayers().find(e=>e.id===t)}export function bossFormNear(t,e,n,o){if(t&&e)try{return t.getEntities({location:e,maxDistance:n}).find(t=>{const e=p(t.typeId)
return e&&e.boss.id===o&&("fight"===e.kind||"between"===e.kind)})}catch{return}}export function sessionOf(t){return T.get(t)}export function arenaBusy(t){if(T.has(t))return!0
const e=g(t)
return!!e&&!!bossFormNear(v(e.dim),e.boss,e.radius,t)}export function inArena(t,e){if(!e?.isValid)return!1
try{if(e.dimension.id!==t.arena.dim)return!1
const n=e.getComponent("minecraft:health")
if(n&&n.currentValue<=0)return!1
const o=e.location
return Math.hypot(o.x-t.arena.boss.x,o.z-t.arena.boss.z)<=t.arena.radius&&Math.abs(o.y-t.arena.boss.y)<=t.arena.radius}catch{return!1}}function S(t,e,n){f(t,"move",60),t.teleport({x:e.x,y:e.y,z:e.z},{dimension:v(n),rotation:{x:0,y:e.ry??0}})}export function returnPoint(t){if(t.arena.ret)return{at:t.arena.ret,dim:t.arena.ret.dim}
const e=b(t.gate.boss)
return{at:{...l(e,t.gate,t.gate.rot),ry:t.gate.rot+180},dim:t.gate.dim}}export function leaveArena(t,e=[...T.values()].find(e=>e.players.has(t.id))){if(!e||!inArena(e,t))return!1
const n=returnPoint(e)
try{S(t,n.at,n.dim)}catch(t){return r("bosses.arena.return",t),!1}return e.players.delete(t.id),!0}function j(t,e){for(const n of t.players)A(n)?.sendMessage(e)}function z(t){for(const e of[...t.players]){const n=A(e)
n&&leaveArena(n,t)}}function N(t,e){!function(t,e){if(t.paid>0){const e=A(t.payerId)
e&&a("boss gate refund",()=>s(e,t.paid,!1)),t.paid=0}t.onRefund?.(),j(t,`§c${e} The price was given back.`)}(t,e),z(t),T.delete(t.boss)}export function startSession(e,n){const o=n.gate.boss,s=g(o)
if(!s)return"noarena"
if(arenaBusy(o))return"busy"
const a={boss:o,gate:{...n.gate},arena:s,payerId:e.id,paid:n.paid??0,onRefund:n.onRefund,players:new Set([e.id]),phase:"countdown",startedAt:t.currentTick,awayTicks:0,goneTicks:0}
try{S(e,s.spawn,s.dim)}catch(t){return r("bosses.arena.tp",t),"failed"}return T.set(o,a),$(a,3),a}export function joinSession(t,e){const n=T.get(e)
if(!n||"over"===n.phase||n.players.has(t.id))return!1
try{S(t,n.arena.spawn,n.arena.dim)}catch(t){return r("bosses.arena.join",t),!1}return n.players.add(t.id),!0}function I(t,e,n){for(const o of t.players)try{A(o)?.onScreenDisplay.setTitle(e,{subtitle:n,fadeInDuration:0,stayDuration:20,fadeOutDuration:5})}catch{}}function $(e,n){if(T.get(e.boss)!==e)return
const r=d(e.boss)?.name??"the boss"
if(n>0)return I(e,`§e${n}`,`§7${r}`),void t.runTimeout(o("bosses.arena.count",()=>$(e,n-1)),20)
I(e,"§cFIGHT!",`§7${r}`),function(e){const n=b(e.boss),r=m(n),s=v(e.arena.dim),a=e.arena.boss,i=d(e.boss)?.name??"boss"
for(let t=0;t<2;t++){const n=s&&x(s,{x:Math.floor(a.x),y:Math.floor(a.y)+t,z:Math.floor(a.z)})
if(!n)return N(e,`The arena's boss spawn is not loaded, so the ${i} could not come out.`)
if(!w(n))return N(e,`The arena's boss spawn is blocked, so the ${i} could not come out. Tell an admin.`)}const c=h({x:e.arena.spawn.x-a.x,z:e.arena.spawn.z-a.z})
let u
try{u=s.spawnEntity(r,{x:a.x,y:a.y,z:a.z},{initialRotation:c})}catch(t){return console.warn(`[SkyGen] bosses.arena: ${r}: ${t}`),N(e,`The game refused to spawn the ${i}.`)}try{u.setRotation({x:0,y:c})}catch{}Object.assign(e,{phase:"fight",entity:u,entityId:u.id,pos:{...a},fightAt:t.currentTick}),function(t,e,n){for(const o of e.bursts)try{t.spawnParticle(o,{x:n.x,y:n.y+1.5,z:n.z})}catch{}try{t.playSound(e.sound,n,{volume:1})}catch{}}(s,n,a),t.runTimeout(o("bosses.arena.vanish",()=>{T.get(e.boss)!==e||k(u)||bossFormNear(s,a,4,e.boss)||N(e,"The world removed the boss the moment it came out (Peaceful, or something that clears hostile mobs).")}),2)}(e)}function D(t){const e=v(t.arena.dim)
if(k(t.entity)){try{t.pos={...t.entity.location}}catch{}return t.entity}const n=y(t.entityId)
for(const o of[n&&void 0===n.closedAt?n.pos:void 0,t.pos].filter(Boolean)){const n=bossFormNear(e,o,8,t.boss)
if(n)return Object.assign(t,{entity:n,entityId:n.id,pos:{...n.location}}),n}return bossFormNear(e,t.arena.boss,t.arena.radius,t.boss)}function O(t){try{for(const e of v(t.arena.dim).getEntities({location:t.arena.boss,maxDistance:t.arena.radius+8})){const n=p(e.typeId)
n&&n.boss.id===t.boss&&e.remove()}}catch(t){r("bosses.arena.clear",t)}}function _(t,e){c(e)||i(e,()=>u(e,{title:"Fight Over",body:"§7You are sent back in §f10s§7 anyway.",buttons:[{text:"Leave Arena\n§7go back now",icon:"textures/ui/arrow_left",run:()=>leaveArena(e,t)}],closeText:"Stay a moment"}))}function F(e,n){e.phase="over",e.overAt=t.currentTick,j(e,n)
for(const t of e.players){const n=A(t)
n&&inArena(e,n)&&_(e,n)}}export function tickSessions(){const e=t.currentTick
for(const t of[...T.values()]){if("countdown"===t.phase)continue
if("over"===t.phase){(![...t.players].map(A).filter(e=>e&&inArena(t,e)).length||e-t.overAt>=200)&&(z(t),T.delete(t.boss))
continue}const n=d(t.boss)?.name??"boss",o=y(t.entityId),r=D(t)
if(t.goneTicks=r?0:t.goneTicks+20,o&&void 0!==o.closedAt&&!r||t.goneTicks>=100){F(t,`§aThe ${n} is defeated! §7Leave the arena now, or you are sent back in 10s.`)
continue}const s=[...t.players].map(A).filter(e=>e&&inArena(t,e))
t.awayTicks=s.length?0:t.awayTicks+20,t.awayTicks>=600&&(O(t),F(t,`§cNobody was left fighting the ${n}, so it went back through its gate.`))}}export function clearSessions(){T.clear()}let M=!1
export function initSessions(){M||(M=!0,n(20,"bosses.arena.tick",tickSessions))}