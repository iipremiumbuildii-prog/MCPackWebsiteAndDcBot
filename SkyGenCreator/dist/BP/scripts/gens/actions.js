import{BlockPermutation as e,ItemStack as t,world as r}from"@minecraft/server"
import{warnThrottled as n}from"../core/events.js"
import{tagGenItem as o,tierFactor as i,tierSuffix as c}from"../core/genitem.js"
import{addMoney as s,canAfford as a,fmtMoney as u,getMoney as f,takeMoney as m}from"../core/money.js"
import{isAdmin as l}from"../core/perm.js"
import{addStat as y}from"../core/stats.js"
import{confirm as g,err as h,info as p,ok as d,sound as $}from"../core/ui.js"
import{commas as v,posKey as k,prettyId as w,roundMoney as x}from"../core/util.js"
import{getPrice as T}from"../eco/prices.js"
import{sellMultiplier as b}from"../eco/sell.js"
import{setEggOwner as A}from"./eggs.js"
import{genOwnerName as j,tellPickedUp as L}from"./owner.js"
import{containerOf as M,giveItem as C}from"./place.js"
import{getGenType as S,isGenBlockOf as B,makeGenEgg as P,tagDrops as V}from"./registry.js"
import{deleteGen as E,getGen as F,markDirty as I}from"./storage.js"
import{accrue as Y,autoMinerCost as G,capacityOf as O,genLabel as Q,genOpts as R,levelCost as U,levelOf as q,minerOn as z,minerSeconds as D,productOf as H,resetAccrual as J,storageCost as K,storageLevelOf as N,storedOf as W,takeStored as X,tierBonusText as Z,tierCost as _,tierOf as ee,usesStorage as te}from"./levels.js"
export function blockAt(e,t){try{const r=e.heightRange
if(t.y<r.min||t.y>r.max)return
return e.getBlock(t)}catch(e){return void n("gens.actions.block",e)}}export function setBlock(t,r,o){const i=blockAt(t,r)
if(!i)return!1
try{return i.setPermutation(e.resolve(o)),!0}catch(e){return n("gens.actions.setBlock",e),!1}}export function clearBlock(e,t,r){const o=blockAt(e,t)
if(!o)return!1
if(!o.isAir&&!B(r,o.typeId))return!1
try{return o.isAir||o.setType("minecraft:air"),!0}catch(e){return n("gens.actions.clear",e),!1}}function re(e,t){return`You need §f${u(t-f(e))}§c more (§f${u(t)}§c in total).`}function ne(e,t){return!!t.o&&t.o===e.id||l(e)}function oe(e,t,r){const n=F(t,r)
if(!n)return void h(e,"That gen is gone.")
const o=k(t,r)
return Y(n,o),{rec:n,key:o,type:S(n.t)}}function ie(e,r,c,a){const u=W(r),f=H(c),m=w(f.id)
if(u<=0)return{count:0,money:0,name:m}
const l=T(f.id),g=ee(r)
if("items"===R().claimMode||!(l>0)){const i=function(e,r,i,c,s=1){const a=M(e)
if(!a)return 0
let u=64
try{u=Math.max(1,new t(r,1).maxAmount)}catch(e){return n("gens.claim.item",e),0}const f=V()
let m=i
for(;m>0;){const e=Math.min(u,m)
let i
try{i=new t(r,e),f&&c&&o(i,c,s)}catch(e){n("gens.claim.item",e)
break}const l=a.addItem(i),y=e-(l?.amount??0)
if(y<=0)break
m-=y}return i-m}(e,f.id,u,c?.name??w(r.t),g)
return X(r,i,a),{count:i,money:0,items:!0,name:m}}const h=x(u*l*i(g)*b(e))
return X(r,u,a),s(e,h),y(e,"sold",u),{count:u,money:h,name:m}}function ce(e){return e.items?`§f${v(e.count)}x ${e.name}`:`§f${v(e.count)}x ${e.name}§r for §f${u(e.money)}`}async function se(e,t,n,o,c){const s=W(t)
if(s<=0)return!0
const a=t.o===e.id?e:function(e){if(e?.o)for(const t of r.getAllPlayers())if(t.id===e.o)return t}(t)
if(a){const r=ie(a,t,n,o)
return r.error?(h(e,r.error),!1):W(t)>0?(h(e,`§f${v(W(t))}§c items did not fit in ${a===e?"your":`§f${a.name}§c's`} inventory. Free some space first - nothing is thrown away.`),!1):(a===e?d(e,`Claimed ${ce(r)}§a.`):(p(e,`Paid §f${a.name}§7 their storage first: ${ce(r)}§7.`),p(a,`An admin ${c} your §f${Q(t,n)}§7 - ${ce(r)}§7 went to you.`)),!0)}const f=T(H(n).id),m=f>0?u(x(s*f*i(ee(t)))):"an unknown amount",l=j(t)
return!!await g(e,"Storage will be lost",`§f${l??"The owner"}§r is offline, so the §f${v(s)}§r stored items (about §f${m}§r) cannot be paid to anyone.\n\n§cThey will be destroyed.§r Continue?`)&&(X(t,s,o),p(e,`§f${v(s)}§7 stored items were destroyed - §f${l??"the owner"}§7 is offline and was credited §fnothing§7.`),!0)}export function buyLevel(e,t,r){const n=oe(e,t,r)
if(!n)return
if(!ne(e,n.rec))return h(e,"That is not your gen.")
const o=R(),i=q(n.rec)
if(i>=o.maxLevel)return h(e,`This gen is already at the highest level (§fL${o.maxLevel}§c).`)
const c=U(n.type,i)
if(!a(e,c))return h(e,re(e,c))
m(e,c),n.rec.l=i+1,I(n.key),$(e,"random.levelup"),d(e,`Auto Miner speed §fL${i+1}§a for §f${u(c)}§a - it now mines every §f${D(n.type,i+1,ee(n.rec)).toFixed(1)}s§a.`)}export function buyStorage(e,t,r){const n=oe(e,t,r)
if(!n)return
if(!ne(e,n.rec))return h(e,"That is not your gen.")
if(!te(n.rec,n.type))return h(e,"This gen has no storage to upgrade.")
const o=R(),i=N(n.rec)
if(i>=o.maxStorageLevel)return h(e,`Storage is already at the highest slot (§fL${o.maxStorageLevel}§c).`)
const c=K(n.type,i)
if(!a(e,c))return h(e,re(e,c))
m(e,c),n.rec.s=i+1,I(n.key),$(e,"random.levelup"),d(e,`Storage slot §fL${i+1}§a - it now holds §f${v(O(n.rec))}§a items.`)}export function buyAutoMiner(e,t,r){const n=oe(e,t,r)
if(!n)return
if(!ne(e,n.rec))return h(e,"That is not your gen.")
if(!te(n.rec,n.type))return h(e,"An auto miner needs a gen with storage.")
if(n.rec.m)return h(e,"This gen already has an auto miner.")
const o=G(n.type)
if(!a(e,o))return h(e,re(e,o))
m(e,o),n.rec.m=1,J(n.rec),Y(n.rec,n.key),I(n.key),$(e,"random.levelup"),d(e,`Auto Miner installed for §f${u(o)}§a - it fills storage even while you are away.`)}export function toggleAutoMiner(e,t,r){const n=oe(e,t,r)
if(n)return ne(e,n.rec)?n.rec.m?void(z(n.rec)?(Y(n.rec,n.key),n.rec.p=1,J(n.rec),I(n.key),d(e,"Auto Miner §foff§a - you can mine this gen by hand now.")):(delete n.rec.p,J(n.rec),Y(n.rec,n.key),I(n.key),d(e,"Auto Miner §fon§a - it mines for you; the block stays put."))):h(e,"This gen has no Auto Miner."):h(e,"That is not your gen.")}const ae=[]
export function addClaimAccessCheck(e){"function"==typeof e&&ae.push(e)}export function mayClaim(e,t,r,o){return!!t.o&&(t.o===e.id||ae.some(i=>{try{return!0===i(e,t,r,o)}catch(e){return n("gens.claimCheck",e),!1}}))}export function claimStorageQuiet(e,t,r){const n=F(t,r)
if(!n)return{ok:!1,count:0,money:0}
if(!mayClaim(e,n,t,r))return{ok:!1,denied:!0,count:0,money:0}
const o=k(t,r)
Y(n,o)
const i=S(n.t)
if(W(n)<=0)return{ok:!0,count:0,money:0}
const c=ie(e,n,i,o)
return{ok:!c.error,...c}}export function claimStorage(e,t,r){const n=oe(e,t,r)
if(!n)return
if(!mayClaim(e,n.rec,t,r))return h(e,"Only the owner can claim this gen's storage.")
if(W(n.rec)<=0)return p(e,"There is nothing stored yet.")
const o=ie(e,n.rec,n.type,n.key)
if(o.error)return h(e,o.error)
if(o.count<=0)return h(e,"Your inventory is full - nothing could be claimed.")
$(e,"random.orb")
const i=W(n.rec)
d(e,`Claimed ${ce(o)}§a.${i?` §7${v(i)} left in storage (inventory full).`:""}`)}export async function evolveTier(e,t,r,n){const o=oe(e,t,r)
if(!o)return
if(!ne(e,o.rec))return h(e,"That is not your gen.")
const i=R(),c=ee(o.rec)
if(c>=i.maxTier)return h(e,`This gen is already §fV${c}§c - the highest tier.`)
if(q(o.rec)<i.maxLevel)return h(e,`Take this gen to §fL${i.maxLevel}§c before evolving it.`)
const s=_(o.type,c)
if(n&&(c!==n.tier||s!==n.cost))return h(e,ue(c,s))
if(!a(e,s))return h(e,re(e,s))
if(!await se(e,o.rec,o.type,o.key,"evolved"))return
const f=F(t,r)
if(!f)return h(e,"That gen is gone.")
const l=ee(f),y=_(S(f.t)??o.type,l)
return l!==c||y!==s?h(e,ue(l,y)):m(e,s)?(Y(f,o.key),f.v=c+1,I(o.key),$(e,"random.levelup"),void d(e,`Evolved to §f${Q(f,o.type)}§a for §f${u(s)}§a - its drops sell for §f${Z(f.v)}§a and its Auto Miner runs §f${Z(f.v)}§a faster.`)):h(e,re(e,s))}function ue(e,t){return`This gen is §fV${e}§c now and ${e>=R().maxTier?"that is the highest tier":`its next Evolve costs §f${u(t)}§c`} - nothing was charged, have another look.`}export async function pickUpGen(e,t,r){const o=oe(e,t,r)
if(!o)return
if(!ne(e,o.rec))return h(e,`That is not your gen - it belongs to §f${j(o.rec)??"another player"}§c.`)
const i=o.rec.o!==e.id,s=i?j(o.rec):void 0,a={l:q(o.rec),s:N(o.rec),m:o.rec.m?1:0,v:ee(o.rec)}
let u
try{u=P(o.rec.t,1,a),s&&A(u,s)}catch(t){return n("gens.pickup.egg",t),h(e,"This gen's egg cannot be made - ask an admin. The gen was left where it is.")}if(!await se(e,o.rec,o.type,o.key,"picked up"))return
if(!F(t,r))return h(e,"That gen is gone.")
if(!clearBlock(t,r,o.type))return h(e,"That gen is not loaded right now - stand next to it and try again.")
E(t,r),i&&L(e,s)
const f=C(e,u)
$(e,"random.pop")
const m=a.l||a.s||a.m||a.v>1?` §7(${a.v>1?`V${a.v}, `:""}L${a.l}, slot L${a.s}${a.m?", auto miner":""} kept on the egg)`:"",l=i?`§f${s??"another player"}§a's`:"the",y=f?`Picked up ${l} §f${o.type?.name??o.rec.t}${c(a.v)}§a gen.`:`Picked ${i?`up ${l} gen`:"it up"} - your inventory was full, so the egg is at your feet.`
d(e,`${y}${m}`)}