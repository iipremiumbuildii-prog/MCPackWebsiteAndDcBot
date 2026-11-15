import{StructureMirrorAxis as t,StructureRotation as e,StructureSaveMode as o,world as r}from"@minecraft/server"
import{addVec as n,subVec as s}from"../core/util.js"
export const ID_PREFIX="sgwe:"
export const SCHEM_PREFIX="sgwe:schem_"
let i=0
export function sizeOf(t,e){return{x:e.x-t.x+1,y:e.y-t.y+1,z:e.z-t.z+1}}export function volumeOf(t,e){const o=sizeOf(t,e)
return o.x*o.y*o.z}export function tilesOfRegion(t,e){const o=[]
for(let r=t.x;r<=e.x;r+=64)for(let n=t.y;n<=e.y;n+=384)for(let i=t.z;i<=e.z;i+=64){const f={x:r,y:n,z:i},c={x:Math.min(r+64-1,e.x),y:Math.min(n+384-1,e.y),z:Math.min(i+64-1,e.z)}
o.push({from:f,to:c,off:s(f,t),size:sizeOf(f,c)})}return o}export function safeDelete(t){try{r.structureManager.delete(t)}catch{}}export function captureRegion(t,e,n,s,f=o.Memory,c){const a=c??`sgwe:${s}_${i++}_${Date.now().toString(36)}`,x=[]
try{const o=tilesOfRegion(e,n)
for(let e=0;e<o.length;e++){const n=o[e],s=`${a}_${e}`
safeDelete(s),r.structureManager.createFromWorld(s,t,n.from,n.to,{saveMode:f,includeEntities:!1}),x.push({id:s,off:n.off,size:n.size})}}catch(t){for(const t of x)safeDelete(t.id)
throw t}return{id:a,dimId:t.id,min:{...e},max:{...n},size:sizeOf(e,n),tiles:x,persistent:f===o.World}}export function deleteCapture(t){if(t)for(const e of t.tiles)safeDelete(e.id)}export function rotatedSize(t,o){const r=o===e.Rotate90||o===e.Rotate270
return{x:r?t.z:t.x,y:t.y,z:r?t.x:t.z}}export function transformOffset(o,r,n,s,i){let f=r.x,c=r.z
return i!==t.X&&i!==t.XZ||(f=o.x-(f+n.x)),i!==t.Z&&i!==t.XZ||(c=o.z-(c+n.z)),s===e.Rotate90?{x:o.z-(c+n.z),y:r.y,z:f}:s===e.Rotate180?{x:o.x-(f+n.x),y:r.y,z:o.z-(c+n.z)}:s===e.Rotate270?{x:c,y:r.y,z:o.x-(f+n.x)}:{x:f,y:r.y,z:c}}export function transformAnchor(o,r,n,s){let i=o.x,f=o.z
return s!==t.X&&s!==t.XZ||(i=-(i+r.x)),s!==t.Z&&s!==t.XZ||(f=-(f+r.z)),n===e.Rotate90?{x:-(f+r.z),y:o.y,z:i}:n===e.Rotate180?{x:-(i+r.x),y:o.y,z:-(f+r.z)}:n===e.Rotate270?{x:f,y:o.y,z:-(i+r.x)}:{x:i,y:o.y,z:f}}export function placeCapture(o,s,i,f={}){const c=f.rotation??e.None,a=f.mirror??t.None
for(const t of o.tiles){const e=transformOffset(o.size,t.off,t.size,c,a)
r.structureManager.place(t.id,s,n(i,e),{rotation:c,mirror:a,includeEntities:!1})}}export function cleanupLeftovers(){let t=0,e=[]
try{e=r.structureManager.getWorldStructureIds()}catch{return 0}for(const o of e)o.startsWith("sgwe:")&&!o.startsWith(SCHEM_PREFIX)&&(safeDelete(o),t++)
return t}