import{faceOffset as o}from"../core/util.js"
export const LOOK_RANGE=32
const t=new Map
export function placeMode(o){return t.get(o.id)??"stand"}export function togglePlaceMode(o){t.set(o.id,"look"===placeMode(o)?"stand":"look")}export function placeLabel(o){return"look"===o?"Target block":"Where I stand"}function e(o){return Math.round(100*o)/100}export function spotFor(t,n=placeMode(t)){const r=t.dimension.id
if("look"===n){const e=t.getBlockFromViewDirection({maxDistance:32})
if(!e)return{error:'Look at a block within 32 blocks, or switch Placement to "Where I stand".'}
const n=e.block.location,c=o(e.face)
return{dim:r,pos:{x:n.x+c.x+.5,y:n.y+c.y,z:n.z+c.z+.5}}}const c=t.location
return{dim:r,pos:{x:e(c.x),y:e(c.y),z:e(c.z)}}}const n={"minecraft:overworld":"Overworld","minecraft:nether":"Nether","minecraft:the_end":"The End"}
export function dimName(o){return n[o]??o}export function distanceTo(o,t){if(o.dimension.id!==t.dim)return 1/0
const e=o.location
return Math.hypot(e.x-t.pos.x,e.y-t.pos.y,e.z-t.pos.z)}export function distanceText(o,t){const e=distanceTo(o,t)
return e===1/0?"other dimension":`${Math.round(e)} blocks away`}export function posText(o){return`${Math.floor(o.x)} ${Math.round(100*o.y)/100} ${Math.floor(o.z)}`}