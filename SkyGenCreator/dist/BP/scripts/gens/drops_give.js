import{system as t}from"@minecraft/server"
import{warnThrottled as n}from"../core/events.js"
import{isGenItem as e,tagGenItem as o}from"../core/genitem.js"
import{err as r,info as i}from"../core/ui.js"
import{commas as c,posKey as s,prettyId as a}from"../core/util.js"
import{mayClaim as l}from"./actions.js"
import{rollDrops as u}from"./genloot.js"
import{accrue as f,capacityOf as m,productOf as p,storedOf as d,usesStorage as g}from"./levels.js"
import{containerOf as y}from"./place.js"
import{dropsToInventory as h,tagDrops as v}from"./registry.js"
import{getGenByKey as x,markDirty as j}from"./storage.js"
function I(t,n){return t&&n?.id&&t.add(n.id),n}export function itemIdsAt(t,e){const o=new Set
try{const n={x:e.x+.5,y:e.y+.5,z:e.z+.5}
for(const e of t.getEntities({type:"minecraft:item",location:n,maxDistance:1.5}))o.add(e.id)}catch(t){n("gens.drops.snapshot",t)}return o}const D=[]
export function addGenDropHandler(t,n){"function"==typeof t&&D.push({fn:t,applies:n})}export function hasDropHandlers(){return D.length>0}function w(t){return D.length&&t.isValid?D.filter(e=>{try{return!e.applies||!0===e.applies(t)}catch(t){return n("gens.dropHandler.applies",t),!1}}):[]}function k(t,n,e,o,r){if(!o||!r)return
const i=s(n,e),c=x(i)
return c&&g(c,o)&&r.typeId===p(o).id&&l(t,c,n,e)?{rec:c,key:i,room:m(c)-f(c,i)}:void 0}const b=new Map
export function forgetDropPlayer(t){b.delete(t)}function z(t,n,e,o,r){return{player:t,dimension:n,pos:e,type:o,before:r,container:h()&&t.isValid?y(t):void 0,tally:{stored:0,ground:0},location:{x:e.x+.5,y:e.y+.5,z:e.z+.5}}}function H(t,n){const e=function(t,n,e,o,r,i){const c=k(t,n,e,o,r),s=c?Math.max(0,Math.min(Math.floor(c.room),r.amount)):0
if(s>0&&(c.rec.c=d(c.rec)+s,j(c.key),i.stored+=s,i.item=r.typeId),s>=r.amount)return
c&&(i.full=!0)
const a=s>0?r.clone():r
return s>0&&(a.amount=r.amount-s),i.ground+=a.amount,a}(t.player,t.dimension,t.pos,t.type,n,t.tally)
e&&I(t.before,t.dimension.spawnItem(e,t.location))}function M(t,n){if(!t.container)return void I(t.before,t.dimension.spawnItem(n,t.location))
const e=t.container.addItem(n)
e&&H(t,e)}function A(e,o,s,l){let u=s?[...o,...o.map(t=>t.clone())]:o
l.length&&u.length&&(u=function(t,e,o,r){for(const i of r)try{const n=i.fn(t,e.slice(),o)
Array.isArray(n)&&(e=n.filter(Boolean))}catch(t){n("gens.dropHandler",t)}return e}(e.player,u,e.type,l))
for(const t of u)try{M(e,t)}catch(t){n("gens.collect.give",t)}e.container&&function(n,e){if(!e.stored&&!e.ground)return
const o=t.currentTick
o-(b.get(n.id)??-1e3)<100||(b.set(n.id,o),e.stored&&i(n,`§eInventory full - §f${c(e.stored)} ${a(e.item)}§e went into this gen's storage (claim it from the gen's menu).`),e.ground&&r(n,e.full?"Your inventory and this gen's storage are full - the rest is lying on the gen.":"Inventory full - the rest is lying on the gen."))}(e.player,e.tally)}function B(t,n,r,i,c=1){return!r||e(t)?t:o(i?t:t.clone(),n,c)}export function giveBlockDrops(t,e,o,r,i,c,s,a=1){const l=u(r,i,c)
if(!l.length)return 0
const f=v(),m=l.map(t=>{try{return B(t,r.name,f,!0,a)}catch(e){return n("gens.loot.tag",e),t}})
return A(z(t,e,o,r,void 0),m,s,w(t)),l.length}function E(t,n,e,o){const r=o!==e,i=()=>{I(t.before,t.dimension.spawnItem(o,n.location)),n.remove()}
if(!t.container)return void(r&&i())
const c=t.container.addItem(o),s=c&&c.amount>=o.amount?k(t.player,t.dimension,t.pos,t.type,c):void 0
if(c&&c.amount>=o.amount&&!(s?.room>0))return t.tally.ground+=c.amount,s&&(t.tally.full=!0),void(r&&i())
n.remove(),c&&H(t,c)}export function handleDrops(t,e,o,r,i,c=!1,s=void 0,a=1){const l=w(t),u=z(t,e,o,s,i),f=v()
if(!(l.length||u.container||f||c))return 1
let m
try{m=e.getEntities({type:"minecraft:item",location:u.location,maxDistance:1.5})}catch(t){return n("gens.collect.find",t),1}const p=[]
let d=0
for(const t of m)if(!i?.has(t.id))try{const n=t.getComponent("minecraft:item")?.itemStack
if(!n)continue
d++
const e=B(n,r,f,!1,a)
if(l.length){t.remove(),p.push(e)
continue}c&&p.push(e.clone()),E(u,t,n,e)}catch(t){n("gens.collect.move",t)}return A(u,p,l.length>0&&c,l),d}