import{system as e,world as n}from"@minecraft/server"
import{every as t,safe as o,warnThrottled as r}from"../core/events.js"
import{addMoney as i,canAfford as a,fmtMoney as d,takeMoney as s}from"../core/money.js"
import{addStat as u,getStat as c,setBoardValue as l}from"../core/stats.js"
import{err as f,flow as m,info as p,menu as h,ok as g}from"../core/ui.js"
import{parseAmount as w}from"../core/util.js"
import{inCombat as $}from"../world/combat.js"
import{applyKit as v,getKit as b}from"../world/kits.js"
import{claimArena as y,firstFreeArena as x,getArena as k,isArenaBusy as T,isArenaReady as q,releaseArena as D}from"./arenas.js"
import{pvp as M}from"./config.js"
import{dropStash as N,restoreStash as I,returnDrops as Y,stashInventory as j,sweepDrops as E}from"./inv.js"
import{acExempt as S}from"../anticheat/movement_exempt.js"
const R=new Map,W=new Map,A=new Map,F=new Map,L=new Map
let V=1
export function inDuel(e){const n="string"==typeof e?e:e?.id
return!!n&&(A.has(n)||F.has(n))}export function duelRecord(e){return{wins:c(e,"duelWins"),losses:c(e,"duelLosses")}}export function incomingRequest(e){return R.get(e)}function z(e){if(R.has(e))return!0
for(const n of R.values())if(n.fromId===e)return!0
return!1}function C(e){const n=A.get(e)
return void 0===n?void 0:W.get(n)}function G(e){return n.getAllPlayers().find(n=>n.id===e)}function H(e,n){try{e.onScreenDisplay.setActionBar(n)}catch(e){r("pvp.duel.actionbar",e)}}export function challenge(n,t,o){const r=M()
if(!r.duelsEnabled)return f(n,"Duels are turned off.")
if(!t?.isValid)return f(n,"That player is not online.")
if(t.id===n.id)return f(n,"You cannot duel yourself.")
if(inDuel(n))return f(n,"You are already in a duel.")
if(inDuel(t))return f(n,`${t.name} is already in a duel.`)
if($(n))return f(n,"You cannot start a duel while you are in combat.")
if($(t))return f(n,`${t.name} is in combat right now.`)
if(z(n.id))return f(n,"You already have a duel request pending.")
if(z(t.id))return f(n,`${t.name} already has a duel request pending.`)
const i=e.currentTick-(L.get(n.id)??-300)
if(i<300)return f(n,`Wait ${Math.ceil((300-i)/20)}s before challenging anyone again.`)
const s=void 0===o||""===o?0:w(o)
if(!Number.isFinite(s)||s<0)return f(n,`"${o}" is not a valid wager.`)
if(s>r.duelMaxWager)return f(n,`The most you can wager is ${d(r.duelMaxWager)}.`)
if(s>0&&!a(n,s))return f(n,"You cannot afford that wager.")
if(s>0&&!a(t,s))return f(n,`${t.name} cannot afford that wager.`)
const u=x()
if(!u)return f(n,"There is no free duel arena right now.")
const c={fromId:n.id,fromName:n.name,toId:t.id,toName:t.name,wager:s,arenaName:u.name,expires:e.currentTick+20*Math.max(5,r.duelRequestSeconds)}
R.set(t.id,c),L.set(n.id,e.currentTick),g(n,`Duel request sent to ${t.name}${s?` for ${d(s)}`:""}. It expires in ${r.duelRequestSeconds}s.`),t.sendMessage(`§8[§c⚔§8] §e${n.name}§7 challenged you to a duel${s?` for §a${d(s)}`:""}§7. §f/duelaccept§7 or §f/dueldeny§7.`),m(t,e=>openRequestForm(e,c))}export function openRequestForm(e,n){return h(e,{title:"Duel Request",body:`§e${n.fromName}§7 wants to duel you.\n\n§7Wager: §f${n.wager?d(n.wager):"none"}\n§7Arena: §f${n.arenaName}\n§7Expires in §f${M().duelRequestSeconds}s§7.`,buttons:[{text:"§aAccept",icon:"textures/ui/confirm",run:e=>acceptDuel(e)},{text:"§cDeny",icon:"textures/ui/cancel",run:e=>denyDuel(e)}]})}export function acceptDuel(t){const o=R.get(t.id)
if(!o)return f(t,"You have no duel request to accept.")
if(R.delete(t.id),!M().duelsEnabled)return f(t,"Duels are turned off.")
const a=G(o.fromId)
if(!a)return f(t,`${o.fromName} is no longer online.`)
if(inDuel(a))return f(t,`${o.fromName} is already in a duel.`)
if(inDuel(t))return f(t,"You are already in a duel.")
const u=k(o.arenaName),c=u&&q(u)&&!T(u.name)?u:x()
return c?function(t,o,a,u){if(a>0){if(!s(t,a))return f(t,"You can no longer afford that wager."),f(o,`${t.name} can no longer afford that wager.`)
if(!s(o,a))return i(t,a,!1),f(o,"You can no longer afford that wager."),f(t,`${o.name} can no longer afford that wager.`)}const c=M(),l=u.kit?b(u.kit):void 0
u.kit&&!l&&r("pvp.duel.kit",new Error(`arena "${u.name}" names a kit "${u.kit}" that no longer exists`))
const m={id:V++,arenaName:u.name,kitName:l?u.kit:void 0,wager:a,a:B(t),b:B(o),phase:"countdown",countdownEndsAt:e.currentTick+20*Math.max(1,c.duelCountdownSeconds),deadline:0,shown:void 0}
W.set(m.id,m),A.set(t.id,m.id),A.set(o.id,m.id),y(u.name,m.id),l&&(j(t),v(t,l),j(o),v(o,l))
const p=n.getDimension(u.dim)
return S(t,"move",40),S(o,"move",40),t.teleport(u.a,{dimension:p,facingLocation:u.b}),o.teleport(u.b,{dimension:p,facingLocation:u.a}),void n.sendMessage(`§8[§c⚔§8] §e${t.name}§7 vs §e${o.name}${a?`§7 for §a${d(2*a)}`:""}§7!`)}(a,t,o.wager,c):f(t,"There is no free duel arena right now.")}export function denyDuel(e){const n=R.get(e.id)
if(!n)return f(e,"You have no duel request to deny.")
R.delete(e.id),g(e,`You denied ${n.fromName}'s duel request.`)
const t=G(n.fromId)
t&&p(t,`${e.name} denied your duel request.`)}function B(e){return{id:e.id,name:e.name,home:{dim:e.dimension.id,pos:{...e.location},rot:{...e.getRotation()}}}}function P(e,t,o){if(!W.has(e.id))return
if(W.delete(e.id),A.delete(e.a.id),A.delete(e.b.id),D(e.arenaName),void 0===t){const t="quit"===o?"both fighters left":"ran out of time"
return n.sendMessage(`§8[§c⚔§8] §7The duel between §e${e.a.name}§7 and §e${e.b.name}§7 ${t}. Draw - wagers refunded.`),_(e,e.a,{owed:e.wager,refund:!0}),void _(e,e.b,{owed:e.wager,refund:!0})}const r=e.a.id===t?e.a:e.b,i=e.a.id===t?e.b:e.a,a=2*e.wager,s="quit"===o?` §8(${i.name} left the game)`:"reset"===o?` §8(${i.name} was reset by an admin)`:""
n.sendMessage(`§8[§c⚔§8] §e${r.name}§7 beat §e${i.name}§7 in a duel${a?` and won §a${d(a)}`:""}§7.${s}`),_(e,r,{owed:a,heal:!0,win:!0}),_(e,i,{dead:"death"===o,loss:!0})}function _(e,n,t){const o=G(n.id)
o&&(t.win?l(o,"duelWins",u(o,"duelWins",1)):t.loss&&u(o,"duelLosses",1))
const r={home:n.home,kit:!!e.kitName,owed:t.owed??0,heal:!!t.heal,refund:!!t.refund}
!o||t.dead?F.set(n.id,r):J(o,r)}function J(e,t){F.delete(e.id),t.kit&&I(e),Y(e),t.owed>0&&i(e,t.owed,!t.refund),t.heal&&e.getComponent("minecraft:health")?.resetToMaxValue()
try{S(e,"move",40),e.teleport(t.home.pos,{dimension:n.getDimension(t.home.dim),rotation:t.home.rot})}catch(e){r("pvp.duel.return",e)}}function K(e,n="quit"){for(const[n,t]of[...R])t.fromId!==e&&t.toId!==e||R.delete(n)
const t=C(e)
t&&P(t,(t.a.id===e?t.b:t.a).id,n)}t(10,"pvp.duels",()=>{W.size&&function(){const n=M()
for(const t of[...W.values()]){const o=G(t.a.id),r=G(t.b.id)
if(!o||!r){if(t.absentSince??=e.currentTick,e.currentTick-t.absentSince<200)continue
P(t,o||r?o?t.a.id:t.b.id:void 0,"quit")
continue}if(t.absentSince=void 0,"countdown"===t.phase){const i=Math.ceil((t.countdownEndsAt-e.currentTick)/20)
if(i>0){i!==t.shown&&(t.shown=i,H(o,`§e§l${i}`),H(r,`§e§l${i}`))
continue}t.phase="fight",t.shown=void 0,t.deadline=e.currentTick+20*Math.max(10,n.duelTimeLimitSeconds),H(o,"§c§lFIGHT!"),H(r,"§c§lFIGHT!")
continue}if(e.currentTick>=t.deadline){P(t,void 0,"time")
continue}const i=Math.ceil((t.deadline-e.currentTick)/20)
i<=10&&i!==t.shown&&(t.shown=i,H(o,`§7Time left: §c${i}s`),H(r,`§7Time left: §c${i}s`))}}(),R.size&&function(){for(const[n,t]of[...R]){if(e.currentTick<t.expires)continue
R.delete(n)
const o=G(t.fromId),r=G(t.toId)
o&&p(o,`Your duel request to ${t.toName} expired. Nothing was charged.`),r&&p(r,`${t.fromName}'s duel request expired.`)}}()}),n.afterEvents.entityDie.subscribe(o("pvp.duel.die",e=>{const n=e.deadEntity
if("minecraft:player"!==n?.typeId)return
const t=C(n.id)
if(!t)return
const o=t.a.id===n.id?t.b:t.a
E(n.dimension,n.location,n.id,!!t.kitName,()=>function(e){if(F.has(e))return
const n=G(e)
n&&Y(n)}(n.id)),P(t,o.id,"death")})),n.beforeEvents.playerLeave.subscribe(o("pvp.duel.leave",n=>{const t=n.player.id
L.delete(t),(A.has(t)||z(t))&&e.run(()=>K(t))}))
export function removeFromDuels(e){L.delete(e),N(e),K(e,"reset"),F.delete(e),N(e)}n.afterEvents.playerSpawn.subscribe(o("pvp.duel.respawn",n=>{const t=n.player
F.has(t.id)&&e.run(()=>{const e=F.get(t.id)
e&&t.isValid&&J(t,e)})}))
