import{world as e}from"@minecraft/server"
import{requireAdmin as t}from"../core/perm.js"
import{confirm as n,menu as o,modal as r,ok as l}from"../core/ui.js"
import{COLORS as i,colorIndex as a}from"../hud/presets.js"
import{COND as s,parseLine as c,setConditional as u,visibleLength as d}from"../hud/render.js"
import{addBlank as p,addSeparator as h,addStat as f,addText as y,colorOptions as m,liveDef as x,openPlaceholderList as v,perPlayerNote as b,shownLine as $,WARN as w}from"./floating_add.js"
import{ANIMATIONS as k,floatingContext as g,MAX_LINE as L,previewBody as _}from"./floating_render.js"
import{MAX_DISPLAY_LINES as A,saveDisplay as E}from"./holograms.js"
const T=`§7Start a line with §f${s}§7 to hide it while it has no value.`,j="§7Shared placeholders like §f{online}§7 work; per-player ones like §f{kills}§7 do not (see Placeholder List)."
function C(t){return _(t,g(e.getAllPlayers()))}export function openTextEditor(e,s,c){const u=x(e,s)
if(!u)return c()
const d=()=>openTextEditor(e,s,c),b=u.lines.length
return o(e,{title:`Edit: ${u.name}`,body:`§7What everyone sees (live):\n\n${C(u)}\n§r`,buttons:[{text:`Edit a Line\n§8${b} line${1===b?"":"s"} to edit`,icon:"textures/ui/editIcon",run:()=>O(e,s,d)},{text:"§2+ Add Text",icon:"textures/ui/color_plus",run:()=>y(e,s,d)},{text:"§2+ Add Stat",icon:"textures/ui/color_plus",run:()=>f(e,s,d)},{text:"§2+ Add Separator",icon:"textures/ui/color_plus",run:()=>h(e,s,d)},{text:"§2+ Add Blank Line",icon:"textures/ui/color_plus",run:()=>p(e,s,d)},{text:"Edit All Lines at Once",icon:"textures/ui/book_edit_default",run:()=>async function(e,n,o){const i=x(e,n)
if(!i)return o()
const a=`§7Every line in one form. An empty box is a blank line; type §f${F}§7 to remove a line.\n${T}\n${j}\n\n`,s=i.lines.map((e,t)=>({key:`l${t}`,type:"text",label:`${0===t?a:""}§fLine ${t+1}${H(e).includes(w)?` ${w}`:""}`,placeholder:"(blank line)",value:e.trim()?e:""}))
for(let e=0;e<B;e++)s.push({key:`n${e}`,type:"text",label:`${0===i.lines.length&&0===e?a:""}§aNew line ${e+1} §7(optional, added at the bottom)`,placeholder:"leave empty to add nothing"})
const c=await r(e,{title:`Edit All: ${i.name}`,fields:s,submit:"Save"})
if(!c)return o()
if(!t(e))return
const u=x(e,n)
if(!u)return o()
const d=[]
i.lines.forEach((e,t)=>{const n=c[`l${t}`]??""
n.toLowerCase()!==F&&d.push(n||" ")})
for(let e=0;e<B;e++){const t=c[`n${e}`]??""
t&&t.toLowerCase()!==F&&d.push(t)}return S(u,d.slice(0,A)),l(e,`Saved ${u.lines.length} line${1===u.lines.length?"":"s"}.`),o()}(e,s,d)},{text:"Header & Colours",icon:"textures/ui/text_color_paintbrush",run:()=>async function(e,n,o){const s=x(e,n)
if(!s)return o()
const c=m(),u=await r(e,{title:"Header & Colours",fields:[{key:"header",type:"text",label:"Header - the first line, e.g. {server} or Welcome!\n§7Leave empty for no header.",placeholder:"{server}",value:s.header?.text??""},{key:"hc",type:"dropdown",label:"Header colour",options:["Its own colours (none added)",...c],value:s.header?.color?a(s.header.color)+1:0},{key:"bold",type:"toggle",label:"Bold header",value:!!s.header?.bold},{key:"anim",type:"dropdown",label:"Header animation\n§7Changes at most once a second, only while someone is near.",options:k.map(e=>e.name),value:Math.max(0,k.findIndex(e=>e.id===s.header?.anim))},{key:"label",type:"dropdown",label:"Label colour (the 'Online:' part of new stat lines)",options:c,value:a(s.lc)},{key:"value",type:"dropdown",label:"Value colour (the number)",options:c,value:a(s.vc)},{key:"recolor",type:"toggle",label:"Recolour the lines already on the display\n§7Lines given their own colours keep them.",value:!0},{key:"every",type:"slider",label:"Refresh every (seconds)\n§7Only matters for placeholders such as {online} or {clock}.",min:1,max:60,value:s.every??5}]})
if(!u)return o()
if(!t(e))return
const d=x(e,n)
if(!d)return o()
const p=i[u.label].code,h=i[u.value].code
return!u.recolor||p===d.lc&&h===d.vc||(d.lines=d.lines.map(e=>e.replaceAll(d.lc,"\x01").replaceAll(d.vc,"\x02").replaceAll("\x01",p).replaceAll("\x02",h))),d.header={text:u.header,color:u.hc>0?i[u.hc-1].code:"",bold:u.bold,anim:k[u.anim]?.id??"off"},d.lc=p,d.vc=h,d.every=u.every,E(d),l(e,"Header & colours saved."),o()}(e,s,d)},{text:"Placeholder List",icon:"textures/ui/icon_book_writable",run:()=>v(e,d)},b>0&&{text:"§cClear All Lines",icon:"textures/ui/trash_default",run:()=>async function(e,o,r){const i=await n(e,"Clear every line?","§7The header stays. The display shows only its header (or '(empty display)') until you add lines.","Clear")&&t(e)?x(e,o):void 0
return i&&(S(i,[]),l(e,"Lines cleared.")),r()}(e,s,d)}],back:c})}function H(e){const t=c(e),n=d($(e))>L
return`${t.cond?"§8[if] ":""}${n||b(e)?`${w} `:""}`}function O(e,t,n){const r=x(e,t)
if(!r)return n()
const l=()=>O(e,t,n)
return o(e,{title:"Lines",body:r.lines.length?`§7Tap a line to edit, move, copy or delete it.\n§8[if]§7 = only shown when it has a value.\n${w}§7 = too long, or holds a per-player value.`:"§7No lines yet. Add some from the editor.",buttons:r.lines.map((n,o)=>{const r=c(n).text
return{text:`${o+1}. ${H(n)}§r${r.trim()?r:"§8(blank)"}§r`,run:()=>M(e,t,o,l)}}),back:n})}function S(e,t){e.lines=t,E(e)}function M(e,n,i,a){const s=x(e,n)
if(!s||i>=s.lines.length)return a()
const p=s.lines[i],h=c(p),f=$(p),y=s.lines.length-1,m=d(f),v=o=>()=>{const r=x(e,n)
if(r&&t(e))return S(r,function(e,t,n){const o=[...e],[r]=o.splice(t,1)
return o.splice(n,0,r),o}(r.lines,i,o)),M(e,n,o,a)},k=b(p),g=[`§7Raw: §r${h.text}§r`,`§7Shows: §r${f}§r`,"§7Only show when it has a value: "+(h.cond?"§aON":"§8OFF"),m>L?`${w} §7${m} characters - hard to read from a distance. Split it.`:`§8${m} characters`,k].filter(Boolean).join("\n")
return o(e,{title:`Line ${i+1} of ${s.lines.length}`,body:g,buttons:[{text:"Edit Text",icon:"textures/ui/editIcon",run:()=>async function(e,n,o,i){const a=x(e,n)
if(!a)return i()
const s=await r(e,{title:`Edit Line ${o+1}`,fields:[{key:"text",type:"text",label:`${j}\n${T}\n\n§fLine text`,value:a.lines[o]??""}]})
if(s){if(!t(e))return
const r=x(e,n)
if(r&&o<r.lines.length){const t=[...r.lines]
t[o]=s.text||" ",S(r,t),l(e,"Line saved.")}}return M(e,n,o,i)}(e,n,i,a)},i>0&&{text:"Move Up",icon:"textures/ui/up_arrow",run:v(i-1)},i<y&&{text:"Move Down",icon:"textures/ui/arrow_down",run:v(i+1)},i>1&&{text:"Move to Top",run:v(0)},i<y-1&&{text:"Move to Bottom",run:v(y)},s.lines.length<A&&{text:"Duplicate",icon:"textures/ui/copy",run:()=>{const o=x(e,n)
if(!o||!t(e))return
const r=[...o.lines]
return r.splice(i+1,0,o.lines[i]),S(o,r),a()}},{text:h.cond?"Hide when empty: §aON\n§8Tap to always show":"Hide when empty: §8OFF\n§8Tap to hide when empty",run:()=>{const o=x(e,n)
if(!o||!t(e))return
const r=[...o.lines]
return r[i]=u(o.lines[i],!h.cond),S(o,r),M(e,n,i,a)}},{text:"§cDelete",icon:"textures/ui/trash_default",run:()=>{const o=x(e,n)
if(o&&t(e))return S(o,o.lines.filter((e,t)=>t!==i)),l(e,"Line removed."),a()}}],back:a})}const B=3,F="del"
