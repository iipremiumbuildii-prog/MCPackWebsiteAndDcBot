import{world as e}from"@minecraft/server"
import{requireAdmin as t}from"../core/perm.js"
import{settings as o}from"../core/settings.js"
import{err as l,info as a,menu as n,modal as r,ok as i}from"../core/ui.js"
import{CATEGORIES as d,categoryName as c,statsIn as s}from"./catalog.js"
import{colorField as p,insertLine as b,pickColor as u,positionField as h}from"./editor.js"
import{BOARD_SEPARATOR as y,boldify as m,COLORS as f,scoreLine as k,separator as v,SEPARATORS as x,statLine as g}from"./presets.js"
import{isLong as w,MAX_VISIBLE as $,renderDetailed as j,stripCodes as L}from"./render.js"
const C="- none -",T=(e=!1)=>({key:"cond",type:"toggle",label:"Only show when it has a value\n§7Hides the line while it is 0, none or no - handy for Combat, Bounty or a booster.",value:e})
function S(e,t,o,l){const n=b(t,o),r=j(e,[t])[0]
i(e,`${l} added as line ${n+1}: §r${r.text}`),w(r.text)&&a(e,`§cThat line is ${L(r.text).length} characters§7 - past ${$} it can run off the edge of phone screens. Split it with Edit Lines.`)}export function addStat(e,l){return n(e,{title:"Add Stat",body:"§7Pick a category, then the stat (up to three on one line).",buttons:d.map(a=>({text:`${a.name}\n§8${s(a.id).length} stats`,icon:a.icon,run:()=>async function(e,l,a){const n=o(),i=s(l),d=i.map(e=>`${e.label} §8- ${e.desc}`),b=await r(e,{title:`Add Stat: ${c(l)}`,fields:[{key:"a",type:"dropdown",label:"Stat",options:d},{key:"b",type:"dropdown",label:"Second stat on the same line (optional)",options:[C,...d]},{key:"c",type:"dropdown",label:"Third stat on the same line (optional)\n§7Two or three stats make a long line - check the preview.",options:[C,...d]},{key:"label",type:"text",label:"Custom label for the first stat (optional)",placeholder:i[0].label},p("lc","Label colour",n.hudLabelColor),p("vc","Value colour",n.hudValueColor),{key:"bold",type:"toggle",label:"Bold",value:!1},T(),h(n.hudLines.length)]})
if(!b)return a()
if(!t(e))return
const y=[i[b.a].key]
b.b>0&&y.push(i[b.b-1].key),b.c>0&&y.push(i[b.c-1].key)
return S(e,g(y,u(b.lc,n.hudLabelColor),u(b.vc,n.hudValueColor),{label:b.label.replace(/:\s*$/,""),bold:b.bold,cond:b.cond}),b.at,"Stat"),a()}(e,a.id,l)})),back:l})}const O=/[{}\n]/
export async function addObjective(n,i){const d=o(),c=e.scoreboard.getObjectives().filter(e=>e.isValid).map(e=>({id:e.id,name:L(e.displayName||e.id)})).sort((e,t)=>e.id.localeCompare(t.id)),s=["Type a name below",...c.map(e=>e.name&&e.name!==e.id?`${e.id} §8(${e.name})`:e.id)],b=await r(n,{title:"Add Scoreboard Objective",fields:[{key:"pick",type:"dropdown",label:"Show this player's score on an objective\n§7For command-block systems or other add-ons. The line shows {score:<objective>}.",options:s,value:c.length?1:0},{key:"typed",type:"text",label:"Objective name (only for 'Type a name below')",placeholder:"coins"},{key:"label",type:"text",label:"Label (optional - the objective's name if empty)",placeholder:"Coins"},p("lc","Label colour",d.hudLabelColor),p("vc","Value colour",d.hudValueColor),{key:"bold",type:"toggle",label:"Bold",value:!1},T(),h(d.hudLines.length)]})
if(!b)return i()
if(!t(n))return
const y=b.pick>0?c[b.pick-1]:void 0,m=y?y.id:b.typed
if(!m)return l(n,"Pick an objective, or type its name."),addObjective(n,i)
if(O.test(m))return l(n,"An objective name cannot contain { } or a line break."),addObjective(n,i)
const f=b.label.replace(/:\s*$/,"")||y?.name||m
return S(n,k(m,f,u(b.lc,d.hudLabelColor),u(b.vc,d.hudValueColor),{bold:b.bold,cond:b.cond}),b.at,"Objective line"),y||e.scoreboard.getObjective(m)||a(n,`There is no objective called "${m}" yet - the line shows no value until it exists.`),i()}export async function addText(e,a){const n=o(),i=await r(e,{title:"Add Text",fields:[{key:"label",type:"text",label:"Label (optional), e.g. Discord",placeholder:"Discord"},{key:"text",type:"text",label:"Text\n§7Placeholders like {player} work here too.",placeholder:"DkwrP4nPJD"},p("lc","Label colour",n.hudLabelColor),p("vc","Text colour",n.hudValueColor),{key:"bold",type:"toggle",label:"Bold",value:!1},h(n.hudLines.length)]})
if(!i)return a()
if(!t(e))return
if(!i.label&&!i.text)return l(e,"Type some text to show."),addText(e,a)
const d=u(i.lc,n.hudLabelColor),c=u(i.vc,n.hudValueColor)
let s=i.label?`${d}${i.label.replace(/:\s*$/,"")}: ${c}${i.text}`:`${c}${i.text}`
return i.bold&&(s=m(s)),S(e,s,i.at,"Text"),a()}export async function addSeparator(e,l){const a=o(),n=await r(e,{title:"Add Separator",fields:[{key:"style",type:"dropdown",label:"Style",options:x.map(e=>e.name)},{key:"length",type:"slider",label:`Length (characters, ${$} max fits phones)`,min:4,max:$,value:y},{key:"color",type:"dropdown",label:"Colour",options:f.map(e=>`${e.code}${e.name}`),value:f.findIndex(e=>"§7"===e.code)},h(a.hudLines.length)]})
if(!n)return l()
if(!t(e))return
const i=x[n.style]??x[0]
return S(e,v(n.length,f[n.color]?.code??"§7",i.unit),n.at,"Separator"),l()}export async function addBlank(e,l){const a=o(),n=await r(e,{title:"Add Blank Line",fields:[h(a.hudLines.length)]})
return n?t(e)?(S(e," ",n.at,"Blank line"),l()):void 0:l()}