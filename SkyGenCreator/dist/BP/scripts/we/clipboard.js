import{StructureMirrorAxis as e,StructureRotation as t,StructureSaveMode as o,world as r}from"@minecraft/server"
import{Store as i}from"../core/db.js"
import{addVec as n,floorVec as s,subVec as c}from"../core/util.js"
import{getSelection as f}from"./selection.js"
import{captureRegion as a,deleteCapture as p,placeCapture as m,rotatedSize as l,safeDelete as u,SCHEM_PREFIX as d,sizeOf as h,transformAnchor as x}from"./struct.js"
const z=new Map,g=new i("we_schems",()=>({}))
function y(){return g.data}export function getClip(e){return z.get(e.id)}function w(e,t){const o=z.get(e.id)
o&&!o.persistent&&p(o.cap),z.set(e.id,t)}export function dropClip(e){const t=z.get(e)
t&&!t.persistent&&p(t.cap),z.delete(e)}export function clipTransform(o){return{rotation:(n=o.rot,90===n?t.Rotate90:180===n?t.Rotate180:270===n?t.Rotate270:t.None),mirror:(r=o.mx,i=o.mz,r&&i?e.XZ:r?e.X:i?e.Z:e.None)}
var r,i,n}export function describeClip(e){if(!e)return"§7Clipboard is empty."
const t=e.size,o=[]
return e.rot&&o.push(`rotated ${e.rot}°`),e.mx&&o.push("flipped x"),e.mz&&o.push("flipped z"),e.name&&o.push(`schematic "${e.name}"`),`§7${t.x} x ${t.y} x ${t.z} §8= §f${t.x*t.y*t.z}§7 blocks${o.length?` §8(${o.join(", ")})`:""}`}export function copySelection(e){const t=f(e)
if(!t)throw new Error("Select two corners first with the wand.")
const o={cap:a(t.dimension,t.min,t.max,"clip"),size:h(t.min,t.max),offset:c(t.min,s(e.location)),dimId:t.dimension.id,rot:0,mx:!1,mz:!1,persistent:!1}
return w(e,o),o}export function pasteBounds(e,t){const{rotation:o,mirror:r}=clipTransform(t),i=l(t.size,o),c=x(t.offset,t.size,o,r),f=n(s(e.location),c)
return{origin:f,size:i,min:f,max:{x:f.x+i.x-1,y:f.y+i.y-1,z:f.z+i.z-1}}}export function placeClip(e,t,o){m(e.cap,t,o,clipTransform(e))}export function*pasteSkipAir(e,t,o){for(const i of t.cap.tiles){const t=r.structureManager.get(i.id)
if(t)for(let r=0;r<i.size.x;r++)for(let n=0;n<i.size.y;n++)for(let s=0;s<i.size.z;s++){if(e.canceled)return
let c
try{c=t.getBlockPermutation({x:r,y:n,z:s})}catch{c=void 0}c&&"minecraft:air"!==c.type.id?(e.setBlock({x:o.x+i.off.x+r,y:o.y+i.off.y+n,z:o.z+i.off.z+s},c),e.due()&&(yield)):(e.visited++,e.since++,e.due()&&(yield))}}}export function rotateClip(e,t){const o=z.get(e.id)
if(!o)throw new Error("Nothing copied yet - use §f/copy§c first.")
const r=(90*Math.round(t/90)%360+360)%360
return o.rot=(o.rot+r)%360,o}export function flipClip(e,t){const o=z.get(e.id)
if(!o)throw new Error("Nothing copied yet - use §f/copy§c first.")
let r=String(t).toLowerCase()
return 90!==o.rot&&270!==o.rot||(r="x"===r?"z":"x"),"x"===r?o.mx=!o.mx:o.mz=!o.mz,o}export function schemName(e){const t=String(e??"").trim().toLowerCase().replace(/[^a-z0-9_]/g,"_")
if(!t)throw new Error("Give the schematic a name, like §fmy_island§c.")
if(t.length>32)throw new Error("That name is too long (32 characters max).")
return t}export function listSchems(){return Object.keys(y()).sort()}export function schemInfo(e){return y()[e]}export function saveSchem(e,t){const i=z.get(e.id)
if(!i)throw new Error("Nothing copied yet - select an area and use §f/copy§c first.")
const n=schemName(t)
deleteSchem(n)
const s=`${d}${n}`,c=[]
try{for(let e=0;e<i.cap.tiles.length;e++){const t=r.structureManager.get(i.cap.tiles[e].id)
if(!t)throw new Error("The copied blocks are no longer in memory - copy again.")
t.saveAs(`${s}_${e}`,o.World),c.push({off:i.cap.tiles[e].off,size:i.cap.tiles[e].size})}}catch(e){for(let e=0;e<c.length;e++)u(`${s}_${e}`)
throw e}return y()[n]={size:i.size,offset:i.offset,tiles:c,blocks:i.size.x*i.size.y*i.size.z},g.flush(),n}export function loadSchem(e,t){const o=schemName(t),i=y()[o]
if(!i)throw new Error(`There is no schematic called "${o}". Try §f/schem list§c.`)
const n=`${d}${o}`,s=i.tiles.map((e,t)=>({id:`${n}_${t}`,off:e.off,size:e.size}))
if(!r.structureManager.get(s[0]?.id??""))throw new Error(`The blocks for "${o}" are missing from this world. Save it again.`)
const c={cap:{id:n,dimId:e.dimension.id,size:i.size,tiles:s,persistent:!0},size:i.size,offset:i.offset??{x:0,y:0,z:0},dimId:e.dimension.id,rot:0,mx:!1,mz:!1,persistent:!0,name:o}
return w(e,c),c}export function deleteSchem(e){const t=schemName(e),o=y()[t]
if(!o)return!1
const r=`${d}${t}`
for(let e=0;e<o.tiles.length;e++)u(`${r}_${e}`)
return delete y()[t],g.flush(),!0}export function clipBlocks(e){return e.size.x*e.size.y*e.size.z}