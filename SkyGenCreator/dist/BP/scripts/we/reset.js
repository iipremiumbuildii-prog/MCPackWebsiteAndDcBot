import{addResetPart as r}from"../core/reset.js"
import{clearBrush as o,forgetBrushPlayer as i}from"./brush.js"
import{dropClip as d}from"./clipboard.js"
import{clearHistory as s}from"./history.js"
import{forgetPlayer as t}from"./selection.js"
r({id:"worldedit",label:"WorldEdit (undo history, clipboard, selection, brush)",order:60,world:r=>{s(r.id),d(r.id),t(r.id),i(r.id)},player:r=>o(r)})
