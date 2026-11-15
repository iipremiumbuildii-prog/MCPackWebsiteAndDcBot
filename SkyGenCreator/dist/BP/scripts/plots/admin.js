import{world as e}from"@minecraft/server"
import{fmtMoney as t}from"../core/money.js"
import{confirm as o,err as r,info as n,menu as a,modal as i,ok as s}from"../core/ui.js"
import{duration as l,parseAmount as d,vecStr as c}from"../core/util.js"
import{busyFor as p,isBusy as u,queueClear as m,queueUnload as f,slotLoaded as y}from"./jobs.js"
import{allManifests as h,deleteSave as g,isAreaSave as k,manifestOf as x,storageOverview as b}from"./saves.js"
import{captureTemplate as v,deleteFreeState as $,deleteTemplate as w,freeStateOf as S,templateFor as P}from"./states.js"
import{homeDest as z}from"./claim.js"
import{isForcing as T}from"./forceload.js"
import{cellWarnings as j,saveStateAll as A,saveStateHere as D,spaceAround as E}from"./admin_state.js"
import{isCellSlot as I}from"./cells.js"
import{migrateCells as L}from"./migrate.js"
import{boxOriginIn as N}from"./restore.js"
import{markedArea as O,startFill as W,startPlaceHere as B}from"./admin_place.js"
import{openPlotConfig as _}from"./admin_plot.js"
import{openLockPrices as F}from"./lock.js"
import{givePlotWand as C,openPresets as J,PLOT_WAND_HELP as M}from"./plotwand.js"
import{listPresets as H}from"./presets.js"
import{cfg as Z,deletePlot as q,listPlots as R,plotAt as U,plotName as G,plotSize as V,setCfg as Y,setPlotPrice as K,sizeOfSlot as Q,touch as X}from"./plots.js"
export function stateOf(e){return u(e.id)?"§bbusy":e.pending?"§epending unload":e.reserved?"§eloading":e.ownerId?`§floaded by ${e.ownerName}`:"§afree"}export function summarise(e){return`§e${G(e)}§7 ${c(e.min)} §8| ${stateOf(e)}§7 ${t(Math.max(0,e.price??0))}`}export function forceUnload(e,t){return e.ownerId?u(e.id)?{ok:!1,error:`${G(e)} is busy — try again in a moment.`}:y(e)?f(e,t):(e.pending=!0,X(),{ok:!1,error:`${G(e)}'s chunks are not loaded. It is now pending and will unload itself.`}):{ok:!1,error:`${G(e)} is already free.`}}function ee(e){q(e),$(e.id),R().some(e=>e.legacy)&&L(e=>!u(e.id)&&!e.reserved)}export function removeSpace(e,t){if(u(e.id)||e.reserved||T(e.id))return{ok:!1,error:`${G(e)} is busy — try again in a moment. It was NOT deleted.`}
if(!e.ownerId)return ee(e),t?.({ok:!0,unloaded:!1}),{ok:!0,unloaded:!1}
if(!y(e))return{ok:!1,error:`${G(e)}'s chunks are not loaded — go near it and try again. It was NOT deleted.`}
const o=forceUnload(e,o=>{o.ok&&ee(e),t?.({ok:o.ok,unloaded:!0,error:o.error??o.reason})})
return o.ok?{ok:!0,unloaded:!0,queued:!0}:o}export function deleteAllSpaces(e){const t=[...R()],o=[]
let r=0
for(const n of t){const t=G(n),a=removeSpace(n,e&&(o=>e(t,o)))
a.ok?r++:o.push({name:t,error:a.error})}return{total:t.length,started:r,kept:o}}export function deleteAll(){return deleteAllSpaces().started}export function keptText(e){const t=e.slice(0,8).map(e=>`§7- ${e.error}`)
return e.length>8&&t.push(`§7...and ${e.length-8} more.`),t.join("\n")}export function wipePlayer(e){const t=R().find(t=>t.ownerId===e)
return t?{ok:!1,error:`Their plot is loaded in ${G(t)}. Force-unload it first.`}:p(e)||R().some(t=>t.reserved===e)?{ok:!1,error:"Their plot is busy (being placed or moved) — try again in a moment."}:{ok:!0,removed:g(e)}}export function teleportTo(t,o){try{const r=z(o)
t.teleport(r.pos,{dimension:e.getDimension(r.dim),rotation:r.rot}),n(t,`Teleported to ${G(o)}.`)}catch(e){r(t,`Could not teleport: ${e}`)}}export function setTemplateFrom(t,o){const r=o??U(t.dimension,t.location)
if(!r)return{ok:!1,error:"Stand inside a plot space first (or open it from the space list)."}
if(!y(r))return{ok:!1,error:"That space's chunks are not loaded."}
let n=r
if(I(r)){const e=V(),t=N(r,e)
n={min:t,max:{x:t.x+e.x-1,y:t.y+e.y-1,z:t.z+e.z-1}}}const a=v(r,e.getDimension(r.dim),n)
return a.ok?{ok:!0,size:a.size,slot:r}:a}export function sizeLocked(){if(R().length)return`${R().length} plot space(s) already exist`
const e=h().filter(e=>e.gen).length
return e?`${e} player(s) already have a saved plot`:void 0}export function belowLocked(){const e=h().filter(e=>e.gen&&!k(e)).length
return e?`${e} saved plot(s) are still in the old box format`:P(V())?"a starter template exists (Storage > Delete the template first)":R().some(e=>!e.cell)?"some spaces are not converted to cells yet":void 0}export function openPlotsAdmin(t,c){const p=()=>openPlotsAdmin(t,c),u=R(),m=u.filter(e=>e.ownerId).length,f=V(),y=O(t),g=U(t.dimension,t.location),k=E(t.dimension,t.location),x=j()
return a(t,{title:"Plots",body:`§7Spaces: §f${u.length}§7 (§f${m}§7 in use, §f${u.length-m}§7 free)\n§7Each space owns a §f64x64§7 cell; base build area §f${f.x}x${f.z}§7, from 6 under the ground block to the build limit\n§7Starter template (fallback): §f${P(f)?"set":"none"}\n§7Area to fill: §f`+(y?`${y.max.x-y.min.x+1} x ${y.max.z-y.min.z+1} marked`:"none — mark it with the Zone Wand")+(x.length?`\n\n${x.join("\n")}`:""),buttons:[{text:"§l§aPlace a space here§r\n§8centred where you stand",icon:"textures/ui/icon_recipe_construction",run:()=>B(t,p)},{text:"Fill an area with spaces\n§8your Zone Wand area",run:()=>W(t,p)},{text:`All plots (${u.length})\n§8configure each one`,run:()=>openList(t,p)},...["cell","area"].map(e=>k&&!k.ownerId&&{text:`Save unclaimed ${e}\n§8this plot${S(k,e)?" (update)":""}`,run:()=>(D(t,e),p())}),...["cell","area"].map(e=>({text:`Save unclaimed ${e}s\n§8all free plots`,run:()=>(A(t,e),p())})),{text:"Plot Selection Wand\n§8pick plots for presets",run:()=>(C(t),s(t,"Here is your §2Plot Selection Wand§a."),n(t,M),p())},{text:`Presets (${H().length})\n§8saved unclaimed looks`,run:()=>J(t,p)},g&&{text:"Template from THIS space",run:()=>doTemplate(t,g,p)},{text:"Plot size",run:()=>async function(e,t){const o=sizeLocked(),n=V(),a=await i(e,{title:"Plot size",fields:[{key:"x",type:"slider",label:"Width (x)",min:4,max:64,value:n.x},{key:"z",type:"slider",label:"Depth (z)",min:4,max:64,value:n.z},{key:"y",type:"slider",label:"Height (y)",min:4,max:128,value:n.y},{key:"below",type:"slider",label:"Layers under the clicked block",min:0,max:32,value:Z().layersBelowClick}]})
if(!a)return t()
const l=a.x!==n.x||a.y!==n.y||a.z!==n.z
if(l&&o)return r(e,`The plot size cannot change: ${o}. A saved plot only fits a space of the size it was saved at.`),t()
const d=Math.min(a.below,a.y-1),c=d!==Z().layersBelowClick?belowLocked():void 0
return c?(r(e,`The layers under the click cannot change: ${c}. They would be placed higher or lower than before. Nothing was changed.`),t()):(l&&Y("size",{x:a.x,y:a.y,z:a.z}),Y("layersBelowClick",d),s(e,`Plot size: §f${a.x}x${a.y}x${a.z}§a, §f${Z().layersBelowClick}§a layers under the click.`),t())}(t,p)},{text:"Settings",icon:"textures/ui/settings_glyph_color_2x",run:()=>async function(e,t){const o=Z(),n=await i(e,{title:"Plot settings",fields:[{key:"enabled",type:"toggle",label:"Plots enabled",value:o.enabled},{key:"defaultPrice",type:"text",label:"Default price of a new space",value:String(o.defaultPrice)},{key:"autosaveSeconds",type:"slider",label:"Autosave every (seconds)",min:30,max:600,step:30,value:o.autosaveSeconds},{key:"gap",type:"slider",label:"Default road between spaces",min:0,max:10,value:o.gap},{key:"autoLoadOnJoin",type:"toggle",label:"Place a returning player's plot automatically",value:o.autoLoadOnJoin},{key:"saveEntities",type:"toggle",label:"Save entities with the plot\n§7(armour stands, pets, item frames)",value:o.saveEntities},{key:"priority",type:"slider",label:"Region priority of spaces",min:1,max:100,value:o.priority},{key:"cornerBlock",type:"text",label:"Corner marker block (blank = none)",value:o.cornerBlock},{key:"visitsEnabled",type:"toggle",label:"Plot visiting (server-wide)\n§7Off: nobody may visit anybody's plot",value:!1!==o.visitsEnabled}]})
if(!n)return t()
const a=d(n.defaultPrice)
return!Number.isFinite(a)||a<0?(r(e,`"${n.defaultPrice}" is not a valid price.`),t()):(Y("enabled",n.enabled),Y("defaultPrice",a),Y("autosaveSeconds",n.autosaveSeconds),Y("gap",n.gap),Y("autoLoadOnJoin",n.autoLoadOnJoin),Y("saveEntities",n.saveEntities),Y("priority",n.priority),Y("cornerBlock",String(n.cornerBlock??"").trim()),Y("visitsEnabled",!!n.visitsEnabled),s(e,"Plot settings saved. Existing spaces keep the priority they were made with."),t())}(t,p)},{text:"Plot closing prices\n§8what owners pay to close",run:()=>F(t,p)},{text:"Storage",run:()=>function(e,t){const o=b(),r=V(),n=P(r)
return a(e,{title:"Plot storage",body:`§7Players with a plot record: §f${o.players}\n§7Saved builds: §f${o.saved}\n§7Structures on disk: §f${o.structures<0?"?":o.structures}\n§7Starter templates: §f${o.templates}\n§7Gens parked in unloaded plots: §f${o.parked}\n§7Blocks in the newest saves: §f${o.blocks}\n\n§7Saves still in the old box format: §f${o.oldFormat}\n\n§8One save = the plot's build area, 6 under the ground to the build limit (empty 64-high slabs are not stored); the rest of the cell is its preset or unclaimed state.`,buttons:[n&&{text:"§cDelete the template",run:()=>(w(r),s(e,"Starter template deleted. New plots will start from empty space."),t())}],back:t})}(t,p)},{text:"Wipe a player's plot",run:()=>function(t,i){const d=h().filter(e=>e.gen)
return a(t,{title:"Wipe a saved plot",body:d.length?"§cThis erases that player's build for good.":"§7Nobody has a saved plot yet.",buttons:d.slice(0,100).map(a=>({text:`§c${a.name??a.id}\n§8saved ${l((Date.now()-(a.savedAt||Date.now()))/1e3)} ago`,run:async()=>{if(!await o(t,`Wipe ${a.name??a.id}'s plot?`,"§cThe build is erased for ever."))return i()
const l=wipePlayer(a.id)
if(l.ok){s(t,`Wiped ${a.name??a.id}'s saved plot (${l.removed} structure(s)).`)
const o=(d=a.id,e.getAllPlayers().find(e=>e.id===d))
o&&n(o,"An admin deleted your saved plot.")}else r(t,l.error)
var d
return i()}})),back:i})}(t,p)},u.length&&{text:"§cDelete every space",run:()=>async function(e,t){const n=R().length
if(!await o(e,"Delete EVERY space?",`§c${n} spaces and their regions will be removed.\n§7Plots that are placed are saved and handed back first. Saved plots are NOT deleted.\n\n§cThis cannot be undone.`))return t()
const a=deleteAllSpaces((t,o)=>{o.ok||r(e,`${t} was kept: its holder's plot could not be saved first (${o.error}).`)})
return a.kept.length?r(e,`Deleting ${a.started} of ${a.total} space(s). ${a.kept.length} kept:\n${keptText(a.kept)}`):s(e,`Deleting ${a.started} space(s).`),t()}(t,p)}],back:c})}export function doTemplate(e,t,o){const n=setTemplateFrom(e,t)
return n.ok?s(e,`${G(n.slot)} is now the starting state for every ${n.size.x}x${n.size.y}x${n.size.z} space.`):r(e,n.error),o()}export function openList(e,t){const o=()=>openList(e,t),r=R(),n=r.slice(0,100),i=U(e.dimension,e.location)
return a(e,{title:`Spaces (${r.length})`,body:r.length?r.length>100?"§7Showing the first 100.":"§7Tap a space to manage it.":"§7No spaces yet. Admin > Plots & World > Plots > Place a space here, or fill an area you marked with the Zone Wand.",buttons:[i&&{text:`§aSpace I'm standing in\n§8${G(i)}`,run:()=>openSpace(e,i,o)},...n.map(t=>({text:`${G(t)}\n§8${stateOf(t)}`,run:()=>openSpace(e,t,o)}))],back:t})}export function openSpace(e,t,o=()=>{}){return _(e,t,o)}export async function openPriceForm(e,o,n){const a=await i(e,{title:`Price of ${G(o)}`,fields:[{key:"price",type:"text",label:"Price to claim",value:String(Math.max(0,o.price??0))}]})
if(!a)return n()
const l=d(a.price)
return!Number.isFinite(l)||l<0?(r(e,`"${a.price}" is not a valid price.`),n()):(K(o,l),s(e,`${G(o)} now costs ${t(l)}.`),n())}export async function confirmDelete(e,t,a){if(!await o(e,`Delete ${G(t)}?`,(t.ownerId?`§7${t.ownerName}'s plot is saved and handed back to them first.\n`:"")+"§7The region goes with it. Nothing is built back."))return a()
const i=removeSpace(t,o=>{o.ok?s(e,`${G(t)} deleted.`):r(e,`Could not unload it first: ${o.error}. The space was kept.`)})
return i.ok?i.queued&&n(e,"Saving the holder's plot before deleting…"):r(e,i.error),a()}export const plotsAdminMenu={text:"Plots",icon:"textures/items/bed_red",open:openPlotsAdmin}
