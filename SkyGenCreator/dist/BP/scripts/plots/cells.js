import{BlockVolume as o,world as t}from"@minecraft/server"
export const CELL=64
export const GROUND_DEPTH=7
export const SLAB=64
export function worldSpan(o){if(Number.isFinite(o?.min)&&Number.isFinite(o?.top))return o
try{const n="string"==typeof o?t.getDimension(o):o,e=n?.heightRange
if(Number.isFinite(e?.min)&&Number.isFinite(e?.max)&&e.max>e.min)return{min:e.min,top:e.max-1}}catch{}return{min:-64,top:319}}export function topOf(o){return worldSpan(o).top}export function clipToWorld(o,t){const n=worldSpan(t),e=Math.max(o.min.y,n.min),i=Math.min(o.max.y,n.top)
return e>i?void 0:{min:{...o.min,y:e},max:{...o.max,y:i}}}export function bottomOf(o,t=0){return o-6-levelOf(t)}export function levelOf(o){const t=Math.floor(Number(o))
return Number.isFinite(t)&&t>0?t:0}export function isCellSlot(o){return!!o?.cell&&!o.legacy&&Number.isFinite(o.groundY)}export function cellBox(o){const t=bottomOf(o.groundY)
return{min:{x:o.cell.x,y:t,z:o.cell.z},max:{x:o.cell.x+64-1,y:Math.max(t,topOf(o.dim)),z:o.cell.z+64-1}}}export function workBox(o){return isCellSlot(o)?cellBox(o):{min:{...o.min},max:{...o.max}}}export function sizeOfBox(o){return{x:o.max.x-o.min.x+1,y:o.max.y-o.min.y+1,z:o.max.z-o.min.z+1}}export function centredArea(o,t){const n=Math.max(1,Math.min(64,Math.floor(o))),e=Math.max(1,Math.min(64,Math.floor(t)))
return{x0:Math.floor((64-n)/2),z0:Math.floor((64-e)/2),w:n,d:e}}export function areaOf(o){return{x0:o.min.x-o.cell.x,z0:o.min.z-o.cell.z,w:o.max.x-o.min.x+1,d:o.max.z-o.min.z+1}}export function validArea(o){if(o&&[o.x0,o.z0,o.w,o.d].every(Number.isInteger)&&!(o.w<1||o.d<1||o.x0<0||o.z0<0||o.x0+o.w>64||o.z0+o.d>64))return{x0:o.x0,z0:o.z0,w:o.w,d:o.d}}export function areaBox(o,t,n=0){const e=bottomOf(o.groundY,n),i={x:o.cell.x+t.x0,y:e,z:o.cell.z+t.z0}
return{min:i,max:{x:i.x+t.w-1,y:Math.max(e,topOf(o.dim)),z:i.z+t.d-1}}}export function saveBoxOf(o){return isCellSlot(o)?areaBox(o,areaOf(o),o.level):workBox(o)}export function reachBox(o){const t=workBox(o)
return isCellSlot(o)&&(t.min.y=Math.min(t.min.y,bottomOf(o.groundY,o.level),o.min.y)),t}export function cellAround(o){return{x:Math.floor(o.x)-32,z:Math.floor(o.z)-32}}export function cellsOverlap(o,t){return!(o.dim!==t.dim||!o.cell||!t.cell)&&Math.abs(o.cell.x-t.cell.x)<64&&Math.abs(o.cell.z-t.cell.z)<64}export function slabsOf(o,t){const n=void 0===t?void 0:worldSpan(t),e=[]
for(let t=o.min.y;t<=o.max.y;t+=64){const i=n?Math.max(t,n.min):t,r=n?Math.min(t+64-1,o.max.y,n.top):Math.min(t+64-1,o.max.y)
if(i>r)continue
const x={x:o.min.x,y:i,z:o.min.z},m={x:o.max.x,y:r,z:o.max.z}
e.push({from:x,to:m,off:{x:0,y:i-o.min.y,z:0},size:sizeOfBox({min:x,max:m})})}return e}export function tilesIn(o,t){const n=clipToWorld(o,t)
if(!n)return[]
const e=[]
for(let t=n.min.x;t<=n.max.x;t+=64)for(let i=n.min.y;i<=n.max.y;i+=384)for(let r=n.min.z;r<=n.max.z;r+=64){const x={x:t,y:i,z:r},m={x:Math.min(t+63,n.max.x),y:Math.min(i+383,n.max.y),z:Math.min(r+63,n.max.z)}
e.push({from:x,to:m,off:{x:t-o.min.x,y:i-o.min.y,z:r-o.min.z},size:sizeOfBox({min:x,max:m})})}return e}function*n(o,t,n){const e={x:n.x-t.x+1,y:n.y-t.y+1,z:n.z-t.z+1}
for(const i of o.getEntities({location:{...t},volume:e})){if("minecraft:player"===i.typeId)continue
const o=i.location
o.x>=t.x&&o.x<n.x+1&&o.y>=t.y&&o.y<n.y+1&&o.z>=t.z&&o.z<n.z+1&&(yield i)}}export function volumeHasContent(t,e,i){if(t.containsBlock(new o(e,i),{excludeTypes:["minecraft:air"]},!1))return!0
for(const o of n(t,e,i))return!0
return!1}export function contentSpan(o,t,e,i=!1){let r,x
if(volumeHasBlocks(o,t,e)){let n=t.y,i=e.y
for(;n<i;){const r=Math.floor((n+i)/2)
volumeHasBlocks(o,t,{...e,y:r})?i=r:n=r+1}for(r=n,i=e.y;n<i;){const r=Math.ceil((n+i)/2)
volumeHasBlocks(o,{...t,y:r},e)?n=r:i=r-1}x=n}if(i)for(const i of n(o,t,e)){const o=Math.floor(i.location.y)
r=void 0===r?o:Math.min(r,o),x=void 0===x?o:Math.max(x,o)}return void 0===r?void 0:{lo:r,hi:x}}export function volumeHasBlocks(t,n,e){return t.containsBlock(new o(n,e),{excludeTypes:["minecraft:air"]},!1)}