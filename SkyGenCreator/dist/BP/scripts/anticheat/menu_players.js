import{world as e}from"@minecraft/server"
import{requireAdmin as t}from"../core/perm.js"
import{confirm as n,err as a,menu as o,modal as r,ok as l}from"../core/ui.js"
import{BYPASS_TAG as i,bypassReason as s,getCheck as c,resetAllVl as f,resetVl as u,vlOf as g}from"./core.js"
import{clearFlags as p,flagsOf as m,recentFlags as d}from"./core_log.js"
function y(e,n){return()=>t(e)?n():void 0}export function ago(e){const t=Math.max(0,Math.round((Date.now()-e)/1e3))
return t<60?`${t}s ago`:t<3600?`${Math.floor(t/60)}m ago`:t<86400?`${Math.floor(t/3600)}h ago`:`${Math.floor(t/86400)}d ago`}export function flagLine(e,t=!0){const n=t?`§f${e.n} `:"",a=e.k>1?` §7x${e.k}`:""
return`${n}§e${e.name}§7${e.d?` (${e.d})`:""} VL ${e.v}${a} §7- ${ago(e.t)}`}export function vlLines(e){return Object.entries(g(e)).sort((e,t)=>t[1]-e[1]).map(([e,t])=>`§f${c(e)?.name??e}§7: §c${t}`)}export function totalVl(e){return Object.values(g(e)).reduce((e,t)=>e+t,0)}export function openRecentFlags(e,a){const r=d(25),i=r.length?r.map(e=>flagLine(e)).join("\n"):"§7No flags yet. Flags show up here when a player fails a check."
return o(e,{title:"Recent Flags",body:i,buttons:[r.length&&{text:"§cClear All Flags",run:y(e,async()=>{if(await n(e,"Clear Flags","Remove every flag from the list? Violation levels stay.","Clear")){if(!t(e))return
p(),l(e,"The flag list is empty.")}return openRecentFlags(e,a)})}],back:a})}export function openLookup(i,s){const c=()=>openLookup(i,s),u=e.getAllPlayers().sort((e,t)=>totalVl(t)-totalVl(e)||e.name.localeCompare(t.name))
return o(i,{title:"Player Lookup",body:"§7Pick a player to see their violation level (VL) per check. VL drops a little every 30 seconds.",buttons:[{text:"§lFind by Name§r\n§8also offline players",icon:"textures/ui/magnifyingGlass",run:y(i,()=>async function(e,t){const n=await r(e,{title:"Find a Player",fields:[{key:"name",type:"text",label:"Player name",placeholder:"Steve"}],submit:"Find"})
if(!n||!n.name)return t()
const o=findTarget(n.name)
return o?openPlayer(e,o,t):(a(e,`No online player or flag record named "${n.name}".`),t())}(i,c))},...u.slice(0,40).map(e=>{const t=Math.round(10*totalVl(e))/10,n=Object.keys(g(e)).length
return{text:`${e.name}\n§8${t?`VL ${t}, ${n} check${1===n?"":"s"}`:"clean"}`,run:y(i,()=>openPlayer(i,{id:e.id,name:e.name},c))}}),{text:"§cReset Everyone's VL",run:y(i,async()=>{if(await n(i,"Reset VL","Put every player's violation level back to 0? The flag list stays.","Reset")){if(!t(i))return
f(),l(i,"Every violation level is back to 0.")}return c()})}],back:s})}export function findTarget(t){const n=String(t??"").trim().toLowerCase()
if(!n)return
const a=e.getAllPlayers().find(e=>e.name.toLowerCase()===n)
if(a)return{id:a.id,name:a.name,player:a}
const o=d(1e3).find(e=>String(e.n).toLowerCase()===n)
return o?{id:o.p,name:o.n}:void 0}export function toggleBypass(t){const n=t.player??e.getAllPlayers().find(e=>e.id===t.id)
if(n)return n.hasTag(i)?(n.removeTag(i),!1):(n.addTag(i),!0)}export function openPlayer(t,n,a){const r=()=>openPlayer(t,n,a),c=e.getAllPlayers().find(e=>e.id===n.id),f=vlLines(n.id),g=m(n.id,8),d=c?s(c):"",h=[`§7Player: §f${n.name}${c?"":" §7(offline)"}`,c?"§7Checked: "+(d?`§eno (${d})`:"§ayes"):"","",f.length?`§7Violation levels:\n${f.join("\n")}`:"§7No violation level right now.","",g.length?`§7Their last flags:\n${g.map(e=>flagLine(e,!1)).join("\n")}`:"§7No flags recorded."].filter((e,t,n)=>""!==e||""!==n[t-1]).join("\n")
return o(t,{title:n.name,body:h,buttons:[{text:"§lReset VL§r\n§8every check to 0",run:y(t,()=>(u(n.id),l(t,`${n.name}'s violation levels are reset.`),r()))},c&&{text:`§lBypass: ${c.hasTag(i)?"§aON":"§7off"}§r\n§8never checked when on`,run:y(t,()=>{const e=toggleBypass({...n,player:c})
return l(t,`${n.name} ${e?"is no longer checked (ac:bypass)":"is checked again"}.`),r()})},g.length&&{text:"§cClear Their Flags",run:y(t,()=>(p(n.id),l(t,`${n.name}'s flags are cleared.`),r()))}],back:a})}