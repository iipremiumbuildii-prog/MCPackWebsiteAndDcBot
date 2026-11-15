import{Difficulty as e,system as t,world as o}from"@minecraft/server"
import{addMoney as n,canAfford as s,fmtMoney as a,getMoney as r,takeMoney as i,withMoneyReason as c}from"../core/money.js"
import{isAdmin as d}from"../core/perm.js"
import{bossById as l}from"./data.js"
import{fightFormOf as f,gateOfBoss as g}from"./gates_data.js"
import{arenaMissing as u,readyArena as h}from"./gates_arena.js"
import{onGateRemoved as m}from"./gates_remove.js"
import{arenaBusy as p,joinSession as y,sessionOf as b,startSession as $}from"./gates_session.js"
import{costOf as w}from"./gates_store.js"
const j=new Map
export function cooldownLeft(e){const o=j.get(e.id)
if(void 0===o)return 0
const n=20*w(e).cooldown-(t.currentTick-o)
return n>0?Math.ceil(n/20):0}export function costText(e){const t=w(e).price
return t>0?a(t):"free"}export function canJoin(e,t){const o=b(t.boss)
return!!o&&o.gate.id===t.id&&"over"!==o.phase&&w(t).bring&&!o.players.has(e.id)}export function challengeStatus(t,n){if(function(){try{return o.getDifficulty()===e.Peaceful}catch{return!1}}())return{code:"peaceful",line:"§cPeaceful world"}
if(!h(n.boss))return{code:"noarena",line:"§cno arena set yet"}
if(p(n.boss))return{code:"busy",line:"§cfight in progress"}
const i=cooldownLeft(n)
if(i>0)return{code:"cooldown",line:`§ecooldown ${i}s`}
const c=w(n).price
return c>0&&!s(t,c)?{code:"cost",line:`§cyou have ${a(r(t))}`}:{code:"ready",line:"§aready - teleports you"}}function x(e,t,o){const n=l(t.boss),s=n?.name??"boss"
return"peaceful"===o?"§cBosses can't be challenged on Peaceful - the game removes hostile mobs there. Switch the world to Easy or harder (Settings > Game > Difficulty).":"noarena"===o?`§cThe ${s} has no arena yet, so it can't be challenged.${d(e)?` Set ${u(t.boss).join(" and ")} in Admin > Classes & PvP > Bosses > Boss Gates > ${s} > Arena.`:" Ask an admin to set it up."}`:"busy"===o?`§cSomeone is already fighting the ${s} in its arena. Try again when that fight is over.`:"cooldown"===o?`§cThe gate is still closing. Challenge it again in ${cooldownLeft(t)}s.`:"cost"===o?`§cA challenge costs ${costText(t)} and you have ${a(r(e))}.`:"failed"===o?`§cThe teleport to the ${s}'s arena failed. Nothing was taken; tell an admin if it keeps failing.`:"§cThis gate can't be challenged right now."}export function challengeGate(e,s){const r=g(s?.boss),d=l(s?.boss)
if(!(r&&d&&f(r)&&e?.isValid))return"none"
const u=challengeStatus(e,s)
if("ready"!==u.code)return e.sendMessage(x(e,s,u.code)),u.code
const h=w(s).price
if(h>0&&!c("boss gate",()=>i(e,h)))return e.sendMessage(x(e,s,"cost")),"cost"
j.set(s.id,t.currentTick)
const m=()=>j.delete(s.id),p=$(e,{gate:s,paid:h,onRefund:m})
if("string"==typeof p)return m(),h>0&&c("boss gate refund",()=>n(e,h,!1)),e.sendMessage(x(e,s,p)),p
e.sendMessage(`§d${r.name} opens${h>0?` (§f${a(h)}§d paid)`:""} - you are pulled into the ${d.name}'s arena! §fEveryone who damages it gets drops for their own class.`)
const y=w(s).bring?" §fTap the gate and pick Join Fight to go too.":""
try{const t=o.getDimension(s.dim)
for(const o of t.getPlayers({location:{x:s.x,y:s.y,z:s.z},maxDistance:24}))o.id!==e.id&&o.sendMessage(`§d${e.name} challenged the ${d.name} at its gate!${y}`)}catch{}return"ok"}export function joinGateFight(e,t){if(!canJoin(e,t))return e.sendMessage("§cThat fight can't be joined now."),!1
const o=y(e,t.boss)
return o&&e.sendMessage(`§dYou join the fight against the ${l(t.boss)?.name??"boss"}!`),o}export function forgetGate(e){j.delete(e)}m(forgetGate)
