import{BlockVolume as t,StructureSaveMode as o,world as e}from"@minecraft/server"
import{warnThrottled as r}from"../core/events.js"
import{info as n}from"../core/ui.js"
import{clamp as i}from"../core/util.js"
import{getSpawn as a}from"../world/warps.js"
import{safeDelete as m}from"../we/struct.js"
import{clipToWorld as s,contentSpan as c,sizeOfBox as f,slabsOf as l,volumeHasBlocks as x,workBox as y,worldSpan as u}from"./cells.js"
import{inBox as p}from"./plots.js"
import{acExempt as z}from"../anticheat/movement_exempt.js"
export const FILL_LIMIT=32768
export function dimensionOf(t){try{return e.getDimension(t.dim)}catch{return}}export function slotLoaded(t){const o=dimensionOf(t)
if(!o)return!1
const e=y(t),r=o.heightRange,n=i(e.min.y,r.min,r.max-1),a=[{x:e.min.x,z:e.min.z},{x:e.max.x,z:e.min.z},{x:e.min.x,z:e.max.z},{x:e.max.x,z:e.max.z},{x:Math.floor((e.min.x+e.max.x)/2),z:Math.floor((e.min.z+e.max.z)/2)}]
for(const t of a)try{if(!o.getBlock({x:t.x,y:n,z:t.z}))return!1}catch{return!1}return!0}export function spawnDest(t){const o=a()
if(o)return{dim:o.dim,pos:{...o.pos},rot:{...o.rot??{x:0,y:0}}}
const r=e.getDimension("minecraft:overworld"),n=r.heightRange
let m={x:0,y:64,z:0}
try{m={...e.getDefaultSpawnLocation()}}catch{}return m.y>=n.min&&m.y<n.max||(m.y=function(t,o){try{const e=t.getTopmostBlock({x:Math.floor(o.x),z:Math.floor(o.z)})
return e?e.location.y+1:void 0}catch{return}}(r,m)??(Number.isFinite(t)?Math.floor(t):65)),m.y=i(m.y,n.min+1,n.max-1),{dim:"minecraft:overworld",pos:m,rot:{x:0,y:0}}}export function evacuate(t,o,i=y(t)){let a=0
for(const m of e.getAllPlayers()){if(m.dimension.id!==t.dim)continue
const s=m.location
if(!p(i,{x:Math.floor(s.x),y:Math.floor(s.y),z:Math.floor(s.z)}))continue
const c=spawnDest(s.y)
try{z(m,"move",40),m.teleport(c.pos,{dimension:e.getDimension(c.dim),rotation:c.rot}),n(m,o),a++}catch(t){r("plots.evacuate",t)}}return a}export function removeEntities(t,o=y(t)){const e=dimensionOf(t)
if(!e)return 0
const n=s(o,e)
if(!n)return 0
let i=0
try{for(const t of e.getEntities({location:{...n.min},volume:f(n)})){if("minecraft:player"===t.typeId)continue
const o=t.location
if(p(n,{x:Math.floor(o.x),y:Math.floor(o.y),z:Math.floor(o.z)}))try{t.remove(),i++}catch{}}}catch(t){r("plots.removeEntities",t)}return i}export function fillBoxes(t){const o=f(t),e=[],r=o.x*o.z,n=Math.max(1,Math.floor(32768/r)),i=r>32768?Math.max(1,Math.floor(32768/o.z)):o.x
for(let o=t.min.y;o<=t.max.y;o+=n)for(let r=t.min.x;r<=t.max.x;r+=i)e.push({from:{x:r,y:o,z:t.min.z},to:{x:Math.min(r+i-1,t.max.x),y:Math.min(o+n-1,t.max.y),z:t.max.z}})
return e}export function*airSteps(o,e){const r=s(e,o)
if(r)for(const e of fillBoxes(r))o.fillBlocks(new t(e.from,e.to),"minecraft:air"),yield}export function*clearSlabSteps(t,o){let e=0
for(const r of l(o,t))x(t,r.from,r.to)&&(yield*airSteps(t,{min:r.from,max:r.to}),e++)
return e}export function*captureSlabsSteps(t,r,n,i,a=[]){for(const s of l(r,t)){const l=c(t,s.from,s.to,i)
if(!l)continue
const x={...s.from,y:l.lo},y={...s.to,y:l.hi},u=n(a.length)
m(u),e.structureManager.createFromWorld(u,t,x,y,{saveMode:o.World,includeEntities:i}),a.push({id:u,off:{x:x.x-r.min.x,y:x.y-r.min.y,z:x.z-r.min.z},size:f({min:x,max:y})}),yield}return a}export function*stampSteps(t,o,e,r,n,i=o.min){for(const e of l(o,t))x(t,e.from,e.to)&&(yield*airSteps(t,{min:e.from,max:e.to}))
return yield*placeTilesSteps(t,i,e,r,n)}export function*placeTilesSteps(t,o,n,i,a){const m=u(t),s=(n??[]).map((t,e)=>{const r={x:o.x+t.off.x,y:o.y+t.off.y,z:o.z+t.off.z},n=r.y+t.size.y-1
return{i:e,at:r,size:t.size,fits:r.y>=m.min&&n<=m.top,none:n<m.min||r.y>m.top}})
s.sort((t,o)=>Number(t.fits)-Number(o.fits)||t.at.y-o.at.y)
let c=0,f=0
for(const o of s){if(o.none){f++
continue}let n=o.size.y
try{o.fits?(e.structureManager.place(i(o.i),t,o.at,{includeEntities:a}),yield):(n=yield*h(t,i(o.i),o.at,o.size,m,a),f++)}catch(t){return r("plots.stamp",t),{ok:!1,error:`${t}`,placed:c}}n&&c++}return{ok:!0,placed:c,cut:f}}let d=0
function*h(t,r,n,i,a,s){const c=Math.max(0,a.min-n.y),l=Math.max(0,n.y+i.y-1-a.top),y=i.y-c-l
if(y<1||c&&l||i.y>a.top-a.min+1)return 0
const u=c||-l,p={x:n.x,y:n.y+u,z:n.z},z=n.x+i.x-1,h=n.z+i.z-1,M=c?{min:{x:n.x,y:n.y+i.y,z:n.z},max:{x:z,y:n.y+i.y-1+c,z:h}}:{min:{x:n.x,y:n.y-l,z:n.z},max:{x:z,y:n.y-1,z:h}},g={min:p,max:{x:z,y:p.y+i.y-1,z:h}},v="sgplot:part_"+d++,S="sgplot:part_"+d++
m(v),m(S)
const E=x(t,M.min,M.max),w=s?new Set(function(t,o){return t.getEntities({location:{...o.min},volume:f(o)}).filter(t=>"minecraft:player"!==t.typeId).map(t=>t.id)}(t,g)):void 0
try{E&&e.structureManager.createFromWorld(v,t,M.min,M.max,{saveMode:o.Memory,includeEntities:!1}),e.structureManager.place(r,t,p,{includeEntities:s}),yield
const i={x:n.x,y:p.y+c,z:n.z},a={x:z,y:p.y+c+y-1,z:h}
e.structureManager.createFromWorld(S,t,i,a,{saveMode:o.Memory,includeEntities:s}),w&&function(t,o,e){for(const r of t.getEntities({location:{...o.min},volume:f(o)}))if("minecraft:player"!==r.typeId&&!e.has(r.id))try{r.remove()}catch{}}(t,g,w),e.structureManager.place(S,t,{x:n.x,y:n.y+c,z:n.z},{includeEntities:s}),yield,E?(e.structureManager.place(v,t,M.min,{includeEntities:!1}),yield):yield*airSteps(t,M)}finally{m(v),m(S)}return y}export function tilesFit(t,o){const e=f(t)
return(o??[]).every(t=>t.off.x>=0&&t.off.y>=0&&t.off.z>=0&&t.off.x+t.size.x<=e.x&&t.off.z+t.size.z<=e.z)}export function tilesTop(t,o){return(o??[]).reduce((o,e)=>Math.max(o,t.y+e.off.y+e.size.y-1),-1/0)}