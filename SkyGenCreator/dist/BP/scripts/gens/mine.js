import{BlockPermutation as e,GameMode as t,system as n,world as r}from"@minecraft/server"
import{every as o,onBreakBefore as i,PRIORITY as c,safe as s,warnThrottled as a}from"../core/events.js"
import{isAdmin as d}from"../core/perm.js"
import{addStat as u}from"../core/stats.js"
import{err as l}from"../core/ui.js"
import{parsePosKey as p,posKey as m,prettyId as f}from"../core/util.js"
import{forgetDropPlayer as g,giveBlockDrops as k,handleDrops as y,hasDropHandlers as b,itemIdsAt as h}from"./drops_give.js"
import{isGenBlockId as w}from"./genloot.js"
import{delayOf as v,genDoubleDrops as I,minerOn as j,respawnDelay as M,tierOf as x}from"./levels.js"
import{tellOwner as T}from"./owner.js"
import{getGenType as B,isGenBlockOf as R,othersCanMine as S,placedBlockOf as E,tagDrops as _}from"./registry.js"
import{genKeys as A,getGen as C,getGenByKey as $,isTrusted as G,markDirty as z}from"./storage.js"
import{canHarvest as D,requiredTool as H,toolText as L}from"./tools.js"
export{addGenDropHandler}from"./drops_give.js"
const N=/(^|_)(sand|gravel|concrete_powder|anvil|dragon_egg)$/,P=new Map,V=new Map,q=new Map,F=new Map,J=new Map
let K=0
function O(e){return N.test(String(e).split(":").pop()??"")}export function isReady(e,t=n.currentTick,r=12e3){return e<=t||e-t>r}const Q=[]
export function addMineAccessCheck(e){"function"==typeof e&&Q.push(e)}export function canMine(e,t,n,r){return!!t.o&&(t.o===e.id||!!S()||!!G(t.o,e.id)||!!d(e)||Q.length>0&&function(e,t,n,r){return Q.some(o=>{try{return!0===o(e,t,n,r)}catch(e){return a("gens.mineCheck",e),!1}})}(e,t,n,r))}export function brokeRecently(e,t,r=8){const o=V.get(e)
return!!o&&o.key===t&&n.currentTick-o.tick<=r}function U(e,t){const r=n.currentTick
r-(P.get(e.id)??-1e3)<40||(P.set(e.id,r),n.run(()=>{e.isValid&&l(e,t)}))}function W(e,t,n){n&&e.isValid&&U(e,`Nothing dropped - §f${f(t.block)}§c needs ${L(n)}.`)}function X(t,n,r){try{return t.setPermutation(e.resolve(n)),!0}catch(e){return a(r,e),!1}}function Y(e){const t=e.below()
return!!t&&!t.isAir&&!t.isLiquid}function Z(e,t){return null!=e.r&&(delete e.r,z(t)),!0}export function tryRegrow(e,t=void 0){const n=$(e)
if(!n)return!0
const o=B(n.t)
if(!o)return!0
const{dimId:i,pos:c}=p(e)
let s
try{const e=r.getDimension(i),t=e.heightRange
if(c.y<t.min||c.y>t.max)return!0
s=e.getBlock(c)}catch(e){return a("gens.regrow.lookup",e),!0}if(!s)return!1
const d=E(o)
return s.isAir?!(d===o.block&&O(d)&&!Y(s))&&(X(s,d,"gens.regrow.set")?Z(n,e):d===o.block||!(O(o.block)&&!Y(s))&&(!X(s,o.block,"gens.regrow.set")||Z(n,e))):!!R(o,s.typeId)&&(s.typeId!==d&&(!t||t.swaps>0)&&(t&&t.swaps--,X(s,d,"gens.regrow.swap")),Z(n,e))}function ee(){const e=A()
if(!e.length)return
K>=e.length&&(K=0)
const t=Math.min(e.length,K+150),r=n.currentTick,o={swaps:40}
let i=K
for(;i<t&&o.swaps>0;i++){const t=$(e[i])
if(!t)continue
const n=B(t.t)
n&&"drop"!==n.mode&&(null==t.r||isReady(t.r,r,v(n,t)))&&tryRegrow(e[i],o)}K=i>=e.length?0:i}i(c.GENS,e=>{const t=e.block.dimension,r=e.block.location,o=C(t,r)
if(!o)return!1
const i=e.player,c=B(o.t)
if("drop"===c?.mode)return e.cancel=!0,U(i,"That is a machine - tap it (sneak + tap with a tool) to open its menu."),!0
if(!canMine(i,o,t,r))return e.cancel=!0,T(i,o,"refused"),!0
if(V.set(i.id,{key:m(t,r),tick:n.currentTick}),j(o))return e.cancel=!0,U(i,"The Auto Miner is on - switch it off in the gen's menu to mine by hand."),!0
const s=e.block.typeId
return F.set(i.id,{stack:e.itemStack,block:s}),w(s)||!_()&&!b()?J.delete(i.id):J.set(i.id,h(t,r)),!0},"gens.mine")
const te=/^sg:(\w*wand|brush)$/
r.afterEvents.entityHitBlock.subscribe(s("gens.hit",e=>{const t=e.damagingEntity
if("minecraft:player"!==t?.typeId)return
const n=e.hitBlock.dimension,r=e.hitBlock.location,o=C(n,r)
if(!o?.o||o.o===t.id)return
const i=t.getComponent("minecraft:inventory")?.container?.getItem(t.selectedSlotIndex)?.typeId
te.test(i??"")||T(t,o,canMine(t,o,n,r)?"info":"refused")})),r.afterEvents.playerBreakBlock.subscribe(e=>{const r=e.block.dimension,o={x:e.block.x,y:e.block.y,z:e.block.z},i=m(r,o),c=$(i)
if(!c)return
const s=B(c.t)
if(!s||"drop"===s.mode)return
const a=e.player,d=F.get(a.id)
F.delete(a.id)
const l=e.brokenBlockPermutation?.type?.id??d?.block,p=w(l),f=e.itemStackBeforeBreak??d?.stack,g=function(e){try{return e.getGameMode()===t.Creative}catch{return!1}}(a),b=g?void 0:H(p?s.block:l||s.block),h=D(f,b)
h&&u(a,"mined")
const v=M(s,c),j=I()
c.r=n.currentTick+v,z(i),n.runTimeout(()=>tryRegrow(i),v)
const T=(q.get(a.id)??0)+1
q.set(a.id,T)
const R=J.get(a.id)??new Set
if(J.delete(a.id),p)return g||k(a,r,o,s,f,h,j,x(c)),void(h||W(a,s,b))
const S=x(c),E=()=>y(a,r,o,s.name,R,j,s,S)
n.runTimeout(()=>{E()>0||n.runTimeout(()=>{q.get(a.id)===T&&(0!==E()||h||W(a,s,b))},2)},1)})
export function initMine(){o(20,"gens.sweep",ee),r.afterEvents.playerLeave.subscribe(e=>{P.delete(e.playerId),V.delete(e.playerId),q.delete(e.playerId),F.delete(e.playerId),J.delete(e.playerId),g(e.playerId)})}