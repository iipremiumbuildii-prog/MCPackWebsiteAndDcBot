import{system as t,world as e}from"@minecraft/server"
import{every as r,safe as s,warnThrottled as n}from"../core/events.js"
import{err as o,formBusy as a}from"../core/ui.js"
import{isBossGate as i,noteGateTap as c}from"./gate_ids.js"
import{openGateEdit as u}from"./gates_admin.js"
import{showGateMenu as f}from"./gates_menu.js"
import{scanGates as p,sweepGoneNear as m}from"./gates_remove.js"
import{initSessions as g}from"./gates_session.js"
import{allGates as h,ensureGate as l,forgetMissing as y,gateRecordOf as b,isGoneGate as d,spotLoaded as T}from"./gates_store.js"
export const WATCH_TICKS=40
export const WATCH_RADIUS=48
const v=new Map
export function onGateTapped(e,r){if(!e?.isValid||!i(r))return!1
const s=t.currentTick
if(s-(v.get(e.id)??-1e9)<10)return!1
if(v.set(e.id,s),a(e))return!1
let n=!1
try{n=r.isValid}catch{n=!1}if(!n)return!1
if(d(r))return r.remove(),o(e,"This gate was taken down by an admin."),!1
const c=b(r)
return!!c&&(f(e,c,u),!0)}function x(t,e){return t.some(t=>{try{return t.dimension.id===e.dim&&Math.hypot(t.location.x-e.x,t.location.z-e.z)<=48}catch{return!1}})}export function watchGates(){const t={},r=e.getAllPlayers()
for(const e of h())x(r,e)?T(e)&&(t[e.id]=l(e)):y(e.id)
return m(t=>x(r,t)),p(r,48),t}let E=!1
export function initGates(){if(E)return
E=!0,g(),e.beforeEvents.playerInteractWithEntity.subscribe(s("bosses.gates.tap",e=>{if(!i(e.target))return
e.cancel=!0
const{player:r,target:n}=e
c(r.id,t.currentTick),t.run(s("bosses.gates.open",()=>onGateTapped(r,n)))})),e.afterEvents.playerInteractWithEntity.subscribe(s("bosses.gates.tapAfter",t=>onGateTapped(t.player,t.target)))
const o=e.beforeEvents
o.entityHurt&&o.entityHurt.subscribe(s("bosses.gates.hurt",t=>{i(t.hurtEntity)&&(t.cancel=!0)})),e.afterEvents.entityHurt.subscribe(s("bosses.gates.heal",t=>{i(t.hurtEntity)&&function(t){try{const e=t.getComponent("minecraft:health")
e&&e.currentValue<e.effectiveMax&&e.resetToMaxValue()}catch{}}(t.hurtEntity)})),r(40,"bosses.gates.watch",()=>{try{watchGates()}catch(t){n("bosses.gates.watch",t)}})}