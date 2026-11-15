import{requireAdmin as e}from"../core/perm.js"
import{setSetting as t,settings as n}from"../core/settings.js"
import{clip as o,confirm as i,menu as r,modal as s,ok as a}from"../core/ui.js"
import{refreshHud as l}from"./hud.js"
import{COLORS as u}from"./presets.js"
import{COND as c,isLong as d,MAX_VISIBLE as h,parseLine as p,renderDetailed as f,setConditional as m,stripCodes as x,visibleLength as $}from"./render.js"
export const WARN="§c(!)"
const y=`§7Start a line with §f${c}§7 to hide it while it has no value (0, none, no).`,L="§7Placeholders look like §f{kills}§7 - the full list is under §fPlaceholder List§7."
export function saveLines(e){t("hudLines",e),l()}export function insertLine(e,t){const o=[...n().hudLines]
return o.splice(Math.min(Math.max(t-1,0),o.length),0,e),saveLines(o),Math.min(Math.max(t-1,0),o.length-1)}export function positionField(e){return{key:"at",type:"slider",label:"Insert at position (1 = top)",min:1,max:e+1,value:e+1}}export function colorField(e,t,n){return{key:e,type:"dropdown",label:t,options:[`Board colour (${u.find(e=>e.code===n)?.name??"custom"})`,...u.map(e=>`${e.code}${e.name}`)],value:0}}export function pickColor(e,t){return e>0?u[e-1].code:t}function w(e){const t=d(e.text)?` ${WARN}`:""
return e.hidden?`§8(hidden now) ${x(e.text)}${t}§r`:`${e.text}§r${t}`}export function preview(e,t=n().hudLines){if(!t.length)return"§8(no lines yet)"
const o=f(e,t)
let i=o.map(w).join("\n")
return o.some(e=>d(e.text))&&(i+=`\n\n${WARN}§7 = over ${h} characters: may run off the edge of phone screens. Split it into two lines.`),i}export function openLines(e,t){const i=n().hudLines,s=()=>openLines(e,t),a=i.length?f(e,i):[]
return r(e,{title:"Scoreboard Lines",body:i.length?`§7Tap a line to edit, move, copy or delete it.\n§8[if]§7 = only shown when it has a value.\n${WARN}§7 = too long for phone screens.`:"§7The board is empty. Add lines from the Creator.",buttons:i.map((t,n)=>{const i=p(t),r=`${i.cond?"§8[if] ":""}${d(a[n]?.text??"")?`${WARN} `:""}`
return{text:o(`${n+1}. ${r}§r${i.text.trim()?i.text:"§8(blank)"}§r`),run:()=>openLine(e,n,s)}}),back:t})}export function openLine(t,o,i){const l=n().hudLines
if(o>=l.length)return i()
const u=p(l[o]),c=f(t,[l[o]])[0],d=l.length-1,x=e=>()=>(saveLines(function(e,t,n){const o=[...e],[i]=o.splice(t,1)
return o.splice(n,0,i),o}(l,o,e)),openLine(t,e,i)),w=$(c.text),v=[`§7Raw: §r${u.text}§r`,`§7Shows: §r${c.hidden?"§8(hidden right now - no value)":c.text}§r`,"§7Only show when it has a value: "+(u.cond?"§aON":"§8OFF"),w>h?`${WARN} §7${w} characters - may run off phone screens.`:`§8${w} characters`].join("\n")
return r(t,{title:`Line ${o+1} of ${l.length}`,body:v,buttons:[{text:"Edit Text",icon:"textures/ui/editIcon",run:()=>async function(t,o,i){const r=n().hudLines,l=await s(t,{title:`Edit Line ${o+1}`,fields:[{key:"text",type:"text",label:`${L}\n${y}\n\n§fLine text`,value:r[o]}]})
if(l){if(!e(t))return
const i=[...n().hudLines]
o<i.length&&(i[o]=l.text||" ",saveLines(i),a(t,"Line saved."))}return openLine(t,o,i)}(t,o,i)},o>0&&{text:"Move Up",icon:"textures/ui/up_arrow",run:x(o-1)},o<d&&{text:"Move Down",icon:"textures/ui/arrow_down",run:x(o+1)},o>1&&{text:"Move to Top",run:x(0)},o<d-1&&{text:"Move to Bottom",run:x(d)},{text:"Duplicate",icon:"textures/ui/copy",run:()=>{const e=[...l]
return e.splice(o+1,0,l[o]),saveLines(e),i()}},{text:u.cond?"Hide when empty: §aON\n§8Tap to always show":"Hide when empty: §8OFF\n§8Tap to hide when empty",run:()=>{const e=[...l]
return e[o]=m(l[o],!u.cond),saveLines(e),a(t,u.cond?"The line always shows now.":"The line now hides while it has no value."),openLine(t,o,i)}},{text:"§cDelete",icon:"textures/ui/trash_default",run:()=>(saveLines(l.filter((e,t)=>t!==o)),a(t,"Line removed."),i())}],back:i})}const v="del"
export async function editAll(t,o){const i=n().hudLines,r=i.length?f(t,i):[],l=`§7Every line in one form. An empty box is a blank line; type §f${v}§7 to remove a line.\n${y}\n${L}\n\n`,u=i.map((e,t)=>({key:`l${t}`,type:"text",label:`${0===t?l:""}§fLine ${t+1}${d(r[t]?.text??"")?` ${WARN} §7too long for phones`:""}`,placeholder:"(blank line)",value:e.trim()?e:""}))
for(let e=0;e<3;e++)u.push({key:`n${e}`,type:"text",label:`${0===i.length&&0===e?l:""}§aNew line ${e+1} §7(optional, added at the bottom)`,placeholder:"leave empty to add nothing"})
const c=await s(t,{title:"Edit All Lines",fields:u,submit:"Save"})
if(!c)return o()
if(!e(t))return
const h=[]
i.forEach((e,t)=>{const n=c[`l${t}`]??""
n.toLowerCase()!==v&&h.push(n||" ")})
for(let e=0;e<3;e++){const t=c[`n${e}`]??""
t&&t.toLowerCase()!==v&&h.push(t)}return saveLines(h),a(t,`Saved ${h.length} line${1===h.length?"":"s"}.`),o()}export async function clearBoard(t,n){return await i(t,"Clear the board?","§7Every line is removed. Colours and display settings stay.\nYou can load a preset or reset to the default afterwards.","Clear")&&e(t)&&(saveLines([]),a(t,"The board is empty now.")),n()}