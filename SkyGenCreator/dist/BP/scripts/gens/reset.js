import{world as e}from"@minecraft/server"
import{Store as t}from"../core/db.js"
import{every as o,warnThrottled as n}from"../core/events.js"
import{addResetPart as r}from"../core/reset.js"
import{parsePosKey as s}from"../core/util.js"
import{clearBlock as i}from"./actions.js"
import{getGenType as a}from"./registry.js"
import{deleteGenByKey as c,dropTrustOf as d,flushShards as f,getGenByKey as m,gensOf as l,setGenOwner as p}from"./storage.js"
const u=new t("gens_reset_blocks",()=>({}))
let v,g
export function setParkedGenRemover(e){v="function"==typeof e?e:void 0}export function setGenKeeper(e){g="function"==typeof e?e:void 0}function y(t,o){let n
try{n=e.getDimension(t)}catch{return{state:"never"}}const r=n.heightRange
if(o.y<r.min||o.y>=r.max)return{state:"never"}
try{return n.getBlock(o)?{state:"ok",dimension:n}:{state:"unloaded"}}catch{return{state:"unloaded"}}}export function removeGensOf(e){const t={removed:0,given:0,cleared:0,later:0,parked:0}
let o=!1
for(const n of l(e)){const r=g?.(e,n.dimId,n.pos)
if(r&&p(n.key,r.id,r.name)){t.given++
continue}c(n.key),t.removed++
const s=y(n.dimId,n.pos)
"ok"===s.state?i(s.dimension,n.pos,a(n.rec.t))&&t.cleared++:"unloaded"===s.state&&(u.data[n.key]=n.rec.t,o=!0,t.later++)}return f(),o&&u.flush(),v&&(t.parked=v(e)),t}export function pendingGenBlocks(){return Object.keys(u.data)}function k(){const e=Object.keys(u.data)
if(!e.length)return
let t=!1
for(const o of e.slice(0,50)){const e=u.data[o]
if(m(o)){delete u.data[o],t=!0
continue}const{dimId:r,pos:c}=s(o),d=y(r,c)
if("unloaded"!==d.state){if("ok"===d.state)try{i(d.dimension,c,a(e))}catch(e){n("gens.reset.sweep",e)}delete u.data[o],t=!0}}t&&u.save()}export function initGenReset(){o(100,"gens.reset",k)}r({id:"gens",label:"Gens (removes every gen they own)",order:30,world:e=>{removeGensOf(e.id),d(e.id)}})
