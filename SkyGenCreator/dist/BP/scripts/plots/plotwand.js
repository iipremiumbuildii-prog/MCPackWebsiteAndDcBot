import{ItemStack as e,system as t,world as n}from"@minecraft/server"
import{every as o,onBreakBefore as r,onInteractBefore as s,onItemUseBefore as l,PRIORITY as i,warnThrottled as a}from"../core/events.js"
import{isAdmin as c}from"../core/perm.js"
import{clip as p,confirm as d,err as u,flow as f,info as m,menu as h,modal as y,ok as g,sound as k}from"../core/ui.js"
import{floorVec as $}from"../core/util.js"
import{spaceAround as w,stateProblem as x}from"./admin_state.js"
import{CELL as P,isCellSlot as b}from"./cells.js"
import{dimensionOf as v,queueClear as D,queueJob as S,slotLoaded as A}from"./jobs.js"
import{capturePreset as _,cleanName as I,deletePreset as T,getPreset as W,listPresets as j,presetByName as N,presetFits as z,setPresetOf as L,spacesUsing as O}from"./presets.js"
import{getPlot as M,listPlots as V,plotName as C}from"./plots.js"
export const PLOT_WAND_ID="sg:plot_select_wand"
export const PLOT_WAND_HELP="§fTap a block§7 in a plot's cell to select it (tap again to drop it); §fsneak + use in the air§7 for the menu: apply a preset, save one, select all."
const E=new Map,U=new Map
function B(e){let t=E.get(e.id)
return t||(t=new Set,E.set(e.id,t)),t}n.afterEvents.playerLeave.subscribe(e=>{E.delete(e.playerId),U.delete(e.playerId)})
export function selectedSpaces(e){const t=B(e),n=[]
for(const e of[...t]){const o=M(e)
o?n.push(o):t.delete(e)}return n}export function givePlotWand(t){const n=new e(PLOT_WAND_ID,1),o=t.getComponent("minecraft:inventory")?.container,r=o?o.addItem(n):n
r&&t.dimension.spawnItem(r,t.location)}function F(e,t){try{e.onScreenDisplay.setActionBar(t)}catch(e){a("plots.wand.actionbar",e)}}export function toggleAt(e,t,n){if(!e.isValid)return
const o=w(n,t)
if(!o)return F(e,"§eThat block is not in any plot's cell.")
if(!b(o))return u(e,`${C(o)} is closer than 64 blocks to another space: it cannot take a preset.`)
const r=B(e),s=r.has(o.id)
return s?r.delete(o.id):r.add(o.id),k(e,"random.click",s?.8:1.3),m(e,`${C(o)} ${s?"deselected":"selected"} (${r.size} selected)`)}export function openWandMenu(e,t){const n=()=>openWandMenu(e,t),o=selectedSpaces(e),r=j(),s=o.slice(0,6).map(C).join(", ")+(o.length>6?` +${o.length-6} more`:"")
return h(e,{title:"Plot Selection",body:`§7Selected: §f${o.length}${o.length?`§7 (${s})`:""}\n§7Presets: §f${r.length?r.map(e=>e.name).join(", "):"none yet - save one from a free plot"}\n§8Tap a block in a plot's cell with the wand to select it.`,buttons:[...r.map(t=>({text:`${p(`Apply preset ${t.name}`)}\n§8to ${o.length} selected plot(s)`,run:()=>(applyPreset(e,t.id),n())})),{text:"Save new preset\n§8from this plot",run:()=>async function(e,t){const n=w(e.dimension,e.location)
if(!n)return u(e,"Stand inside the free plot (anywhere in its 64x64 cell) whose look you want to save."),t()
const o=x(n)
if(o)return u(e,o),t()
const r=await y(e,{title:"Save new preset",fields:[{key:"name",type:"text",label:`A name for how ${C(n)} looks now (its whole cell)`,value:"Default"}]})
if(!r)return t()
const s=N(r.name)
return s&&!await d(e,`Update ${p(s.name,16)}?`,`§7Preset §f${s.name}§7 is replaced by how ${C(n)} looks now.`,"Update")||savePreset(e,n,r.name),t()}(e,n)},{text:"Clear selection",run:()=>(B(e).clear(),g(e,"Selection cleared (0 selected)."),n())},{text:"Select all",run:()=>{const t=B(e)
for(const e of V())b(e)&&t.add(e.id)
return g(e,`Every plot selected (${t.size} selected).`),n()}},r.length&&{text:"Presets\n§8see or delete",run:()=>openPresets(e,n)}],back:t})}export function applyPreset(e,t){const n=W(t)
if(!n)return q(e,"That preset no longer exists.")
const o=selectedSpaces(e)
if(!o.length)return q(e,"Select some plots first: tap a block in each plot's cell with the wand.")
const r=[],s=[]
for(const e of o)z(e,n)?(L(e,n.id),e.ownerId||e.reserved||e.pending||s.push(e)):r.push(e)
let l=0,i=0,a=0
for(const t of s)D(t,t=>{t.ok?i++:a++,i+a===l&&e.isValid&&g(e,`Preset ${n.name} is restored on ${i} free plot(s).${a?` §c${a} could not be (not loaded).`:""}`)}).ok?l++:a++
const c=o.length-r.length,p=c-s.length
return m(e,`Preset §f${n.name}§7 set on ${c} plot(s); restoring ${l} free one(s) now.`+(p?` ${p} claimed one(s) get it when released.`:"")+(r.length?` §e${r.length} skipped (their cell is too short for it).`:"")),{ok:!0,set:c,queued:l,skipped:r.length}}function q(e,t){return u(e,t),{ok:!1,error:t}}export function savePreset(e,t,n){const o=x(t)
if(o)return q(e,o)
const r=I(n)
if(!r)return q(e,"A preset needs a name.")
const s=S("plots.job.preset",t,void 0,function*(){const e=v(t)
return e?A(t)?yield*_(t,e,r):{ok:!1,reason:"unloaded"}:{ok:!1,reason:"dimension"}}(),n=>{e.isValid&&(n.ok?g(e,`Preset §f${n.name}§a ${n.updated?"updated":"saved"} from ${C(t)} (${n.slabs} slab(s) with blocks).`):u(e,`Could not save the preset: ${n.error??n.reason}.`))})
return s.ok?(m(e,`Saving ${C(t)}'s whole 64x64 cell as preset §f${r}§7…`),s):q(e,s.error)}export function openPresets(e,t){const n=()=>openPresets(e,t),o=j()
return h(e,{title:"Plot presets",body:o.length?"§7A preset is a saved unclaimed look of a whole 64x64 cell. Tap one to delete it.":"§7No presets yet. Stand in a free plot, sneak + use the Plot Selection Wand in the air, and save one.",buttons:o.map(t=>({text:`§c${p(`Delete ${t.name}`)}\n§8used by ${O(t.id).length} plot(s)`,run:async()=>{const o=O(t.id).length
return o&&!await d(e,`Delete ${p(t.name,16)}?`,`§c${o} plot(s) use this preset.§7 They go back to their own saved unclaimed state (or the template).`,"Delete")||(T(t.id),g(e,`Preset ${t.name} deleted.${o?` ${o} plot(s) no longer use it.`:""}`)),n()}})),back:t})}function H(e){try{const t=e.getComponent("minecraft:inventory")?.container
return t?.getItem(e.selectedSlotIndex)?.typeId===PLOT_WAND_ID}catch{return!1}}s(i.WAND,e=>{if(e.itemStack?.typeId!==PLOT_WAND_ID)return!1
const n=e.player
if(!c(n))return!1
if(e.cancel=!0,!e.isFirstEvent)return!0
const o=$(e.block.location),r=e.block.dimension.id
return U.set(n.id,t.currentTick),t.run(()=>toggleAt(n,o,r)),!0},"plots.wand.interact"),l(i.WAND,e=>{if(e.itemStack?.typeId!==PLOT_WAND_ID)return!1
const n=e.source
if(!c(n))return!1
if(e.cancel=!0,t.currentTick-(U.get(n.id)??-100)<4)return!0
if(function(e){try{return!!e.getBlockFromViewDirection({maxDistance:6})?.block}catch{return!1}}(n))return!0
const o=n.isSneaking
return t.run(()=>{n.isValid&&(o?f(n,e=>openWandMenu(e)):F(n,"§7Tap a block to select its plot · §fsneak + use in the air§7 for the menu"))}),!0},"plots.wand.itemUse"),r(i.WAND,e=>!(e.itemStack?.typeId!==PLOT_WAND_ID||!c(e.player)||(e.cancel=!0,0)),"plots.wand.break")
export function outlinePoints(e){const t=e.groundY+1.2,n=e.cell.x,o=e.cell.z,r=[]
for(let e=0;e<P;e+=4)r.push({x:n+e,y:t,z:o},{x:n+P,y:t,z:o+e},{x:n+P-e,y:t,z:o+P},{x:n,y:t,z:o+P-e})
return r}o(10,"plots.wand.draw",()=>{for(const e of n.getAllPlayers()){if(!E.get(e.id)?.size||!c(e)||!H(e))continue
const t=e.location,n=selectedSpaces(e).filter(t=>t.dim===e.dimension.id&&b(t)).map(e=>({s:e,d:Math.hypot(e.cell.x+P/2-t.x,e.cell.z+P/2-t.z)})).filter(e=>e.d<=160).sort((e,t)=>e.d-t.d).slice(0,4)
try{for(const{s:t}of n)for(const n of outlinePoints(t))e.spawnParticle("minecraft:villager_happy",n)}catch(e){a("plots.wand.particles",e)}}})
