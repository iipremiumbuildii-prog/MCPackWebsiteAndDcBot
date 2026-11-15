import{ItemStack as e}from"@minecraft/server"
import{command as o}from"../core/cmd.js"
import{flow as t,info as r,ok as n}from"../core/ui.js"
import{BRUSH_ID as a,BRUSH_SHAPES as p,configureBrush as i,describeBrush as u,getBrush as l}from"./brush.js"
import{clearHistory as y}from"./history.js"
import{openWorldEdit as s}from"./menu.js"
import{doAscend as m,doDescend as d,doThru as c,doUnstuck as h,doUp as f}from"./nav.js"
import{applyHistory as b,cancelJob as g}from"./ops.js"
function w(e,t,r,n){o({name:e,description:t,permission:"builder",params:r},n)}w("undo","Take back your last edit",[{name:"count",type:"int",optional:!0}],(e,o)=>{b(e.player,o,"undo")}),w("redo","Put back what you undid",[{name:"count",type:"int",optional:!0}],(e,o)=>{b(e.player,o,"redo")}),w("clearhistory","Forget your undo history",[],e=>{const o=y(e.player.id)
n(e.player,`Cleared ${o} saved step(s).`)}),w("wecancel","Stop the edit you have running",[],e=>{g(e.player)?r(e.player,"Stopping..."):r(e.player,"You have nothing running.")}),w("we","Open the WorldEdit menu",[],e=>{t(e.player,s)}),w("brush","Set your brush - hold the WorldEdit Brush and aim",[{name:"shape",type:"enum",values:p},{name:"pattern",type:"string",optional:!0},{name:"radius",type:"int",optional:!0},{name:"height",type:"int",optional:!0}],(o,t,n,p,y)=>{if(!i(o.player,t,n,p,y)||"none"===t)return
const s=o.player.getComponent("minecraft:inventory")?.container
if(s&&!s.contains(new e(a,1))){const t=s.addItem(new e(a,1))
t&&o.player.dimension.spawnItem(t,o.player.location),r(o.player,`§7Brush tool added to your inventory. ${u(l(o.player))}`)}}),w("up","Teleport up and put a block under your feet",[{name:"amount",type:"int"}],(e,o)=>{f(e.player,o)}),w("thru","Step through the wall in front of you",[],e=>{c(e.player)}),w("ascend","Go up to the next floor",[],e=>{m(e.player)}),w("descend","Go down to the floor below",[],e=>{d(e.player)}),w("unstuck","Get out of a block you are inside",[],e=>{h(e.player)})
