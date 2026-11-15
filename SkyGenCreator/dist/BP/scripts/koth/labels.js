import{world as t}from"@minecraft/server"
import{warnThrottled as o}from"../core/events.js"
import{clamp as e,DIM_IDS as n}from"../core/util.js"
import{labelText as s}from"./hills.js"
import{listHills as i}from"./store.js"
export const LABEL_ENTITY="sg:hologram"
export const LABEL_FAMILY="sgkoth"
export const LABEL_PREFIX="sgkoth:"
const r=new Map
export function labelPos(t){return{x:(t.min.x+t.max.x+1)/2,y:t.max.y+1.5,z:(t.min.z+t.max.z+1)/2}}function c(t,o){const n=t.heightRange
try{return void 0!==t.getBlock({x:Math.floor(o.x),y:e(Math.floor(o.y),n.min,n.max-1),z:Math.floor(o.z)})}catch{return!1}}function a(t){for(const o of t.getTags())if(o.startsWith("sgkoth:"))return o.slice(7)}function l(t){try{t.remove()}catch(t){o("koth.label.remove",t)}}function f(t,e){try{const o=t.spawnEntity(LABEL_ENTITY,labelPos(e))
return o.addTag("sgkoth"),o.addTag("sgkoth:"+e.id),o.nameTag=s(e),o}catch(t){return void o("koth.label.spawn",t)}}function m(t,o){return(t.x-o.x)**2+(t.y-o.y)**2+(t.z-o.z)**2}function g(t,o){const e=labelPos(o),n=[...t].sort((t,o)=>m(t.location,e)-m(o.location,e))
for(const t of n.slice(1))l(t)
const i=n[0],r=s(o)
return i.nameTag!==r&&(i.nameTag=r),m(i.location,e)>.04&&i.teleport(e),i}function h(o,e,n,s){const i=t.getDimension(o),m=e.filter(t=>t.dim===o),h=new Map(m.map(t=>[t.id,t])),d=new Map
for(const t of i.getEntities({type:LABEL_ENTITY,tags:["sgkoth"]})){const o=a(t)
if(void 0===o||!h.has(o)){l(t)
continue}const e=d.get(o)
e?e.push(t):d.set(o,[t])}for(const t of m){const o=d.get(t.id)
if(o){g(o,t),r.delete(t.id)
continue}if(!c(i,labelPos(t))){r.delete(t.id)
continue}const e=r.get(t.id)??n
r.set(t.id,e),(s||n-e>=40)&&f(i,t)&&r.delete(t.id)}}export function syncLabels(t,e=!1){const s=i()
for(const i of n)try{h(i,s,t,e)}catch(t){o(`koth.labels.${i}`,t)}}export function removeHillLabels(e){r.delete(e.id)
try{for(const o of t.getDimension(e.dim).getEntities({type:LABEL_ENTITY,tags:["sgkoth:"+e.id]}))l(o)}catch(t){o("koth.labels.remove",t)}}