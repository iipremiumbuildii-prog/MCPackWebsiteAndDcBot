import{world as e}from"@minecraft/server"
import{requireAdmin as o}from"../core/perm.js"
import{err as a,info as t,modal as r,ok as n}from"../core/ui.js"
import{clamp as d}from"../core/util.js"
import{COLORS as l,colorIndex as i,SEPARATORS as s}from"../hud/presets.js"
import{stripCodes as m}from"../hud/render.js"
import{createDisplay as c,getDisplay as p,saveDisplay as u}from"./holograms.js"
import{spotFor as y}from"./floating_place.js"
import{ANIMATIONS as b,boardTitle as f,defaultBoard as h,FORMATS as k,MAX_ROWS as v,OBJ as w,SOURCES as x,TALL_ROWS as g}from"./floating_render.js"
export const MIN_SLIDER_ROWS=3
const j=[{id:"desc",name:"Highest first (most money, most kills ...)"},{id:"asc",name:"Lowest first (fewest deaths, fastest time ...)"}]
export function statChoices(o){const a=e.scoreboard.getObjectives().filter(e=>e.isValid).map(e=>({id:e.id,name:m(e.displayName||e.id)})).sort((e,o)=>e.id.localeCompare(o.id)),t=[...x.map(e=>e.id),...a.map(e=>w+e.id)],r=[...x.map(e=>e.label),...a.map(e=>`Objective: ${e.id}${e.name&&e.name!==e.id?` §8(${e.name})`:""}`)]
return o&&!t.includes(o)&&(t.push(o),r.push(`Objective: ${String(o).slice(w.length)} §c(missing)`)),{keys:t,labels:r,objectiveCount:a.length}}const C=()=>l.map(e=>`${e.code}${e.name}`)
function $(e,o){const a=e.board,t=o.objectiveCount?"Scoreboard objectives come after the built-in stats; fake players are ranked too.":"No scoreboard objectives exist in this world yet - built-in stats only."
return[{key:"name",type:"text",label:"Name (for the Manage list)",placeholder:"Top Money",value:e.name},{key:"stat",type:"dropdown",label:`Rank players by\n§7${t}`,options:o.labels,value:Math.max(0,o.keys.indexOf(a.key))},{key:"order",type:"dropdown",label:"Order",options:j.map(e=>e.name),value:"asc"===a.order?1:0},{key:"count",type:"slider",label:`Rows\n§7Above ${g} the name tag gets very tall and hard to read up close.`,min:3,max:v,value:d(a.count,3,v)},{key:"title",type:"text",label:"Title line (empty = no title)\n§7{server}, {online} and the other shared placeholders work here.",placeholder:"Top Money",value:e.header.text},{key:"format",type:"dropdown",label:"Numbers",options:k.map(e=>e.name),value:Math.max(0,k.findIndex(e=>e.id===a.format))},{key:"every",type:"slider",label:"Refresh every (seconds)",min:5,max:120,step:5,value:d(a.every,5,120)}]}function S(e,o,a){const t=e.board.key,r=a.keys[o.stat]??t,n=f(t),d=(e,o)=>r!==t&&e===o&&o===n?f(r):e
e.board={...e.board,key:r,order:j[o.order]?.id??"desc",count:o.count,format:k[o.format]?.id??"auto",every:o.every},e.header={...e.header,text:d(o.title,e.header.text)},e.name=d(o.name,e.name)||f(r)}function R(e,o){o>g&&t(e,`${o} rows make a very tall display - fine for a wall, hard to read up close.`)}export async function newBoardFlow(e,t,d){const l=f("money"),i={name:l,header:{text:l,color:"§6",bold:!0,anim:"off"},board:h("money",10)},s=statChoices(),m=await r(e,{title:"New Leaderboard",fields:$(i,s),submit:"Create"})
if(!m)return t()
if(!o(e))return
S(i,m,s)
const p=y(e)
if(p.error)return a(e,p.error),t()
const u=c({kind:"board",name:i.name,dim:p.dim,pos:p.pos,header:i.header,board:i.board})
return u.ok?(n(e,`Leaderboard "${u.def.name}" created. Colours, animation and more: Leaderboard Style.`),R(e,u.def.board.count),d(u.def.id)):(a(e,u.error),t())}function L(e,o){const t=p(o)
return t&&"board"===t.kind||a(e,"That leaderboard no longer exists."),"board"===t?.kind?t:void 0}export async function openBoardOptions(e,a,t){const d=L(e,a)
if(!d)return t()
const l=statChoices(d.board.key),i=await r(e,{title:`Leaderboard: ${d.name}`,fields:$(d,l),submit:"Save"})
if(!i)return t()
if(!o(e))return
const s=L(e,a)
return s?(S(s,i,l),u(s),n(e,"Leaderboard saved."),R(e,s.board.count),t()):t()}const M=[{name:"None",unit:""},...s]
export async function openBoardStyle(e,a,t){const d=L(e,a)
if(!d)return t()
const s=d.board,m=d.header,c=await r(e,{title:`Style: ${d.name}`,fields:[{key:"tc",type:"dropdown",label:"Title colour",options:C(),value:i(m.color)},{key:"bold",type:"toggle",label:"Bold title",value:!!m.bold},{key:"anim",type:"dropdown",label:"Title animation\n§7Changes at most once a second, only while someone is near.",options:b.map(e=>e.name),value:Math.max(0,b.findIndex(e=>e.id===m.anim))},{key:"deco",type:"dropdown",label:"Line under the title",options:M.map(e=>e.name),value:Math.max(0,M.findIndex(e=>e.unit===s.deco))},{key:"dc",type:"dropdown",label:"Colour of that line",options:C(),value:i(s.decoColor)},{key:"showRank",type:"toggle",label:"Show rank numbers (1. 2. 3. ...)",value:!1!==s.showRank},{key:"r1",type:"dropdown",label:"1st place colour (number and name)",options:C(),value:i(s.ranks[0])},{key:"r2",type:"dropdown",label:"2nd place colour",options:C(),value:i(s.ranks[1])},{key:"r3",type:"dropdown",label:"3rd place colour",options:C(),value:i(s.ranks[2])},{key:"num",type:"dropdown",label:"Rank number colour (4th and below)",options:C(),value:i(s.num)},{key:"name",type:"dropdown",label:"Name colour (4th and below)",options:C(),value:i(s.name)},{key:"value",type:"dropdown",label:"Value colour",options:C(),value:i(s.value)}],submit:"Save"})
if(!c)return t()
if(!o(e))return
const p=L(e,a)
if(!p)return t()
const y=e=>l[e]?.code??"§f"
return p.header={...p.header,color:y(c.tc),bold:c.bold,anim:b[c.anim]?.id??"off"},p.board={...p.board,deco:M[c.deco]?.unit??"",decoColor:y(c.dc),showRank:c.showRank,ranks:[y(c.r1),y(c.r2),y(c.r3)],num:y(c.num),name:y(c.name),value:y(c.value)},u(p),n(e,"Style saved."),t()}