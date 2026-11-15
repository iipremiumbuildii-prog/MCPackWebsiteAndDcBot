import{BlockPermutation as t,ItemStack as e,system as r,world as n}from"@minecraft/server"
import{every as o,warnThrottled as i}from"../core/events.js"
import{tagGenItem as s}from"../core/genitem.js"
import{parsePosKey as c}from"../core/util.js"
import{levelOf as m,machineTicks as f,tierOf as p}from"./levels.js"
import{getGenType as u,tagDrops as d}from"./registry.js"
import{genKeys as a,genVersion as l,getGenByKey as g,markDirty as y}from"./storage.js"
let h=[],j=0,v=-1e3,k=-1
function x(r,o,u,a){const l=f(u,m(o),p(o))
if(null==o.d||o.d-a>12e3)return o.d=a+l,void y(r)
if(a<o.d)return
const{dimId:g,pos:h}=c(r),j=n.getDimension(g),v=j.heightRange
if(h.y<v.min||h.y>v.max)return
const k=j.getBlock(h)
if(!k)return
if(k.isAir){try{k.setPermutation(t.resolve(u.block))}catch(t){i("gens.dropper.rebuild",t)}return o.d=a+l,void y(r)}if(o.d=a+l,y(r),k.typeId!==u.block)return
const x=u.item
if(!x)return
const I={x:h.x+.5,y:h.y+1.2,z:h.z+.5}
try{if(function(t,e,r){let n=0
for(const o of t.getEntities({type:"minecraft:item",location:e,maxDistance:1.5})){const t=o.getComponent("minecraft:item")?.itemStack
if(t?.typeId===r&&(n+=t.amount),n>=64)return n}return n}(j,I,x)>=64)return
const t=new e(x,u.amount)
d()&&s(t,u.name,p(o)),j.spawnItem(t,I)}catch(t){i("gens.dropper.spawn",t)}}function I(){const t=r.currentTick
if(j>=h.length){const e=t-v
if(e>=100&&(l()!==k||e>=600)&&(v=t,k=l(),h=a().filter(t=>"drop"===u(g(t)?.t)?.mode)),j=0,!h.length)return}const e=Math.min(h.length,j+120)
for(let r=j;r<e;r++){const e=g(h[r])
if(!e)continue
const n=u(e.t)
if("drop"===n?.mode)try{x(h[r],e,n,t)}catch(t){i("gens.dropper",t)}}j=e}export function initDroppers(){o(20,"gens.droppers",I)}