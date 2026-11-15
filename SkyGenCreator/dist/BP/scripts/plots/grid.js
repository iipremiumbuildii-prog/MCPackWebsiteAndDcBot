import{world as o}from"@minecraft/server"
import{warnThrottled as e}from"../core/events.js"
import{areaBox as r,bottomOf as t,CELL as n,cellAround as i,cellsOverlap as a}from"./cells.js"
import{baseArea as c,boxesOverlap as l,cfg as s,createPlot as m,listPlots as u,newField as d,plotName as x,plotSize as f}from"./plots.js"
import{maxUpgrades as p}from"./upgrade_build.js"
export const MAX_GRID_PLOTS=500
function h(o,e,t){const n=r({dim:o,cell:e,groundY:t},c())
return{min:n.min,max:n.max,cell:e,groundY:t,dim:o}}export function spaceBoundsAt(o,e="minecraft:overworld"){return h(e,i(o),Math.floor(o.y))}export function overlapsExisting(o,e){const r="string"==typeof o?o:o.id
if(e.cell){const o={dim:r,cell:e.cell}
return u().find(t=>t.dim===r&&(a(t,o)||l(t,e)))}return u().find(o=>o.dim===r&&l(o,e))}export function heightProblem(o,e){const r=o.heightRange,n=r.max-1
if(void 0===e.groundY)return e.min.y<r.min?`it would reach ${r.min-e.min.y} block(s) below the world floor (y ${r.min})`:e.max.y>n?`it would reach ${e.max.y-n} block(s) above the world ceiling (y ${n})`:void 0
const i=e.groundY,a=f(),c=p(Math.max(a.x,a.z)),l=t(i,c)
if(l<r.min){const o=i+r.min-l
return c?`its ground is too low. Each of its ${c} upgrades makes the ground 1 deeper, down to y ${l}, under the world floor (y ${r.min}). Use ground at y ${o} or higher`:`its ground would reach ${r.min-l} block(s) below the world floor (y ${r.min})`}const m=Math.max(2,a.y-Math.max(0,Math.floor(s().layersBelowClick??0))-1)
return i+m>n?`its ground is too high: the plot needs ${m} blocks above it, under the build limit (y ${n}). Use ground at y ${n-m} or lower`:void 0}export function createSpaceBox(o,e,r,t=1){const n=heightProblem(o,e)
if(n)return{ok:!1,error:`That plot space does not fit here: ${n}.`}
const i=overlapsExisting(o.id,e)
if(i)return{ok:!1,error:`Its 64x64 cell would overlap ${x(i)}. Stand further away.`}
const a=e.cell?{cell:e.cell,groundY:e.groundY}:void 0,c=m(o.id,e.min,e.max,r,t,a)
return c.ok&&markCorners(c.plot),c}export function createSpaceAt(o,e,r){return createSpaceBox(o,spaceBoundsAt(e,o.id),r)}export function areaPlan(o,e,r,t="minecraft:overworld"){const i=f(),a=Math.min(o.x,e.x),c=Math.min(o.z,e.z),l=Math.max(o.x,e.x)-a+1,s=Math.max(o.z,e.z)-c+1,m=Math.floor(l/n),u=Math.floor(s/n)
if(m<1||u<1)return{ok:!1,error:`Your area is ${l}x${s}, too small for even one ${n}x${n} plot cell.`}
const d=m*u
if(d>500)return{ok:!1,error:`That would make ${d} spaces (${m}x${u}). The limit is 500 — use a smaller area.`}
const x=Math.floor(o.y),p=[]
for(let o=0;o<u;o++)for(let e=0;e<m;e++)p.push(h(t,{x:a+e*n,z:c+o*n},x))
return{ok:!0,countX:m,countZ:u,count:d,boxes:p,size:i,gap:0,pitch:n,groundY:x}}export function createArea(o,e,r,t,n){const i=areaPlan(e,r,t,o.id)
if(!i.ok)return i
const a=[]
let c,l=0
for(const e of i.boxes){if(overlapsExisting(o.id,e)||heightProblem(o,e)){l++
continue}c??=d()
const r=createSpaceBox(o,e,n,c)
r.ok?a.push(r.plot):l++}if(!a.length){const e=heightProblem(o,i.boxes[0])
return{ok:!1,error:e?`No plot space fits there: ${e}.`:"Every space in that area overlapped something or did not fit."}}return{ok:!0,plots:a,skipped:l,countX:i.countX,countZ:i.countZ}}export function createFromSelection(o,e,r){return createArea(o.dimension,{x:o.min.x,y:o.min.y,z:o.min.z},{x:o.max.x,y:o.min.y,z:o.max.z},e,r)}export function markCorners(r,t=s().cornerBlock){if(!t)return 0
let n
try{n=o.getDimension(r.dim)}catch(o){return e("plots.corners.dim",o),0}const i=[{x:r.min.x,z:r.min.z},{x:r.max.x,z:r.min.z},{x:r.min.x,z:r.max.z},{x:r.max.x,z:r.max.z}]
let a=0
for(const o of i)try{const e=n.getTopmostBlock(o,r.min.y),i=e?e.location.y+1:r.min.y
if(i>r.max.y)continue
n.setBlockType({x:o.x,y:i,z:o.z},t),a++}catch(o){e("plots.corners",o)}return a}