import{redefineRegion as n,getRegion as e}from"../world/regions.js"
import{bottomOf as o,CELL as i,cellsOverlap as m,isCellSlot as l,topOf as t,worldSpan as a}from"./cells.js"
import{cfg as r,listPlots as c,touch as x}from"./plots.js"
export function overlappingSpaces(){const n=c().filter(n=>n.cell),e=new Set
for(let o=0;o<n.length;o++)for(let i=o+1;i<n.length;i++)m(n[o],n[i])&&(e.add(n[o]),e.add(n[i]))
return e}export function migrateCells(m=n=>!0){let l=!1
const s=Math.max(0,Math.floor(r().layersBelowClick??0))
for(const n of c()){if(n.cell)continue
const e=n.max.x-n.min.x+1,o=n.max.z-n.min.z+1
n.cell={x:n.min.x-Math.floor((i-e)/2),z:n.min.z-Math.floor((i-o)/2)},n.groundY=Math.min(n.min.y+s,n.max.y),n.level=0,n.legacy=!0,l=!0}const f=overlappingSpaces()
for(const r of c()){if(f.has(r)){r.legacy||(r.legacy=!0,l=!0)
continue}if(!r.legacy||!m(r))continue
const c=Math.min(i,r.max.x-r.min.x+1),x=Math.min(i,r.max.z-r.min.z+1)
r.legacy=!1
const s={x0:r.min.x-r.cell.x,z0:r.min.z-r.cell.z,w:c,d:x}
r.home&&(r.home={x:r.home.x+s.x0,y:r.home.y+r.min.y-o(r.groundY),z:r.home.z+s.z0}),r.min={x:r.min.x,y:Math.max(o(r.groundY),a(r.dim).min),z:r.min.z},r.max={x:r.cell.x+s.x0+c-1,y:Math.max(r.min.y,t(r.dim)),z:r.cell.z+s.z0+x-1},e(r.region)&&n(r.region,r.dim,r.min,r.max),l=!0}return l&&x(),f.size}export function legacySpaces(){return c().filter(n=>!l(n))}