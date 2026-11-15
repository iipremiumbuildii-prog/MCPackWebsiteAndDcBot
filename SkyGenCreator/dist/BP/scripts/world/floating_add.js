import{world as e}from"@minecraft/server"
import{requireAdmin as t}from"../core/perm.js"
import{err as o,info as l,menu as n,modal as r,ok as a}from"../core/ui.js"
import{CATEGORIES as i,categoryName as s,ENTRIES as c}from"../hud/catalog.js"
import{boldify as d,COLORS as p,separator as u,SEPARATORS as y,statLine as h}from"../hud/presets.js"
import{stripCodes as f,visibleLength as b}from"../hud/render.js"
import{GLOBAL_KEYS as m}from"../hud/values.js"
import{statChoices as v}from"./floating_board.js"
import{floatingContext as k,MAX_LINE as $,OBJ as g,renderParts as x,SOURCES as w,sourceLabel as L,unavailableTokens as j}from"./floating_render.js"
import{getDisplay as T,MAX_DISPLAY_LINES as S,saveDisplay as P}from"./holograms.js"
export const WARN="§c(!)"
export const PER_PLAYER_WHY='A floating display is one name tag that every player reads at the same time, so there is no "your" kills or money to fill in - only values that are the same for everybody can show.'
export function liveDef(e,t){const l=T(t)
return l||o(e,"That display no longer exists."),l}export const colorOptions=()=>p.map(e=>`${e.code}${e.name}`)
export function colorField(e,t,o){return{key:e,type:"dropdown",label:t,options:[`Display colour (${p.find(e=>e.code===o)?.name??"custom"})`,...colorOptions()],value:0}}export function pickColor(e,t){return e>0?p[e-1].code:t}export function positionField(e){return{key:"at",type:"slider",label:"Insert at position (1 = top)",min:1,max:e+1,value:e+1}}export function shownLine(t){const o=x({kind:"text",lines:[t]},k(e.getAllPlayers()))
return"§8(empty display)"===o[0]?"§8(hidden right now - no value)":o.join(" / ")}export function insertLine(e,t,o){const l=[...e.lines],n=Math.min(Math.max(o-1,0),l.length)
return l.splice(n,0,t),e.lines=l,P(e),n}function F(e,t,n,r,i){const s=liveDef(e,t)
if(!s)return
if(s.lines.length>=S)return void o(e,`A display holds at most ${S} lines - delete one first.`)
const c=insertLine(s,n,r),d=shownLine(n)
a(e,`${i} added as line ${c+1}: §r${d}`),b(d)>$&&l(e,`§cThat line is ${b(d)} characters§7 - past ${$} it is hard to read from a distance. Split it with Edit a Line.`)
const p=j(n)
p.length&&l(e,`§c${p.join(" ")}§7 cannot show here. ${PER_PLAYER_WHY}`)}function R(e,t){return{L:pickColor(e.lc,t.lc),V:pickColor(e.vc,t.vc)}}export async function addText(e,l,n){const a=liveDef(e,l)
if(!a)return n()
const i=await r(e,{title:"Add Text",fields:[{key:"label",type:"text",label:"Label (optional), e.g. Discord",placeholder:"Discord"},{key:"text",type:"text",label:"Text\n§7Shared placeholders like {online} or {clock} work here; per-player ones like {kills} cannot.",placeholder:"discord.gg/yourserver"},colorField("lc","Label colour",a.lc),colorField("vc","Text colour",a.vc),{key:"bold",type:"toggle",label:"Bold",value:!1},positionField(a.lines.length)]})
if(!i)return n()
if(!t(e))return
if(!i.label&&!i.text)return o(e,"Type some text to show."),addText(e,l,n)
const{L:s,V:c}=R(i,a)
let p=i.label?`${s}${i.label.replace(/:\s*$/,"")}: ${c}${i.text}`:`${c}${i.text}`
return i.bold&&(p=d(p)),F(e,l,p,i.at,"Text"),n()}const A=e=>c.filter(t=>t.cat===e&&!1!==t.pick&&m.includes(t.key))
export function addStat(e,o,l){const a=()=>addStat(e,o,l)
return n(e,{title:"Add Stat",body:`§7${PER_PLAYER_WHY}\n§7Grey categories hold per-player stats - tap one to see what to use instead.`,buttons:[...i.map(l=>{const i=A(l.id).length
return i?{text:`${l.name}\n§8${i} shared value${1===i?"":"s"}`,icon:l.icon,run:()=>async function(e,o,l,n){const a=liveDef(e,o)
if(!a)return n()
const i=A(l),c=i.map(e=>`${e.label} §8- ${e.desc}`),d=await r(e,{title:`Add Stat: ${s(l)}`,fields:[{key:"a",type:"dropdown",label:"Value",options:c},{key:"b",type:"dropdown",label:"Second value on the same line (optional)",options:["- none -",...c]},{key:"label",type:"text",label:"Custom label for the first value (optional)",placeholder:i[0].label},colorField("lc","Label colour",a.lc),colorField("vc","Value colour",a.vc),{key:"bold",type:"toggle",label:"Bold",value:!1},{key:"cond",type:"toggle",label:"Only show when it has a value\n§7Hides the line while it is 0, none or empty.",value:!1},positionField(a.lines.length)]})
if(!d)return n()
if(!t(e))return
const p=[i[d.a].key]
d.b>0&&p.push(i[d.b-1].key)
const{L:u,V:y}=R(d,a)
return F(e,o,h(p,u,y,{label:d.label.replace(/:\s*$/,""),bold:d.bold,cond:d.cond}),d.at,"Stat"),n()}(e,o,l.id,a)}:{text:`§8${l.name}\n§8per-player only`,icon:l.icon,run:()=>function(e,t,o){const l=c.filter(e=>e.cat===t&&!1!==e.pick).map(e=>`§f{${e.key}} §8- §7${e.desc}`)
return n(e,{title:`${s(t)}: not available`,body:`§7These values belong to one player each:\n${l.join("\n")}\n\n§7${PER_PLAYER_WHY}\n\n§7Use §fTop Players§7 for the #1 of a stat, or make a §fLeaderboard§7 (top 3 to 25) from the main Floating Text screen.`,buttons:[],back:o})}(e,l.id,a)}}),{text:"Top Players\n§8#1 of a stat or score",icon:"textures/ui/permissions_op_crown",run:()=>async function(e,o,l){const n=liveDef(e,o)
if(!n)return l()
const a=v(),i=await r(e,{title:"Add Top Player",fields:[{key:"stat",type:"dropdown",label:"The #1 player for",options:a.labels},{key:"shows",type:"dropdown",label:"Show",options:_},{key:"label",type:"text",label:'Label (optional - "Top <stat>" if empty)',placeholder:"Top Killer"},colorField("lc","Label colour",n.lc),colorField("vc","Value colour",n.vc),{key:"bold",type:"toggle",label:"Bold",value:!1},positionField(n.lines.length)]})
if(!i)return l()
if(!t(e))return
const s=a.keys[i.stat]??w[0].id,{L:c,V:p}=R(i,n)
let u=`${c}${i.label.replace(/:\s*$/,"")||`Top ${L(s)}`}: ${[`${p}{top:${s}} §8(${p}{topvalue:${s}}§8)`,`${p}{top:${s}}`,`${p}{topvalue:${s}}`][i.shows]??`${p}{top:${s}}`}`
return i.bold&&(u=d(u)),F(e,o,u,i.at,"Top player"),l()}(e,o,a)},{text:"Scoreboard Score\n§8one named score holder",icon:"textures/ui/icon_book_writable",run:()=>E(e,o,a)},{text:"Server Rules\n§8from Messages > Rules",icon:"textures/items/book_writable",run:()=>async function(e,o,l){const n=liveDef(e,o)
if(!n)return l()
const a=await r(e,{title:"Add Server Rules",fields:[{key:"title",type:"toggle",label:"Put the rules' title above them\n§7The rules are read from Messages > Rules every refresh, so edits there show up here.",value:!0},positionField(n.lines.length)]})
return a?t(e)?(a.title&&F(e,o,"§6§l{rulestitle}",a.at,"Rules title"),F(e,o,"{rules}",a.at+(a.title?1:0),"Rules"),l()):void 0:l()}(e,o,a)}],back:l})}const _=["Name and value","Name only","Value only"],D=/[{}\n]/
async function E(n,a,i){const s=liveDef(n,a)
if(!s)return i()
const c=v().keys.filter(e=>e.startsWith(g)).map(e=>e.slice(g.length)),p=await r(n,{title:"Add Scoreboard Score",fields:[{key:"pick",type:"dropdown",label:"Objective\n§7One named holder's score, e.g. a command-block counter on #total. Per-player scores cannot show.",options:["Type a name below",...c],value:c.length?1:0},{key:"typed",type:"text",label:"Objective name (only for 'Type a name below')",placeholder:"coins"},{key:"holder",type:"text",label:"Score holder (fake player or player name)",placeholder:"#total"},{key:"label",type:"text",label:"Label (optional - the holder's name if empty)",placeholder:"Total Coins"},colorField("lc","Label colour",s.lc),colorField("vc","Value colour",s.vc),{key:"bold",type:"toggle",label:"Bold",value:!1},{key:"cond",type:"toggle",label:"Only show when it has a value\n§7Hides the line while it is 0, none or empty.",value:!1},positionField(s.lines.length)]})
if(!p)return i()
if(!t(n))return
const u=p.pick>0?c[p.pick-1]:p.typed
if(!u||!p.holder)return o(n,"Pick an objective and type the score holder's name."),E(n,a,i)
if(D.test(u)||D.test(p.holder)||u.includes(":"))return o(n,"Names cannot contain { } : or a line break."),E(n,a,i)
const{L:y,V:h}=R(p,s)
let f=`${y}${p.label.replace(/:\s*$/,"")||p.holder}: ${h}{score:${u}:${p.holder}}`
return p.bold&&(f=d(f)),F(n,a,(p.cond?"{?}":"")+f,p.at,"Score line"),e.scoreboard.getObjective(u)||l(n,`There is no objective called "${u}" yet - the line stays empty until it exists.`),i()}export async function addSeparator(e,o,l){const n=liveDef(e,o)
if(!n)return l()
const a=await r(e,{title:"Add Separator",fields:[{key:"style",type:"dropdown",label:"Style",options:y.map(e=>e.name)},{key:"length",type:"slider",label:`Length (characters, ${$} max stays readable)`,min:4,max:$,value:20},{key:"color",type:"dropdown",label:"Colour",options:colorOptions(),value:p.findIndex(e=>"§8"===e.code)},positionField(n.lines.length)]})
if(!a)return l()
if(!t(e))return
const i=y[a.style]??y[0]
return F(e,o,u(a.length,p[a.color]?.code??"§8",i.unit),a.at,"Separator"),l()}export async function addBlank(e,o,l){const n=liveDef(e,o)
if(!n)return l()
const a=await r(e,{title:"Add Blank Line",fields:[positionField(n.lines.length)]})
return a?t(e)?(F(e,o," ",a.at,"Blank line"),l()):void 0:l()}export function openPlaceholderList(e,t){const o=c.filter(e=>m.includes(e.key)).map(e=>`§f{${e.key}} §8- §7${e.desc}`),l=[...w.map(e=>e.id),"obj:<objective>"].join(", "),r=i.filter(e=>!A(e.id).length).map(e=>e.name)
return n(e,{title:"Placeholder List",body:["§l§aWorks on floating text§r",...o,`§f{top:<stat>} §8- §7name of the #1 player (stat: ${l})`,"§f{topvalue:<stat>} §8- §7that player's value","§f{score:<objective>:<holder>} §8- §7one named holder's score, e.g. {score:coins:#total}","§f{rulestitle} §8/ §f{rules} §8- §7the server rules (Messages > Rules), one per line","§f{?}§7 at the very start of a line hides it while it has no value.","","§l§cDoes not work here§r",`§7${r.join(", ")}: every value in these belongs to one player (kills, money, rank, health, {score:<objective>} ...).`,`§7${PER_PLAYER_WHY} They stay on the line exactly as typed.`,'§7For "who is best" use {top:<stat>} or a Leaderboard.'].join("\n"),buttons:[],back:t})}export function perPlayerNote(e){const t=j(e)
return t.length?`${WARN} §7${t.map(e=>f(e)).join(" ")}: per-player - shown as typed.`:""}