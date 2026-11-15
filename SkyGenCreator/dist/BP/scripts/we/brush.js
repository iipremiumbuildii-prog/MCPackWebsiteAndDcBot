import{system as e}from"@minecraft/server"
import{getPlayerData as r,setPlayerData as t}from"../core/db.js"
import{onInteractBefore as s,onItemUseBefore as n,PRIORITY as o}from"../core/events.js"
import{isBuilder as i}from"../core/perm.js"
import{err as u,info as c,ok as h}from"../core/ui.js"
import{clamp as a}from"../core/util.js"
import{runEdit as p}from"./ops.js"
import{parsePattern as l}from"./pattern.js"
import{cylCount as f,cylPoints as m,sphereCount as d,spherePoints as B}from"./shapes.js"
export const BRUSH_ID="sg:brush"
export const BRUSH_SHAPES=["sphere","cyl","none"]
const g="we_brush",x={shape:"none",pattern:"stone",radius:3,height:3},b=new Map
let y
export function forgetBrushPlayer(e){b.delete(e)}export function clearBrush(e){t(e,g,void 0)}export function setBrushMenuOpener(e){y=e}export function getBrush(e){const t=r(e,g,void 0)
return{...x,...t??{}}}export function setBrush(e,r){const s={...getBrush(e),...r}
return s.radius=a(Math.floor(s.radius)||1,1,24),s.height=a(Math.floor(s.height)||1,1,64),BRUSH_SHAPES.includes(s.shape)||(s.shape="none"),t(e,g,s),s}export function describeBrush(e){if("none"===e.shape)return"§7No brush set."
const r="cyl"===e.shape?`radius ${e.radius}, height ${e.height}`:`radius ${e.radius}`
return`§7${e.shape} §8| §f${e.pattern} §8| §7${r}`}export function useBrush(e){const r=getBrush(e)
if("none"===r.shape)return u(e,"No brush set yet. Try §f/brush sphere grass_block 4§c, or open §fWorldEdit > Brushes§c."),!1
let t,s
try{t=e.getBlockFromViewDirection({maxDistance:120,includeLiquidBlocks:!1,includePassableBlocks:!1})}catch{t=void 0}if(!t?.block)return u(e,"Aim at a block within 120 blocks."),!1
try{s=l(r.pattern,e)}catch(r){return u(e,String(r?.message??r)),!1}const n={x:t.block.x,y:t.block.y,z:t.block.z},o=r.radius
if("cyl"===r.shape){const t=r.height,i={x:n.x,y:n.y-Math.floor(t/2),z:n.z}
return p(e,{label:"Brush",bounds:{min:{x:i.x-o,y:i.y,z:i.z-o},max:{x:i.x+o,y:i.y+t-1,z:i.z+o}},estimate:f(o,t,!1),plan:e=>e.paintPoints(m(i,o,t,!1),s)})}return p(e,{label:"Brush",bounds:{min:{x:n.x-o,y:n.y-o,z:n.z-o},max:{x:n.x+o,y:n.y+o,z:n.z+o}},estimate:d(o,o,o,!1),plan:e=>e.paintPoints(B(n,o,o,o,!1),s)})}export function configureBrush(e,r,t,s,n){if("none"===r)return setBrush(e,{shape:"none"}),h(e,"Brush cleared."),!0
if(t)try{l(t,e)}catch(r){return u(e,String(r?.message??r)),!1}const o=setBrush(e,{shape:r,pattern:t??getBrush(e).pattern,radius:s??getBrush(e).radius,height:n??getBrush(e).height})
return h(e,`Brush set: ${describeBrush(o)}`),c(e,"§7Hold the §fWorldEdit Brush§7 and aim at a block. §fSneak + use§7 opens the brush menu."),!0}function k(r){const t=e.currentTick
return!(t-(b.get(r.id)??-100)<5||(b.set(r.id,t),0))}export function initBrush(){n(o.WAND,r=>{if(r.itemStack?.typeId!==BRUSH_ID)return!1
const t=r.source
return!!i(t)&&(r.cancel=!0,!k(t)||(t.isSneaking?e.run(()=>y?.(t)):e.run(()=>useBrush(t)),!0))},"we.brush.itemUse"),s(o.WAND,r=>{if(r.itemStack?.typeId!==BRUSH_ID)return!1
const t=r.player
return!(!i(t)||(r.cancel=!0,r.isFirstEvent&&k(t)&&(t.isSneaking?e.run(()=>y?.(t)):e.run(()=>useBrush(t)),0)))},"we.brush.interact")}