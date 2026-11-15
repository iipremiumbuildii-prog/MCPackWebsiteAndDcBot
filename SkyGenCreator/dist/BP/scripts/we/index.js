import{world as r}from"@minecraft/server"
import{registerModule as o}from"../core/modules.js"
import{flow as e}from"../core/ui.js"
import{forgetBrushPlayer as i,initBrush as t,setBrushMenuOpener as m}from"./brush.js"
import{dropClip as s}from"./clipboard.js"
import{initHistory as p}from"./history.js"
import{openWorldEdit as c}from"./menu.js"
import{openBrushMenu as n}from"./menu2.js"
import{forgetPlayer as d,initSelectionDisplay as l,initWand as j,setMenuOpener as u}from"./selection.js"
import{cleanupLeftovers as f}from"./struct.js"
import"./cmd_select.js"
import"./cmd_region.js"
import"./cmd_shapes.js"
import"./cmd_clip.js"
import"./cmd_misc.js"
import"./reset.js"
u(r=>e(r,c)),m(r=>e(r,n)),j(),t(),o({id:"we",init(){p(),l()
const o=f()
o&&console.warn(`[SkyGen] WorldEdit cleaned up ${o} leftover structure(s).`),r.afterEvents.playerLeave.subscribe(r=>{s(r.playerId),d(r.playerId),i(r.playerId)})},adminMenu:{id:"we",text:"WorldEdit\n§8build tools, limits",icon:"textures/ui/icon_recipe_construction",open:(r,o)=>c(r,o)}})
