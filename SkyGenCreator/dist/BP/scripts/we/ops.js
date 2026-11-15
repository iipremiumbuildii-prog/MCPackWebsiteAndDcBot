import{BlockVolume as t,system as e}from"@minecraft/server"
import{warnThrottled as i}from"../core/events.js"
import{settings as s}from"../core/settings.js"
import{err as n,info as o,ok as r}from"../core/ui.js"
import{clamp as c,commas as a}from"../core/util.js"
import{suspendHud as l}from"../hud/hud.js"
import{inCombat as h}from"../world/combat.js"
import{historyCounts as d,redoOnce as m,snapshot as u,undoOnce as f}from"./history.js"
import{volumeOf as p}from"./struct.js"
const y=new Map
export function jobOf(t){return y.get(t.id)?.session}export function cancelJob(t){const e=y.get(t.id)
return!!e&&(e.session.canceled=!0,!0)}export function applyHistory(t,e,i){const s=y.get(t.id)
if(s)return n(t,`"${s.session.label}" is still running. Use §f/wecancel§c or wait for it to finish.`),!1
const a="redo"===i?"Redo":"Undo",l="redo"===i?m:f,h=c(Math.floor(e||1),1,50)
let u=0
try{for(let e=0;e<h&&l(t);e++)u++}catch(e){return n(t,`${a} failed: ${e?.message??e}`),!1}if(!u)return o(t,`Nothing left to ${a.toLowerCase()}.`),!1
const p=d(t)
return r(t,`${a} x${u}. §8(${p.undo} undo / ${p.redo} redo left)`),!0}export class Session{constructor(t,i,n,o){this.player=t,this.playerId=t.id,this.dimension=i,this.label=n,this.estimate=Math.max(1,o||1),this.changed=0,this.visited=0,this.skipped=0,this.since=0,this.canceled=!1,this.note=void 0,this.startTick=e.currentTick,this.lastReport=e.currentTick
const r=Number(s().weBlocksPerTick)
this.budget=Number.isFinite(r)&&r>0?Math.floor(r):8e3
const c=i.heightRange
this.minY=c.min,this.maxY=c.max-1}due(){return this.since>=this.budget}clampY(t){return{x:t.x,y:c(t.y,this.minY,this.maxY),z:t.z}}blockAt(t){if(t.y<this.minY||t.y>this.maxY)this.skipped++
else try{const e=this.dimension.getBlock(t)
return e||this.skipped++,e}catch(t){return this.skipped++,void i("we.getBlock",t)}}setBlock(t,e){this.visited++,this.since++
const s=this.blockAt(t)
if(!s)return!1
try{return s.setPermutation(e),this.changed++,!0}catch(t){return this.skipped++,i("we.setBlock",t),!1}}*fillCuboid(e,s,n,o){const r=this.clampY(e),c=this.clampY(s)
if(r.y>c.y)return
const a=32
for(let e=r.x;e<=c.x;e+=a)for(let s=r.y;s<=c.y;s+=a)for(let l=r.z;l<=c.z;l+=a){if(this.canceled)return
const r={x:e,y:s,z:l},h={x:Math.min(e+a-1,c.x),y:Math.min(s+a-1,c.y),z:Math.min(l+a-1,c.z)},d=p(r,h)
try{const e=this.dimension.fillBlocks(new t(r,h),n,{ignoreChunkBoundErrors:!0,blockFilter:o})
this.changed+=e.getCapacity()}catch(t){this.skipped+=d,i("we.fillBlocks",t)}this.visited+=d,this.since+=d,this.due()&&(yield)}}*paintCuboid(t,e,s,n){for(let o=t.x;o<=e.x;o++)for(let r=t.y;r<=e.y;r++)for(let c=t.z;c<=e.z;c++){if(this.canceled)return
const t={x:o,y:r,z:c}
if(n&&!n.isAll){const e=this.blockAt(t)
if(this.visited++,this.since++,!e||!n.matches(e)){this.due()&&(yield)
continue}try{e.setPermutation(s.pick()),this.changed++}catch(t){this.skipped++,i("we.paint",t)}}else this.setBlock(t,s.pick())
this.due()&&(yield)}}*paintPoints(t,e,s){for(const n of t){if(this.canceled)return
if(s&&!s.isAll){const t=this.blockAt(n)
if(this.visited++,this.since++,t&&s.matches(t))try{t.setPermutation(e.pick()),this.changed++}catch(t){this.skipped++,i("we.paintPoints",t)}}else this.setBlock(n,e.pick())
this.due()&&(yield)}}report(){if(this.estimate<2e4)return
const t=e.currentTick
if(!(t-this.lastReport<10)){this.lastReport=t
try{if(h(this.player))return
const t=Math.min(99,Math.floor(this.visited/this.estimate*100))
l(this.player,20),this.player.onScreenDisplay.setActionBar(`§b${this.label}§r §7${t}%  §f${a(this.changed)}§7 blocks`)}catch{}}}}export function runEdit(t,l){const h=s(),d=y.get(t.id)
if(d)return n(t,`"${d.session.label}" is still running. Wait for it or use §f/wecancel§c.`),!1
const m=l.dimension??t.dimension
let f
if(l.bounds&&(f=function(t,e){const i=t.heightRange,s=i.min,n=i.max-1
if(!(e.max.y<s||e.min.y>n))return{min:{x:e.min.x,y:c(e.min.y,s,n),z:e.min.z},max:{x:e.max.x,y:c(e.max.y,s,n),z:e.max.z}}}(m,l.bounds),!f))return n(t,`${l.label} would be entirely above or below the world.`),!1
const k=Math.max(1,Math.floor(l.estimate??(f?p(f.min,f.max):1))),b=Number(h.weMaxBlocks)||2e6
if(k>b)return n(t,`That is about ${a(k)} blocks and the limit is ${a(b)}. Make the selection smaller, or raise the limit in §fWorldEdit > Limits§c.`),!1
if(f&&!1!==l.history){const e=p(f.min,f.max)
if(e>4*b)return n(t,`Undo would have to photograph the whole ${a(e)}-block box around this edit, which is more than ${a(4*b)}. Make the selection smaller, or raise the limit in §fWorldEdit > Limits§c.`),!1
try{u(t,m,f.min,f.max,l.label)}catch(e){return n(t,`Nothing was changed: the undo snapshot failed (${e?.message??e}). Stand closer so the chunks are loaded, or select a smaller area.`),!1}}const x=new Session(t,m,l.label,k)
let g
try{g=l.plan(x)}catch(e){return n(t,`${l.label} could not start: ${e?.message??e}`),!1}const $={session:x,onDone:l.onDone}
y.set(t.id,$)
try{e.runJob(function*(t,s){const n=t.session
try{for(const t of s){if(n.canceled)break
n.since=0,n.report(),yield}}finally{!function(t){const s=t.session
if(y.delete(s.playerId),!s.player.isValid)return
const n=((e.currentTick-s.startTick)/20).toFixed(1),c=s.skipped?` §8(${a(s.skipped)} skipped - unloaded chunk or outside the world)`:""
try{s.canceled?o(s.player,`${s.label} cancelled after §f${a(s.changed)}§7 blocks.`):t.onDone?t.onDone(s):r(s.player,`${s.label}: §f${a(s.changed)}§a blocks in §f${n}s§a.${c}`),!s.canceled&&s.note&&o(s.player,s.note)}catch(t){i("we.finish",t)}}(t)}}($,g))}catch(e){return y.delete(t.id),n(t,`${l.label} could not start: ${e?.message??e}`),!1}return!0}