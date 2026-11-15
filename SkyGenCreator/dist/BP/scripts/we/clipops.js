import{BlockPermutation as e}from"@minecraft/server"
import{err as t,info as r,ok as o}from"../core/ui.js"
import{commas as n,vecStr as a}from"../core/util.js"
import{clipBlocks as s,copySelection as i,deleteSchem as c,describeClip as m,flipClip as d,getClip as f,listSchems as u,loadSchem as l,pasteBounds as p,pasteSkipAir as h,placeClip as y,rotateClip as g,saveSchem as $}from"./clipboard.js"
import{runEdit as x}from"./ops.js"
import{getSelection as w}from"./selection.js"
import{volumeOf as b}from"./struct.js"
let v
function k(e,r){return t(e,String(r?.message??r)),!1}export function doCopy(e){try{const t=i(e)
return o(e,`Copied ${m(t)}`),r(e,"§7Paste puts it back the same way round relative to you. §f/schem save <name>§7 keeps it forever."),!0}catch(t){return k(e,t)}}export function doCut(t){const r=w(t)
if(!r)return k(t,new Error("Select two corners first with the wand."))
try{i(t)}catch(e){return k(t,e)}return x(t,{label:"Cut",dimension:r.dimension,bounds:r,estimate:b(r.min,r.max),plan:t=>(t.note="Copied to your clipboard - §f/paste§7 puts it somewhere else.",t.fillCuboid(r.min,r.max,(v||(v=e.resolve("minecraft:air")),v)))})}export function doPaste(e,t){const i=f(e)
if(!i)return k(e,new Error("Nothing copied yet. Select an area and use §f/copy§c."))
const c=p(e,i),m=e.dimension.heightRange
return c.min.y<m.min||c.max.y>m.max-1?k(e,new Error(`That paste would reach y ${c.min.y} to ${c.max.y}, and this dimension only goes from ${m.min} to ${m.max-1}. Move up or down and paste again.`)):t&&(i.rot||i.mx||i.mz)?k(e,new Error("§fpaste skipair§c cannot turn blocks. Paste without skipair, or use §f/rotate§c to get back to 0°.")):x(e,{label:t?"Paste (skip air)":"Paste",bounds:{min:c.min,max:c.max},estimate:s(i),plan:function*(e){if(t)yield*h(e,i,c.origin)
else{try{y(i,e.dimension,c.origin),e.changed+=s(i)}catch(t){e.skipped+=s(i),e.note=`The paste failed: ${t?.message??t}. Stand closer so the chunks are loaded.`}e.since=e.budget,yield}},onDone:t=>{o(e,`Pasted at §f${a(c.origin)}§a (${n(t.changed)} blocks). §f/undo§a takes it back.`),t.note&&r(e,t.note)}})}export function doRotate(e,t){try{const r=g(e,t)
return o(e,`Clipboard is now at §f${r.rot}°§a. ${m(r)}`),!0}catch(t){return k(e,t)}}export function doFlip(e,t){const r=String(t??"").toLowerCase()
if("x"!==r&&"z"!==r)return k(e,new Error("Flip along §fx§c or §fz§c."))
try{const t=d(e,r)
return o(e,`Flipped. ${m(t)}`),!0}catch(t){return k(e,t)}}export function doSchem(e,n,a){try{if("list"===n){const t=u()
return e.sendMessage(t.length?`§8--- §bSchematics §8---\n§f${t.join("§7, §f")}`:"§7No schematics saved yet. Copy something and use §f/schem save <name>§7."),!0}if(!a)return t(e,`§f/schem ${n}§c needs a name, for example §f/schem ${n} starter_island§c.`),!1
if("save"===n){const t=$(e,a)
return o(e,`Saved schematic §f${t}§a. It survives restarts - §f/schem load ${t}§a then §f/paste§a.`),!0}if("load"===n){const t=l(e,a)
return o(e,`Loaded §f${t.name}§a. ${m(t)}`),r(e,"§7Stand where you want it and use §f/paste§7."),!0}if("delete"===n){const r=c(a)
return r?o(e,`Deleted schematic §f${a}§a.`):t(e,`There is no schematic called "${a}".`),r}return t(e,"Use §f/schem save|load|list|delete [name]§c."),!1}catch(t){return k(e,t)}}