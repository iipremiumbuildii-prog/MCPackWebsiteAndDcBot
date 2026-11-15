import{system as e,world as t}from"@minecraft/server"
import{every as o,onBreakBefore as n,onInteractBefore as s,PRIORITY as r,safe as c}from"../core/events.js"
import{angleToBlock as a,clickAngle as i,distToBlock as l,distToCentre as f,FACE as u,faceHidden as b,sub as k}from"./blocks_geo.js"
import"./blocks_ores.js"
import{clockTick as p,measure as g,newCounter as d,record as m}from"./blocks_rate.js"
import{clickOrigins as y,forgetEyes as h,sampleEyes as A}from"./blocks_track.js"
import{checkCfg as E,flag as x,isChecked as R,isExempt as F,registerCheck as v}from"./core.js"
export{lagAllowance}from"./blocks_rate.js"
export const NUKER="blocks.nuker"
export const FAST_BREAK="blocks.fastbreak"
export const REACH="blocks.reach"
export const FAST_PLACE="blocks.fastplace"
export const SCAFFOLD="blocks.scaffold"
export const BREAK_ANGLE="blocks.breakangle"
export const AC_PRIORITY=r.GENS-5
const C=new Set(["minecraft:scaffolding"])
v({id:NUKER,name:"Nuker",group:"blocks",about:"Many blocks broken at once - more than any tool can break in two ticks.",defaults:{action:"block",burst:8},settings:[{key:"burst",label:"Max blocks in 0.1 s (2 ticks)",type:"slider",min:3,max:40,step:1}],init:G}),v({id:FAST_BREAK,name:"Fast Break",group:"blocks",about:"Breaking more blocks a second than the game allows, kept up for seconds.",defaults:{action:"block",bps:22,seconds:3},settings:[{key:"bps",label:"Max blocks per second (honest max 20)",type:"slider",min:10,max:60,step:1},{key:"seconds",label:"Averaged over (seconds)",type:"slider",min:1,max:10,step:1}],init:G}),v({id:REACH,name:"Block Reach",group:"blocks",about:"Breaking, placing or using a block too far from the player's eyes.",defaults:{action:"block",reach:7.5,interact:!0},settings:[{key:"reach",label:"Max reach (blocks, eyes to nearest edge)",type:"slider",min:5,max:15,step:.5},{key:"interact",label:"Also check using blocks (chests, doors, eggs)",type:"toggle"}],init:G}),v({id:FAST_PLACE,name:"Fast Place",group:"blocks",about:"Placing more blocks a second than the game allows, or many at once.",defaults:{action:"block",pps:22,seconds:2,burst:6},settings:[{key:"pps",label:"Max blocks per second (honest max 20)",type:"slider",min:8,max:60,step:1},{key:"seconds",label:"Averaged over (seconds)",type:"slider",min:1,max:10,step:1},{key:"burst",label:"Max blocks in 0.1 s (2 ticks)",type:"slider",min:3,max:30,step:1}],init:G}),v({id:SCAFFOLD,name:"Scaffold",group:"blocks",about:"Placing on a face the player cannot see, on air, or far off where they look.",defaults:{action:"alert",face:!0,air:!0,look:!0,angle:90,buffer:3},settings:[{key:"face",label:"Flag a hidden face",type:"toggle"},{key:"air",label:"Flag placing against air",type:"toggle"},{key:"look",label:"Flag placing away from the view",type:"toggle"},{key:"angle",label:"Max degrees off the view",type:"slider",min:60,max:180,step:5},{key:"buffer",label:"Hits within 3 s before a flag",type:"slider",min:1,max:10,step:1}],init:G}),v({id:BREAK_ANGLE,name:"Break Angle",group:"blocks",about:"Breaking blocks far off where the player looks (behind them).",defaults:{action:"alert",angle:100,buffer:3},settings:[{key:"angle",label:"Max degrees off the view",type:"slider",min:60,max:180,step:5},{key:"buffer",label:"Hits within 3 s before a flag",type:"slider",min:1,max:10,step:1}],init:G})
const _=new Map
function w(e){let t=_.get(e.id)
return t||(t={brk:d(),plc:d(),scaf:[],ang:[],ghost:new Map,v:new Map},_.set(e.id,t)),t}export function resetBlocksState(){_.clear(),h()}function L(t,o,n,s){const r=e.currentTick,c=t.v.get(n)
if(c&&c.tick===r)return c.block
const a=x(o,n,s)
return t.v.set(n,{tick:r,block:a}),a}function M(e){return!!e&&R(e)&&!F(e,"blocks")}function S(e){return F(e,"move")}function B(e){try{const t=e.getVelocity()
return Math.hypot(t.x,t.y,t.z)||0}catch{return 0}}function T(e){const t=function(e){try{const t=e.getComponent("minecraft:riding")
return t?t.entityRidingOn??!0:void 0}catch{return}}(e)
if(!t)return Math.min(3,2*B(e))
const o=Math.max(B(e),!0===t?0:B(t))
return Math.min(6,2*o)+1}function $(e,t,...o){let n=1/0
for(const e of t)for(const t of o)n=Math.min(n,l(e,t))
const s=E(REACH).reach+T(e)+(S(e)?3:0)
return n>s?`${n.toFixed(1)} > ${s.toFixed(1)}`:""}function K(e,t,o){return e.push(t),function(e,t){e.length&&e[e.length-1]>t&&(e.length=0)
let o=0
for(;o<e.length&&t-e[o]>=3e3;)o++
return o&&e.splice(0,o),e.length}(e,t)>=o}function P(t){const o=t.player
if(!M(o))return!1
const n=w(o),s=Date.now(),r=e.currentTick,c=t.block.location,i=()=>(t.cancel=!0,!0),l=y(o,r)
if(R(o,REACH)){const e=$(o,l.eyes,c)
if(e&&L(n,o,REACH,`break ${e} blocks`))return i()}if(!l.jumped&&!S(o)&&R(o,BREAK_ANGLE)){const e=E(BREAK_ANGLE),t=l.eyes[0],r=a(t,o.getViewDirection(),c)
if(f(t,c)>=2&&r>e.angle&&K(n.ang,s,e.buffer)&&L(n,o,BREAK_ANGLE,`${Math.round(r)} deg off the view`))return i()}const u=E(FAST_BREAK),b=g(n.brk,s,1e3*u.seconds,r)
return R(o,NUKER)&&b.burst>E(NUKER).burst+b.burstExtra&&L(n,o,NUKER,`${b.burst} blocks in 0.1 s`)||R(o,FAST_BREAK)&&b.rate>u.bps*u.seconds+b.rateExtra&&L(n,o,FAST_BREAK,`${(b.rate/u.seconds).toFixed(1)}/s over ${u.seconds} s`)?i():(m(n.brk,s,r),!1)}function H(t){const o=t.player
if(!M(o)||!R(o,REACH))return!1
const n=E(REACH)
if(!n.interact)return!1
const s=$(o,y(o,e.currentTick).eyes,t.block.location)
return!!s&&(!!(!1===t.isFirstEvent?"block"===n.action:L(w(o),o,REACH,`use ${s} blocks`))&&(t.cancel=!0,!0))}const N=e=>`${e.x},${e.y},${e.z}`
function D(e,t,o){e.ghost.set(N(t),o),e.ghost.size>32&&e.ghost.delete(e.ghost.keys().next().value)}function j(t){const o=t.player
if(!M(o))return
const n=w(o),s=Date.now(),r=e.currentTick,c=t.block
if(t.cancel)return D(n,c.location,s)
const a=C.has(t.permutationToPlace?.type?.id)?[]:function(e,t){const o=u[t]
if(!o)return[]
const n=k(e.location,o)
return e.isAir||e.isLiquid?[n]:[e.location,n]}(c,t.face),l=()=>{t.cancel=!0,D(n,c.location,s)},p=a.length?y(o,r):void 0
if(p&&R(o,REACH)){const e=$(o,p.eyes,...a,c.location)
if(e&&L(n,o,REACH,`place ${e} blocks`))return l()}const d=E(FAST_PLACE),h=g(n.plc,s,1e3*d.seconds,r)
if(R(o,FAST_PLACE)){if(h.burst>d.burst+h.burstExtra&&L(n,o,FAST_PLACE,`${h.burst} blocks in 0.1 s`))return l()
if(h.rate>d.pps*d.seconds+h.rateExtra&&L(n,o,FAST_PLACE,`${(h.rate/d.seconds).toFixed(1)}/s over ${d.seconds} s`))return l()}if(p&&R(o,SCAFFOLD)){const e=E(SCAFFOLD),r=function(e,t,o,n,s,r,c){if(n.air&&1===o.length&&!function(e,t,o){const n=e.ghost.get(N(t))
return void 0!==n&&n<=o&&o-n<1500}(s,o[0],r)&&function(e,t){try{return e.getBlock(t)}catch{return}}(t.dimension??t.block.dimension,o[0])?.isAir)return"placed against air"
if(!c)return""
const a=e.getHeadLocation(),l=T(e),k=o.map(o=>function(e,t,o,n){if("Up"===o||"Down"===o||!u[o])return!1
const s=e.location,r=t.y+1
if(s.y<r-.5||s.y>r+1.3)return!1
const c=.8+n
return Math.abs(s.x-(t.x+.5))<=c&&Math.abs(s.z-(t.z+.5))<=c}(e,o,t.face,l)),p=[]
if(n.face&&o.every((e,o)=>!k[o]&&b(a,e,t.face,t.faceLocation,.3+l))&&p.push(`hidden ${t.face} face`),n.look&&o.every(e=>f(a,e)>=2)){const s=e.getViewDirection()
let r=1/0,c=0
o.forEach((e,o)=>{const l=i(a,s,e,t.faceLocation),f=l-(k[o]?Math.max(n.angle,150):n.angle)
f<r&&([r,c]=[f,l])}),r>0&&p.push(`${Math.round(c)} deg off the view`)}return p.join(", ")}(o,t,a,e,n,s,!p.jumped&&!S(o))
if(r&&K(n.scaf,s,e.buffer)&&L(n,o,SCAFFOLD,r))return l()}m(n.plc,s,r)}function O(){p(),E(REACH).on||E(SCAFFOLD).on||E(BREAK_ANGLE).on?A(t.getAllPlayers(),e.currentTick):h()}let I=!1
function G(){I||(I=!0,o(1,"ac.blocks.tick",O),n(AC_PRIORITY,P,"ac.blocks.break"),s(AC_PRIORITY,H,"ac.blocks.use"),t.beforeEvents.playerPlaceBlock.subscribe(c("ac.blocks.place",j)),t.afterEvents.playerLeave.subscribe(e=>{_.delete(e.playerId),h(e.playerId)}))}