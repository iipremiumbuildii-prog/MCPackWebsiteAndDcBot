import{checkCfg as e,isExempt as a}from"./core.js"
import{bouncedOff as i,checkFrozen as t,checkHighJump as n,checkHover as r,checkJesus as o,checkPendingFall as l,checkPhase as s,checkSpeed as m,checkStep as d,HIST as f,landed as p,noteTeleport as u,runningFast as y}from"./movement_checks.js"
import{cellAt as g,entityUnder as c,groundTags as h,isRiding as x,isSolidCell as v,moveEffects as j,onLiquidSurface as A,supported as M}from"./movement_env.js"
import{cooled as k,explainedVertical as z,flushQueue as G,getState as V,hit as b,IDS as I,newState as S,putState as _,rebase as F,resetAir as U,resetSpeed as w,TELEPORT as D}from"./movement_state.js"
export{fallenSoFar,forgetMovement,IDS,noteHurt,pruneMovement,stateOf,TELEPORT,VANILLA_JUMP}from"./movement_state.js"
export function trackPlayer(L,O,P,T=1){const Y=L.location,C=L.dimension,E=V(L.id)
if(!E)return _(L.id,S(Y,C.id))
if(E.dimId!==C.id||P<E.skipUntil)return F(E,Y,C.id)
const H=!0===L.isOnGround,J=!0===L.isClimbing,N=j(L),R=!0===L.isFlying,W=L.isGliding?40:x(L)||L.isSleeping||L.isInWater||L.isSwimming?20:0
W&&(E.graceAll=Math.max(E.graceAll,P+W)),a(L,"move")&&(E.graceAll=Math.max(E.graceAll,P+1)),(N.levitation>=0||N.slowFalling>=0)&&(E.graceV=Math.max(E.graceV,P+40)),J&&(E.graceV=Math.max(E.graceV,P+10)),N.jump>=0&&(E.jumpSeenAmp=N.jump,E.jumpSeenUntil=P+20)
const q=N.jump>=0?N.jump:P<(E.jumpSeenUntil??0)?E.jumpSeenAmp:-1
if(G(L,E,P,P<E.graceAll))return F(E,Y,C.id)
const B=E.last,K=Y.x-B.x,Q=Y.y-B.y,X=Y.z-B.z,Z=Math.hypot(K,X),$=Math.hypot(Z,Q)
if($>D)return F(E,Y,C.id),void(O.speed&&P>=E.graceAll&&!R&&u(E,P))
const ee=$>1e-4,ae=Math.min(E.idle,10),ie=(ee?ae+1:1)*T
ee&&ae>0&&(E.burst={at:P,span:ae+1})
const te=E.burst&&P-E.burst.at<=3?Math.max(ie,E.burst.span*T):ie
E.idle=ee?0:Math.min(E.idle+1,1e3),E.last={x:Y.x,y:Y.y,z:Y.z},R?(E.flying++,O.fly&&e(I.fly).survivalFlight&&E.flying>=10&&k(E,I.fly,P)&&P>=E.graceAll&&(b(E,P,I.fly,"flying in survival"),E.flying=0),E.flyGrace=P+20):E.flying=0
const ne=P<E.graceAll||P<(E.flyGrace??0),re=ne||P<E.graceV
if(ne)return U(E,Y.y),w(E),E.jumps=[],E.bodyCell=void 0,E.phaseIn=void 0,E.waterTicks=0,E.fakeGround=0,E.frozen=0,E.pending=void 0,E.takeoff=H?{x:Y.x,y:Y.y,z:Y.z,dimId:C.id}:void 0,void(E.ground=H)
let oe=H
if(!H||E.ground||re||J||!(E.air>=10)||M(C,Y)||O.jesus&&A(C,Y)||c(L,Y)||(oe=!1),oe&&!E.ground){const e=h(L,Y)
e.has("slime")||e.has("bed")?E.graceV=Math.max(E.graceV,P+60):O.nofall&&!re&&p(L,E,Y,E.peakY-Y.y,N,P)}l(L,E,O,P),O.speed&&m(L,E,Y,Z,te,T,H,N,P),O.phase&&ee&&s(L,E,Y,$,B,te,N.speed,P),re||oe||J?(oe&&O.step&&!re&&E.ground&&Q>0&&Q<=3&&d(L,E,Y,Q,Z,te,B,P),U(E,Y.y),E.frozen=0,oe&&(E.takeoff={x:Y.x,y:Y.y,z:Y.z,dimId:C.id})):ee?(E.frozen=0,E.air++,E.jumpAmp=Math.max(E.jumpAmp,q),E.prevDy<-.3&&Q>.05&&i(C,Y)?(E.graceV=Math.max(E.graceV,P+60),U(E,Y.y)):(E.peakY=Math.max(E.peakY,Y.y),E.hist.push(Y.y),E.hist.length>f&&E.hist.shift(),E.prevDy=Q/ie,O.fly&&r(L,E,Y,O,P),O.highjump&&n(L,E,Y,P))):O.fly&&t(L,E,Y,P),!O.jesus||1&P||o(L,E,Y,Q,P),H&&P>=(E.probeAt??0)&&(E.probeAt=P+5,M(C,Y)?(E.fakeGround=0,y(E)||v(g(C,Y.x,Y.y+.5,Y.z))||(E.safe={x:Y.x,y:Y.y,z:Y.z,dimId:C.id})):!O.fly||!e(I.fly).fakeGround||re||O.jesus&&A(C,Y)||(E.fakeGround++,E.fakeGround>=10&&k(E,I.fly,P)&&(E.fakeGround=0,z(L,E,Y,P)||b(E,P,I.fly,"standing on air")))),E.ground=oe}