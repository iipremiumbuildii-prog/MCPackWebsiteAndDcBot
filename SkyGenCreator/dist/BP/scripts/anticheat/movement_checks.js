import{EntityDamageCause as t,system as e,world as n}from"@minecraft/server"
import{warnThrottled as o}from"../core/events.js"
import{checkCfg as i}from"./core.js"
import{cellAt as r,entityUnder as s,envAround as a,FAST_GROUND as f,hasAny as c,inLava as u,isSolidCell as l,onLiquidSurface as p,shortId as m,SOFT_LANDING as h,supported as d,underFeetTags as x}from"./movement_env.js"
import{cooled as k,explainedVertical as y,hit as j,IDS as w,resetSpeed as g,TELEPORT as b}from"./movement_state.js"
export const HIST=21
const v=new Map
export function jumpOf(t){const e=Math.max(-1,Math.min(255,Math.floor(Number(t)||0)))
let n=v.get(e)
return n||v.set(e,n=function(t){let e=.42+.1*(t+1),n=0,o=0
for(let t=0;t<4e3;t++)if(n+=e,e=.98*(e-.08),n>o&&(o=n),n<=0&&t>0)return{top:o,air:t+1}
return{top:o,air:4001}}(e)),n}export function checkHover(t,e,n,o,r){const s=i(w.fly),a=Math.max(0,jumpOf(e.jumpAmp).air-jumpOf(-1).air)
if(e.air<s.airTicks+a||e.hist.length<21||!k(e,w.fly,r))return
const f=e.hist[0]-n.y
f>=s.minDrop||d(t.dimension,n)||o.jesus&&p(t.dimension,n)||y(t,e,n,r)||j(e,r,w.fly,`${(e.air/20).toFixed(1)}s in the air, fell ${Math.max(0,f).toFixed(1)}`,{fallback:e.takeoff})}export function checkFrozen(t,e,n,o){if(++e.frozen<100||!k(e,w.fly,o))return
e.frozen=0
const i=t.dimension
d(i,n)||p(i,n)||y(t,e,n,o)||j(e,o,w.fly,`frozen ${5..toFixed(0)}s in the air`,{noSetback:!0})}export function checkHighJump(t,e,n,o){if(e.hjDone||!k(e,w.highjump,o))return
const r=jumpOf(e.jumpAmp).top*i(w.highjump).maxJumpPct/100,s=n.y-e.groundY
s<=r||y(t,e,n,o)||(e.hjDone=!0,j(e,o,w.highjump,`rose ${s.toFixed(2)} (max ${r.toFixed(2)})`,{fallback:e.takeoff}))}export function checkStep(t,e,n,o,s,a,f,c){if(o/a<i(w.step).stepTenths/10||s/a>.7||!k(e,w.step,c))return
const u=r(t.dimension,f.x,f.y+.05,f.z)
void 0!==u&&(u.isAir||u.isLiquid)&&(y(t,e,n,c)||j(e,c,w.step,`stepped up ${o.toFixed(2)}`,{fallback:f}))}export function noteTeleport(t,e){M(t,e,!0)}function M(t,e,n){for(t.jumps.push({t:e,far:n});t.jumps.length&&t.jumps[0].t<e-40;)t.jumps.shift()
if(t.jumps.length<3||!k(t,w.speed,e))return
const o=t.jumps.some(t=>t.far)
t.jumps=[],j(t,e,w.speed,"3 short teleports in 2s",{noSetback:o})}export function checkSpeed(t,e,n,o,r,s,a,u,l){const p=i(w.speed)
if(a&&o/r>.2&&l>=(e.groundProbeAt??0)&&(e.groundProbeAt=l+4,c(x(t.dimension,n),f)&&(e.fastUntil=l+40)),l<e.fastUntil)return void g(e)
for(o/r>2.5&&M(e,l,!1),e.win.push({h:o,w:s}),e.winH+=o,e.winW+=s;e.win.length>1&&e.winW-e.win[0].w>=20;){const t=e.win.shift()
e.winH-=t.h,e.winW-=t.w}const m=p.maxBps/20*(1+.2*(u.speed+1)),h=e.winW>0?e.winH/e.winW:0
e.over=e.winW>=10&&h>m?e.over+1:0,e.over<p.sustain||!k(e,w.speed,l)||(e.over=0,j(e,l,w.speed,`${(20*h).toFixed(1)} b/s (max ${(20*m).toFixed(1)})`))}export function runningFast(t){return!(t.winW<1)&&t.winH/t.winW*20>i(w.speed).maxBps/2}export function checkPhase(t,e,n,o,i,s,a,f){const c=t.dimension,u=Math.floor(n.x),p=Math.floor(n.y+.5),h=Math.floor(n.z),d=`${u},${p},${h}`,x=e.phaseIn
if(e.phaseIn=void 0,x&&k(e,w.phase,f)){const t=r(c,u,p,h)
if(l(t))return e.bodyCell=d,j(e,f,w.phase,`inside ${m(t.typeId)}`,{fallback:x.from})}if(o>=.6&&o<=b&&k(e,w.phase,f)){const t=function(t,e,n,o){const i=Math.ceil(Math.hypot(n.x-e.x,n.y-e.y,n.z-e.z)/.2)
if(o>i-1)return
let s,a,f=0,c=!1
for(let u=1;u<i;u++){const p=u/i,m=e.x+(n.x-e.x)*p,h=e.y+.5+(n.y-e.y)*p,d=e.z+(n.z-e.z)*p,x=`${Math.floor(m)},${Math.floor(h)},${Math.floor(d)}`
if(x!==s){s=x
const e=r(t,m,h,d)
c=l(e),c&&(a=e)}if(f=c?f+1:0,f>=o)return a}}(c,i,n,function(t,e){const n=.65*t*(1+.2*(e+1)),o=Math.max(.4,.71*n-.85)
return Math.floor(o/.2+1e-9)+1}(s,a))
if(t)return e.bodyCell=d,j(e,f,w.phase,`moved through ${m(t.typeId)}`,{fallback:i})}if(d===e.bodyCell)return
const y=e.bodyCell
e.bodyCell=d,void 0!==y&&k(e,w.phase,f)&&l(r(c,u,p,h))&&(e.phaseIn={from:{...i}})}export function checkJesus(t,e,n,o,a){const f=t.dimension
if(Math.abs(o)>=.35||!p(f,n)||u(f,n))return void(e.waterTicks=0)
e.waterTicks+=2
const c=i(w.jesus)
if(e.waterTicks<c.ticks||!k(e,w.jesus,a))return
if(e.waterTicks=0,d(f,n)||s(t,n))return
const l=/lava/.test(r(f,n.x,n.y-.1,n.z)?.typeId??"")?"lava":"water"
j(e,a,w.jesus,`walking on ${l}`)}export function landed(t,e,n,o,r,s){const f=Math.max(e.jumpAmp,r.jump)+1
o<i(w.nofall).minFall+f||r.resistance>=3||c(a(t.dimension,n),h)||e.fallHurtTick>=s-3||(e.pending={tick:s,due:s+4,fall:o,boost:f})}export function checkPendingFall(i,r,s,a){const f=r.pending
if(!f||a<f.due)return
if(r.pending=void 0,!s.nofall||r.fallHurtTick>=f.tick-3)return
if(r.hurtTick>=f.tick-20||!function(){try{return!1!==n.gameRules?.fallDamage}catch{return!1}}())return
const c=Math.max(1,Math.floor(f.fall-3-f.boost))
j(r,a,w.nofall,`fell ${f.fall.toFixed(1)} blocks, no damage`,{then:()=>function(n,i){e.run(()=>{try{n.isValid&&n.applyDamage(i,{cause:t.fall})}catch(t){o("ac.movement.nofall",t)}})}(i,c)})}export function bouncedOff(t,e){for(const n of[.2,.8,1.6]){const o=r(t,e.x,e.y-n,e.z)?.typeId??""
if(/slime|bed$/.test(o))return!0}return!1}