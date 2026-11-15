import{system as e,world as t}from"@minecraft/server"
import{warnThrottled as n}from"../core/events.js"
import{flag as o}from"./core.js"
import{cellAt as r,entityUnder as i,envAround as s,hasAny as u,isSolidCell as c,VERTICAL_REASONS as a}from"./movement_env.js"
export const IDS={fly:"movement.fly",speed:"movement.speed",highjump:"movement.highjump",step:"movement.step",phase:"movement.phase",jesus:"movement.jesus",nofall:"movement.nofall"}
export const TELEPORT=8
export const VANILLA_JUMP=1.252
export const COOLDOWN=20
const f=new Map
export function newState(e,t){const n={cool:{},graceAll:0,graceV:0,fastUntil:0,skipUntil:0,setbackAt:-1e3,hurtTick:-1e3,fallHurtTick:-1e3,jumps:[],queue:[]}
return rebase(n,e,t),n}export function getState(e){return f.get(e)}export function putState(e,t){f.set(e,t)}export function rebase(e,t,n){(e.dimId!==n||e.last&&dist(e.last,t)>8)&&(e.safe=void 0),e.last={x:t.x,y:t.y,z:t.z},e.dimId=n,e.idle=0,e.burst=void 0,e.ground=!0,e.takeoff=void 0,resetAir(e,t.y),resetSpeed(e),e.bodyCell=void 0,e.phaseIn=void 0,e.waterTicks=0,e.fakeGround=0,e.flying=0,e.frozen=0,e.pending=void 0,e.queue=[]}export function resetAir(e,t){e.groundY=t,e.peakY=t,e.air=0,e.hist=[],e.hjDone=!1,e.prevDy=0,e.jumpAmp=-1}export function resetSpeed(e){e.win=[],e.winH=0,e.winW=0,e.over=0}export function dist(e,t){return Math.hypot(e.x-t.x,e.y-t.y,e.z-t.z)}export function stateOf(e){return f.get(e?.id)}export function forgetMovement(e){void 0===e?f.clear():f.delete(e)}export function pruneMovement(){if(!f.size)return
const e=new Set(t.getAllPlayers().map(e=>e.id))
for(const t of f.keys())e.has(t)||f.delete(t)}export function noteHurt(t,n){const o=f.get(t)
if(!o)return
const r=e.currentTick
o.hurtTick=r,n&&(o.fallHurtTick=r)}export function fallenSoFar(e){const t=f.get(e?.id)
if(!t||t.ground)return 0
try{return Math.max(0,t.peakY-e.location.y)}catch{return 0}}function p(t,o,i,s){if(i-o.setbackAt<5)return!1
const u=t.location,a=t.dimension,f=(e,t)=>e&&(void 0===e.dimId||e.dimId===o.dimId)&&dist(e,u)<=t&&function(e,t){return!c(r(e,t.x,t.y+.1,t.z))&&!c(r(e,t.x,t.y+1.5,t.z))}(a,e)
let p
if(f(o.safe,48)?p=o.safe:f(o.takeoff,400)?p=o.takeoff:f(s,48)&&(p=s),!p)return!1
o.setbackAt=i,o.skipUntil=i+4
const l={x:p.x,y:p.y,z:p.z}
return e.run(()=>{try{t.isValid&&t.teleport(l,{dimension:t.dimension,keepVelocity:!1})}catch(e){n("ac.movement.setback",e)}}),!0}export function hit(e,t,n,o,r={}){e.cool[n]=t+20,e.queue.push({id:n,detail:o,...r})}export function flushQueue(e,t,n,r){if(!t.queue.length)return!1
const i=t.queue
if(t.queue=[],r)return!1
let s=!1
for(const r of i)o(e,r.id,r.detail)&&(r.then?r.then():!r.noSetback&&p(e,t,n,r.fallback)&&(s=!0))
return s}export function cooled(e,t,n){return n>=(e.cool[t]??0)}export function explainedVertical(e,t,n,o){const r=s(e.dimension,n)
return!(!u(r,a)&&!i(e,n)||(t.graceV=Math.max(t.graceV,o+20),resetAir(t,n.y),0))}