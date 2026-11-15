import{system as e,world as t}from"@minecraft/server"
import{command as o}from"../core/cmd.js"
import{err as r,info as n}from"../core/ui.js"
import{setIdleKeepAlive as a}from"../world/antiidle.js"
import{combatSecondsLeft as i,inCombat as s}from"../world/combat.js"
import{requestTeleport as f}from"../world/warps.js"
import{inDuel as c}from"../pvp/duels.js"
import{BOSSES as d}from"../bosses/data.js"
import{inArena as u,sessionOf as p}from"../bosses/gates_session.js"
import{AFK_PREFIX as m,afkIntervalSeconds as l,afkZoneAt as k}from"./afk.js"
import{canEarn as g}from"./activity.js"
import{destOf as A}from"./area.js"
import{afkCfg as v,clock as y,getAfkZone as F,listAfkZones as K,setAfkCfg as w}from"./store.js"
const b=new Map
export function afkDestination(){const e=v().destination
return e&&F(e)||K()[0]}export function setAfkDestination(e){w({destination:e||void 0})}export function inBossArena(e){for(const t of d){const o=p(t.id)
if(o&&o.players?.has(e.id)&&u(o,e))return!0}return!1}export function afkRefusal(e){return afkDestination()?s(e)?`You are in combat - you can go AFK in §f${i(e)}s§c.`:c(e)?"You cannot go AFK during a duel.":inBossArena(e)?"You cannot go AFK in a boss arena. Finish or leave the fight first.":void 0:"There is no AFK area yet. An admin makes one under Admin > Rewards & Events > AFK Zones."}export function afkSession(e){return b.get(e.id)}export function toggleAfk(t){const o=b.get(t.id)
if(o?.active)return b.delete(t.id),n(t,"AFK stopped - taking you back."),f(t,o.back,"where you were"),{ok:!0,text:"stopped"}
if(o)return b.delete(t.id),n(t,"AFK cancelled."),{ok:!0,text:"cancelled"}
if(k(t))return n(t,"You are already in the AFK area - rewards are running. Walk out to stop."),{ok:!0,text:"already"}
const a=afkRefusal(t)
if(a)return r(t,a),{ok:!1,text:a}
const i=afkDestination()
return b.set(t.id,{back:{dim:t.dimension.id,pos:{...t.location},rot:{...t.getRotation()}},zoneId:i.id,until:e.currentTick+400+200,active:!1}),g(t)||n(t,"Note: creative, spectator and vanished players get no AFK rewards."),f(t,A(i),`${i.name} (AFK)`),{ok:!0,text:"going"}}export function tickAfkSessions(t){if(!b.size)return
const o=e.currentTick,r=new Map(t.map(e=>[e.id,e]))
for(const[e,t]of b){const n=r.get(e)
if(!n){b.delete(e)
continue}const a=k(n)
t.active?a||(b.delete(e),n.sendMessage(`${m}§7You left the AFK area - AFK stopped.`)):a?(t.active=!0,n.sendMessage(`${m}§7You are AFK. A reward every §f${y(l())}§7 while you stay here. §f/afk§7 again takes you back.`)):o>t.until&&b.delete(e)}}a(e=>!!k(e)),t.afterEvents.playerLeave.subscribe(e=>b.delete(e.playerId)),o({name:"afk",description:"Go to the AFK area for AFK rewards (again: go back)"},e=>{toggleAfk(e.player)})
