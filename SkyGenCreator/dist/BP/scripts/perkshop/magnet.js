import{system as t,world as o}from"@minecraft/server"
import{every as e,warnThrottled as r}from"../core/events.js"
import{floorVec as n}from"../core/util.js"
import{inDuel as c}from"../pvp/duels.js"
import{canBuild as a}from"../world/regions.js"
import{MAGNET_RADIUS as i}from"./catalog.js"
import{activeLevel as s}from"./perks.js"
export const MAGNET_TICKS=20
export const MIN_AGE_TICKS=20
let p=new Map
function m(t,o){return Math.abs(t.x-o.x)<1&&Math.abs(t.y-o.y)<1.5&&Math.abs(t.z-o.z)<1}function f(t,o,e){const f=i[s(t,"magnet")]??0
if(f<=0||c(t)||!function(t){try{const o=t.getComponent("minecraft:health")
return!o||o.currentValue>0}catch{return!1}}(t))return 0
const l=t.dimension
let u=0
for(const c of l.getEntities({type:"minecraft:item",location:t.location,maxDistance:f})){const i=e.get(c.id)??p.get(c.id)??o
if(e.set(c.id,i),!(o-i<20)&&!m(c.location,t.location)&&a(t,l,n(c.location)))try{c.teleport(t.location),u++}catch(t){r("perkshop.magnet.pull",t)}}return u}export function magnetSweep(e=t.currentTick){const n=new Map
for(const t of o.getAllPlayers())try{f(t,e,n)}catch(t){r("perkshop.magnet",t)}p=n}export function startMagnet(){e(20,"perkshop.magnet",()=>magnetSweep())}