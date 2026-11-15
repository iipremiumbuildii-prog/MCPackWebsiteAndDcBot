import{fmtMoney as e}from"../core/money.js"
import{err as o,info as t,menu as r,modal as a,ok as n}from"../core/ui.js"
import{duration as s,vecStr as i}from"../core/util.js"
import{isCellSlot as l}from"./cells.js"
import{KIND_TEXT as m,saveStateOf as c}from"./admin_state.js"
import{confirmDelete as d,doTemplate as f,forceUnload as p,openPriceForm as u,stateOf as $,teleportTo as h}from"./admin.js"
import{queueClear as w}from"./jobs.js"
import{displayName as x}from"./keys.js"
import{closedLeftMs as b,fmtLeft as g}from"./lock.js"
import{manifestOf as y}from"./saves.js"
import{deleteFreeState as v,freeStateOf as j}from"./states.js"
import{presetOf as k}from"./presets.js"
import{baseWidthOf as C,plotName as I,setBaseWidth as B,setClaimable as z,setPlotLabel as A,sizeOfSlot as S}from"./plots.js"
function D(e,o){const t=j(e,o)
return t?`§asaved§7 ${s((Date.now()-t.savedAt)/1e3)} ago`:"§cnone"}export function plotConfigBody(o){const t=S(o),r=o.ownerId?y(o.ownerId):void 0,a=o.ownerId?b(o.ownerId):0,n=[`§7Holder: ${o.ownerId?`§f${x(o.ownerId,o.ownerName)}`:"§anobody (free)"}§7 · ${$(o)}`,l(o)?`§7Build area: §f${t.x}x${t.z}§7 · upgrades: §f${o.level??0}§7 · base width: §f${C(o).x}${o.baseWidth?"":" (global)"}`:`§cLegacy space§7 (closer than 64 to another): fixed ${t.x}x${t.y}x${t.z} box`,"§7Closed to visitors: "+(a>0?`§cfor ${g(a)}`:"§ano"),`§7Claiming: ${o.noClaim?"§coff":"§aon"}§7 · price: §f${e(Math.max(0,o.price??0))}`]
if(l(o)){n.push(`§7Unclaimed cell: ${D(o,"cell")}`),n.push(`§7Unclaimed plot area: ${D(o,"area")}`)
const e=k(o)
n.push("§7Preset: "+(e?`§f${e.name}§7 (used instead of the two above)`:"§8none - its own states")),n.push(`§7Cell: §f${i({x:o.cell.x,y:o.groundY,z:o.cell.z})}§7 (corner, ground y)`)}else n.push(`§7Box: §f${i(o.min)} → ${i(o.max)}`)
return r?.savedAt&&n.push(`§7Holder's last save: §f${s((Date.now()-r.savedAt)/1e3)} ago`),n.join("\n")}export function openPlotConfig(e,s,i=()=>{}){const $=()=>openPlotConfig(e,s,i),x=!s.ownerId&&!s.reserved,b=l(s),g=e=>()=>(e(),$())
return r(e,{title:I(s),body:plotConfigBody(s),buttons:[{text:"Teleport here",run:()=>h(e,s)},{text:"Rename",run:()=>async function(e,o,t){const r=await a(e,{title:`Rename ${I(o)}`,fields:[{key:"name",type:"text",label:"Name (blank = the default name)",value:o.label??""}]})
return r?(A(o,r.name),n(e,`The space is now called §f${I(o)}§a.`),t()):t()}(e,s,$)},{text:s.noClaim?"§aAllow claiming\n§8it is off now":"§eStop claiming\n§8players may claim it now",run:g(()=>{z(s,!!s.noClaim),n(e,`${I(s)}: claiming ${s.noClaim?"off":"on"}.`)})},b&&{text:"Base width\n§8a fresh claim starts at",run:()=>async function(e,o,t){const r=await a(e,{title:`Base width of ${I(o)}`,fields:[{key:"own",type:"toggle",label:"Its own base width (off = the global one)",value:!!o.baseWidth},{key:"width",type:"slider",label:"Base width",min:2,max:64,value:C(o).x}]})
return r?(B(o,r.own?r.width:void 0),n(e,`${I(o)}: a fresh claim starts ${C(o).x}x${C(o).z}${o.ownerId?" (after the current holder releases it)":""}.`),t()):t()}(e,s,$)},{text:"Set price",run:()=>u(e,s,$)},...["cell","area"].map(o=>b&&x&&{text:`Save unclaimed ${o}\n§8from how it looks now`,run:g(()=>c(e,s,o))}),...["cell","area"].map(o=>b&&j(s,o)&&{text:`§cClear unclaimed ${o}`,run:g(()=>{v(s.id,o),n(e,`${I(s)}'s ${m[o]} is cleared.`)})}),x&&{text:"Restore unclaimed now\n§8puts the space back",run:g(()=>{const t=w(s,t=>{t.ok?n(e,`${I(s)} ${t.state?"is back to its unclaimed state":"cleared to the template"}.`):o(e,`Could not restore it: ${t.error??t.reason}.`)})
t.ok||o(e,t.error)})},s.ownerId&&{text:"§eForce release\n§8saves it, then restores",run:g(()=>{const r=p(s,t=>{t.ok?n(e,`${I(s)} is free again; the holder's build is saved.`):o(e,`${I(s)} could not be released: ${t.error??t.reason}.`)})
r.ok?t(e,"Saving their plot…"):o(e,r.error)})},{text:"Template from this space",run:()=>f(e,s,$)},{text:"§cDelete this space",run:()=>d(e,s,i)}],back:i})}