import{ItemStack as e,world as n}from"@minecraft/server"
import{requireAdmin as t}from"../core/perm.js"
import{confirm as o,err as a,menu as i,modal as r,ok as s}from"../core/ui.js"
import{activeJoin as c,cleanName as u,clearJoinScene as l,createScene as d,currentScene as m,deleteScene as f,dimName as p,duplicateScene as y,getScene as h,JOIN_MODES as w,joinConfig as x,listScenes as $,nextSceneName as g,save as v,sceneDuration as j,setCurrentScene as b,setFirstJoinScene as k,setJoinConfig as C,uniqueName as _}from"./data.js"
import{duringSummary as I,fadeSummary as N,lookSummary as P,openDuring as W,openFades as S,openLook as D}from"./options.js"
import{playCutscene as J}from"./play.js"
import{openPoints as R}from"./points.js"
const F="sg:camera_wand",M=(e,n)=>()=>t(e)?n():void 0
export function joinSummary(){const e=x(),n=h(e.id)
return"off"!==e.mode&&n?`${n.name} - ${"first"===e.mode?"first join only":"every join"}, after ${e.delay}s`:"off"}export function sceneRow(e,n){const t=e.points.length,o=x(),a=o.id===e.id&&"off"!==o.mode?"§aplays on join§7,":`${t} point${1===t?"":"s"},`
return`${e.name}\n§r§7${a} ${j(e)}s`}function T(e){const n=e.getComponent("minecraft:inventory")?.container
if(!n)return!0
for(let e=0;e<n.size;e++)if(n.getItem(e)?.typeId===F)return!0
return!1}export function openCinemaFor(e){const n=m(e),t=()=>openCinema(e,void 0)
return n?openScene(e,n,t):t()}export async function openCinema(n,o){const a=()=>openCinema(n,o),u=m(n)
await i(n,{title:"Cutscenes",body:`§7Fly the camera path with the §dCamera Wand§7: every use adds a point at your eyes, looking where you look. Sneak + use opens this editor.\n\n§7Join cutscene: §f${joinSummary()}\n§7The wand records into: §f${u?u.name:"a new cutscene"}`,buttons:[{text:"§aNew cutscene",icon:"textures/ui/color_plus",run:M(n,()=>async function(e,n){const o=await r(e,{title:"New cutscene",fields:[{key:"name",type:"text",label:"Name (also what /cutscene play uses)",placeholder:"Welcome tour",value:g()},{key:"firstJoin",type:"toggle",label:A(void 0),value:!c()}]})
if(!o)return n()
if(!t(e))return
const a=d(o.name||g(),e.dimension.id)
b(e,a)
const i=o.firstJoin?` ${B(a)}`:""
return s(e,`Created §f${a.name}§a in ${p(a.dim)}. The Camera Wand now adds points to it.${i}`),openScene(e,a,n)}(n,a))},{text:"Join cutscene",icon:"textures/ui/world_glyph_color",run:M(n,()=>async function(e,n){const o=x(),a=$(),i=await r(e,{title:"Join cutscene",fields:[{key:"scene",type:"dropdown",label:"Cutscene a player sees when they join",options:["None",...a.map(e=>e.name)],value:Math.max(0,a.findIndex(e=>e.id===o.id)+1)},{key:"mode",type:"dropdown",label:"When",options:w.map(e=>e.name),value:Math.max(0,w.findIndex(e=>e.id===o.mode))},{key:"delay",type:"slider",label:"Wait after they join (seconds) - their world has to finish loading first",min:0,max:20,step:.5,value:o.delay}]})
if(!i)return n()
if(!t(e))return
const c=i.scene>0?a[i.scene-1]:void 0
return C({id:c?.id??0,mode:(w[i.mode]??w[0]).id,delay:Math.round(2*(Number(i.delay)||0))/2}),s(e,`Join cutscene: ${joinSummary()}.`),n()}(n,a))},!T(n)&&{text:"Get the Camera Wand",icon:"textures/items/camera_wand",run:M(n,()=>(function(n){const t=n.getComponent("minecraft:inventory")?.container?.addItem(new e(F,1))
t&&n.dimension.spawnItem(t,n.location),s(n,"Here is the §dCamera Wand§a. Use it where the camera should be; sneak + use opens this editor.")}(n),a()))},...$().map(e=>({text:sceneRow(e,n),run:()=>openScene(n,e,a)}))],back:o})}function L(e){const n=c()
return n&&n.scene.id===e.id?n.mode:void 0}export function newPlayersButton(e){const n=L(e)
return"every"===n?"Plays on every join":"New players see it: "+("first"===n?"§aon":"§7off")}function A(e){const n=c()
let t=""
return n&&n.scene.id!==e?.id?t=`\n§7Now §f${n.scene.name}§7 plays on join - turning this on replaces it.`:"every"===n?.mode&&(t="\n§7It plays on every join now - turn this on for new players only."),`Play it once for new players when they join${t}`}function B(e){const n=k(e)
return`New players see §f${e.name}§a once, ${x().delay}s after they first join.`+(n?` It replaces §f${n.name}§a as the join cutscene.`:"")+(e.points.length?"":" Record its points soon - a new player who joins before it has any sees nothing.")}function G(e){const n=e.points.length
return`§7Points: §f${n}§7   Length: §f${j(e)}s§7   In: §f${p(e.dim)}\n§7Look: §f${P(e)}\n§7Fades: §f${N(e)}\n§7During: §f${I(e)}\n§7Command: §f/cutscene play "${e.name}"\n\n`+(n?"§8The Camera Wand now adds points to this cutscene.":"§eNo points yet - use the Camera Wand where the camera should be.")}export async function openScene(e,c,d){b(e,c)
const p=()=>{const n=h(c.id)
return n?openScene(e,n,d):d?.()}
await i(e,{title:c.name,body:G(c),buttons:[{text:"Points",icon:"textures/ui/editIcon",run:()=>R(e,c,p)},{text:"Play it for me now",icon:"textures/items/sugar",run:M(e,()=>z(e,c,e,p))},{text:"Play it for a player",icon:"textures/items/paper",run:M(e,()=>async function(e,t,o){await i(e,{title:"Play it for...",body:`§7Who should watch §f${t.name}§7?`,buttons:n.getAllPlayers().map(n=>({text:n.name,run:M(e,()=>z(e,t,n,o))})),back:o})}(e,c,p))},{text:"Look mode",icon:"textures/ui/magnifyingGlass",run:()=>D(e,c,p)},{text:"Fades",icon:"textures/ui/refresh",run:()=>S(e,c,p)},{text:"During the cutscene",icon:"textures/ui/settings_glyph_color_2x",run:()=>W(e,c,p)},{text:newPlayersButton(c),icon:"textures/ui/world_glyph_color",run:M(e,()=>async function(e,n,o){const a=await r(e,{title:"New players",fields:[{key:"on",type:"toggle",label:A(n),value:"first"===L(n)}]})
if(!a)return o()
if(!t(e))return
const i="first"===L(n)
return a.on&&!i?s(e,B(n)):!a.on&&i&&l(n)&&s(e,`§f${n.name}§a no longer plays for new players - no cutscene plays on join now.`),o()}(e,c,p))},{text:"Rename",icon:"textures/ui/book_edit_default",run:M(e,()=>async function(e,n,o){const i=await r(e,{title:"Rename cutscene",fields:[{key:"name",type:"text",label:"Name (also what /cutscene play uses)",placeholder:n.name,value:n.name}]})
if(!i)return o()
if(!t(e))return
const c=u(i.name)
return c?(n.name=_(c,n.id),v(),s(e,`Renamed to §f${n.name}§a.`),o()):(a(e,"A cutscene needs a name."),o())}(e,c,p))},{text:"Duplicate",icon:"textures/ui/copy",run:M(e,()=>function(e,n,t){const o=y(n)
return s(e,`Made §f${o.name}§a - the Camera Wand now records into the copy.`),openScene(e,o,t)}(e,c,d))},{text:"§cDelete",icon:"textures/ui/trash_default",run:M(e,()=>async function(e,n,a,i){if(!await o(e,"Delete cutscene",`Delete §f${n.name}§r and its ${n.points.length} points? This cannot be undone.`,"Delete"))return i()
if(!t(e))return
const r=f(n)
return m(e)||b(e,void 0),s(e,`Deleted ${n.name}.${r?" It was the join cutscene, so that is off now.":""}`),a?.()}(e,c,d,p))}],back:d})}function z(e,n,t,o){const i=J(t,n,{reason:"preview"})
return i.ok?t.id!==e.id?(s(e,`Playing §f${n.name}§a for §f${t.name}§a.`),o()):void 0:(a(e,i.error),o())}