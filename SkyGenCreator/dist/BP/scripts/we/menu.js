import{ItemStack as t}from"@minecraft/server"
import{isAdmin as e}from"../core/perm.js"
import{err as n,info as o,menu as i,modal as r,ok as a}from"../core/ui.js"
import{openLimits as l}from"./limits.js"
import{floorVec as s,prettyId as c}from"../core/util.js"
import{describeClip as u,getClip as d}from"./clipboard.js"
import{historyCounts as p}from"./history.js"
import{ISLAND_STYLES as m}from"./island.js"
import{openBrushMenu as f,openClipMenu as x,openHelpMenu as y,openHistoryMenu as k,openNavMenu as h}from"./menu2.js"
import{PATTERN_HELP as b}from"./pattern.js"
import{doCenter as w,doDrain as v,doHollow as g,doLine as S,doMove as C,doNaturalize as j,doOverlay as _,doReplace as $,doSet as R,doShell as W,doStack as B}from"./region.js"
import{doCount as z,doDistr as F}from"./reports.js"
import{clearSelection as G,describeSelection as H,DIRECTIONS as P,expandSelection as E,outsetSelection as I,setPos1 as D,setPos2 as L,shiftSelection as M,WAND_ID as q}from"./selection.js"
import{doCyl as N,doIsland as U,doPlatform as A,doPyramid as O,doSphere as T}from"./shapeops.js"
const V="textures/ui/magnifyingGlass",Y="textures/ui/icon_recipe_item",J="textures/ui/icon_recipe_equipment",K="textures/ui/icon_recipe_nature",Q=["stone","grass_block","dirt","sand","cobblestone","oak_planks","glass","water","air"]
export function openWorldEdit(t,n){const o=()=>openWorldEdit(t,n),a=d(t),s=p(t),b=`§l§bSelection§r\n${H(t)}\n\n§l§bClipboard§r\n${u(a)}\n\n§7Undo steps: §f${s.undo}§7  Redo: §f${s.redo}`
return i(t,{title:"§lWorldEdit",body:b,buttons:[{text:"Selection",icon:V,run:()=>Z(t,o)},{text:"Fill & Replace",icon:Y,run:()=>et(t,o)},{text:"Shapes",icon:J,run:()=>ot(t,o)},{text:"§lIsland Generator",icon:K,run:()=>async function(t,e){const n=await r(t,{title:"Island Generator",fields:[{key:"radius",type:"slider",label:"Radius (blocks)",min:3,max:64,value:14},{key:"style",type:"dropdown",label:"Style",options:m.map(c),value:0}]})
return n?void U(t,n.radius,m[n.style]??"classic"):e()}(t,o)},{text:"Clipboard & Schematics",icon:"textures/ui/copy",run:()=>x(t,o)},{text:"Brushes",icon:"textures/ui/creative_icon",run:()=>f(t,o)},{text:`Undo / Redo §8(${s.undo}/${s.redo})`,icon:"textures/ui/refresh",run:()=>k(t,o)},{text:"Navigation",icon:"textures/ui/arrow_left",run:()=>h(t,o)},{text:"Help",icon:"textures/ui/chat_send",run:()=>y(t,o)},e(t)&&{text:"Limits §8(admins)",icon:"textures/ui/timer",run:()=>l(t,o)}],back:n})}export async function pickPattern(t,e,n){let o
return await i(t,{title:e,body:`${n?`${n}\n\n`:""}${b}`,buttons:[{text:"§lBlock in my hand",run:()=>o="hand"},{text:"§lMix of my whole hotbar",run:()=>o="hotbar"},{text:"Type a pattern...",run:async()=>{const n=await r(t,{title:e,fields:[{key:"pattern",type:"text",label:"Pattern",placeholder:"70%stone,30%cobblestone"}]})
n?.pattern&&(o=n.pattern)}},...Q.map(t=>({text:c(t),run:()=>o=t}))]}),o}async function X(t,e){const n=await r(t,{title:e,fields:[{key:"mask",type:"text",label:"Mask (air, #solid, #existing, stone,dirt, !stone)",placeholder:"#existing"}]})
return n?.mask}function Z(e,l){const c=()=>Z(e,l)
return i(e,{title:"Selection",body:H(e),buttons:[{text:"Get the wand",icon:"textures/ui/icon_recipe_construction",run:()=>{const n=e.getComponent("minecraft:inventory")?.container,o=n?.addItem(new t(q,1))
return o&&e.dimension.spawnItem(o,e.location),a(e,"Wand added. Break a block = corner 1, tap a block = corner 2."),c()}},{text:"Corner 1 = where I stand",run:()=>(D(e,s(e.location)),c())},{text:"Corner 2 = where I stand",run:()=>(L(e,s(e.location)),c())},{text:"Corner 1 = target block",run:()=>(tt(e,1),c())},{text:"Corner 2 = target block",run:()=>(tt(e,2),c())},{text:"Expand, Contract, Shift",icon:V,run:()=>async function(t,e){const i=await r(t,{title:"Expand, Contract, Shift",fields:[{key:"action",type:"dropdown",label:"What to do",options:["Expand","Contract","Shift"],value:0},{key:"amount",type:"slider",label:"Blocks",min:1,max:64,value:1},{key:"dir",type:"dropdown",label:"Direction",options:P,value:0}]})
if(!i)return e()
const a=P[i.dir]??"me"
try{0===i.action?E(t,i.amount,a):1===i.action?E(t,-i.amount,a):M(t,i.amount,a),o(t,H(t))}catch(e){n(t,String(e?.message??e))}return e()}(e,c)},{text:"Grow or shrink all sides",run:()=>async function(t,e){const i=await r(t,{title:"Grow / shrink all sides",fields:[{key:"action",type:"dropdown",label:"What to do",options:["Grow (outset)","Shrink (inset)"],value:0},{key:"amount",type:"slider",label:"Blocks",min:1,max:32,value:1}]})
if(!i)return e()
try{I(t,0===i.action?i.amount:-i.amount),o(t,H(t))}catch(e){n(t,String(e?.message??e))}return e()}(e,c)},{text:"Count blocks by mask",run:()=>async function(t,e){const n=await X(t,"Count blocks")
return n?void z(t,n):e()}(e,c)},{text:"What is it made of?",run:()=>{F(e)}},{text:"§cClear selection",icon:"textures/ui/trash",run:()=>(G(e),o(e,"Selection cleared."),c())}],back:l})}function tt(t,e){let o
try{o=t.getBlockFromViewDirection({maxDistance:300,includeLiquidBlocks:!0})?.block}catch{o=void 0}return o?1===e?D(t,s(o.location)):L(t,s(o.location)):n(t,"You are not looking at a block within 300 blocks.")}function et(t,e){const n=()=>et(t,e),o=(e,o)=>async()=>{const i=await pickPattern(t,e)
if(!i)return n()
o(i)}
return i(t,{title:"Fill & Replace",body:H(t),buttons:[{text:"§lFill the selection",icon:Y,run:o("Fill with",e=>R(t,e))},{text:"Replace block A with B",run:()=>async function(t,e){const n=await X(t,"Replace which blocks?")
if(!n)return e()
const o=await pickPattern(t,"Replace with",`§7Replacing §f${n}§7.`)
return o?void $(t,n,o):e()}(t,n)},{text:"Walls (four sides)",run:o("Walls of",e=>W(t,e,!1))},{text:"Faces (all six sides)",run:o("Faces of",e=>W(t,e,!0))},{text:"Hollow it out",run:()=>async function(t,e){const n=await r(t,{title:"Hollow",fields:[{key:"thickness",type:"slider",label:"Wall thickness",min:1,max:8,value:1}]})
return n?void g(t,n.thickness):e()}(t,n)},{text:"Overlay on the surface",run:o("Lay on top",e=>_(t,e))},{text:"Set the middle block",run:o("Middle block",e=>w(t,e))},{text:"Line from corner 1 to 2",run:o("Line of",e=>S(t,e))},{text:"Naturalize (grass/dirt)",icon:K,run:()=>{j(t)}},{text:"Drain water and lava",run:()=>{v(t,0)}},{text:"Stack copies",icon:"textures/ui/timer",run:()=>nt(t,n,"stack")},{text:"Move the blocks",run:()=>nt(t,n,"move")}],back:e})}async function nt(t,e,n){const o=await r(t,{title:"stack"===n?"Stack copies":"Move blocks",fields:[{key:"amount",type:"slider",label:"stack"===n?"How many copies":"How far (blocks)",min:1,max:"stack"===n?32:128,value:1},{key:"dir",type:"dropdown",label:"Direction",options:P.filter(t=>"vert"!==t),value:0}]})
if(!o)return e()
const i=P.filter(t=>"vert"!==t)[o.dir]??"me"
"stack"===n?B(t,o.amount,i):C(t,o.amount,i)}function ot(t,e){const n=()=>ot(t,e)
return i(t,{title:"Shapes",body:"§7Shapes are built where you are standing - no selection needed.",buttons:[{text:"§lPlatform§r\n§8a floor in the void",icon:J,run:()=>it(t,n,"platform")},{text:"Sphere",run:()=>it(t,n,"sphere")},{text:"Cylinder",run:()=>it(t,n,"cyl")},{text:"Pyramid",run:()=>it(t,n,"pyramid")}],back:e})}async function it(t,e,n){const o=await pickPattern(t,`${c(n)} made of`)
if(!o)return e()
const i=[{key:"size",type:"slider",label:"pyramid"===n?"Size":"Radius",min:1,max:64,value:5}]
"cyl"===n&&i.push({key:"height",type:"slider",label:"Height",min:1,max:128,value:8}),"platform"!==n&&i.push({key:"hollow",type:"toggle",label:"Hollow",value:!1})
const a=await r(t,{title:c(n),fields:i})
if(!a)return e()
"platform"===n?A(t,o,a.size):"sphere"===n?T(t,o,a.size,!!a.hollow):"cyl"===n?N(t,o,a.size,a.height,!!a.hollow):O(t,o,a.size,!!a.hollow)}