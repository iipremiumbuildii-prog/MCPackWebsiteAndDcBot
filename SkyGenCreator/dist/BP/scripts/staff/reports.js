import{getPlayerData as e,setPlayerData as t,Store as o}from"../core/db.js"
import{clip as r,confirm as n,err as s,menu as i,modal as a,ok as l}from"../core/ui.js"
import{duration as d}from"../core/util.js"
import{ago as p,fmtDate as c,notifyStaff as u,onlineById as f,opt as m,requireStaff as h,staffAct as $,STAFF_PREFIX as b,visiblePlayers as y}from"./config.js"
import{addLog as R}from"./logs.js"
import{locDimension as x,locOf as v,locText as w}from"./players.js"
import{acExempt as g}from"../anticheat/movement_exempt.js"
const k=new o("staff_reports",()=>({next:1,list:[]}))
export const REPORT_REASONS=["Cheating / hacking","Griefing","Stealing","Harassment or bullying","Spam","Scamming","Bad language","Bug abuse / exploit","Something else"]
const S={open:"§eopen",claimed:"§bclaimed",resolved:"§aresolved"}
export function openReportCount(){return k.data.list.filter(e=>"resolved"!==e.st).length}export function reportsAbout(e){return k.data.list.filter(t=>t.t===e)}function D(e){return k.data.list.find(t=>t.id===e)}function T(t){return Math.max(0,Math.ceil((e(t,"rep_cd",0)-Date.now())/1e3))}export function fileReport(e,o,r,n){const s=T(e)
if(s>0)return{ok:!1,error:`You can send another report in ${d(s)}.`}
if(o.id===e.id)return{ok:!1,error:"You cannot report yourself."}
const i=k.data,a={id:i.next++,by:e.id,bn:e.name,t:o.id,tn:o.name,r,x:String(n??"").slice(0,200),at:Date.now(),loc:o.loc,rloc:v(e),st:"open"}
i.list.push(a),function(e){for(;e.length>200;){const t=e.findIndex(e=>"resolved"===e.st)
e.splice(t<0?0:t,1)}}(i.list),k.save()
const l=Math.max(0,Math.floor(Number(m("staffReportCooldown"))||0))
return l>0&&t(e,"rep_cd",Date.now()+1e3*l),u(`§e${e.name}§7 reported §e${o.name}§7: §f${r}§7 (report #${a.id}, /staff > Reports)`),{ok:!0,rec:a}}export async function openReportForm(e,t){const o=T(e)
if(o>0)return s(e,`You can send another report in ${d(o)}.`)
const r=y().filter(t=>t.id!==e.id)
if(!r.length)return s(e,"Nobody else is online to report.")
const n=Math.max(0,r.findIndex(e=>e.id===t?.id)),i=await a(e,{title:"Report a Player",fields:[{key:"who",type:"dropdown",label:"Who are you reporting?",options:r.map(e=>e.name),value:n},{key:"why",type:"dropdown",label:"What happened?",options:REPORT_REASONS},{key:"details",type:"text",label:"Details (optional)",placeholder:"where, when, what you saw"}]})
if(!i)return
const p=r[i.who]
if(!p)return s(e,"Pick a player to report.")
const c=p.isValid?v(p):void 0,u=fileReport(e,{id:p.id,name:p.name,loc:c},REPORT_REASONS[i.why]??"Something else",i.details)
return u.ok?l(e,`Thanks - your report about ${p.name} was sent to the staff (#${u.rec.id}).`):s(e,u.error)}function j(e){const t="claimed"===e.st?` by ${e.cl}`:"resolved"===e.st?` by ${e.res}`:""
return`${r(`#${e.id} §l${e.tn}§r §8- ${e.r}`)}\n${S[e.st]}${t} §8${p(e.at)}`}export function openReports(e,t,o,r=!1){if(!h(e))return
const n=()=>openReports(e,t,o,r),s=k.data.list.filter(e=>r?"resolved"===e.st:"resolved"!==e.st).sort((e,t)=>t.at-e.at).slice(0,40)
return i(e,{title:r?"Resolved Reports":"Reports",body:s.length?"§7Newest first. Tap one to handle it.":r?"§7No resolved reports.":"§7No open reports - all quiet.",buttons:[{text:r?"Show open reports":"Show resolved reports",run:$(e,()=>openReports(e,t,o,!r))},...s.map(t=>({text:j(t),run:$(e,()=>A(e,t.id,n,o))}))],back:t})}export function openReportsAbout(e,t,o,r){if(!h(e))return
const n=()=>openReportsAbout(e,t,o,r),s=reportsAbout(t).sort((e,t)=>t.at-e.at)
return i(e,{title:"Reports About Them",body:s.length?"":"§7Nobody has reported this player.",buttons:s.map(t=>({text:j(t),run:$(e,()=>A(e,t.id,n,r))})),back:o})}function N(e,t,o,r={}){Object.assign(t,{st:o},r),k.save(),R("mod",e.name,`report #${t.id} (${t.tn}) -> ${o}`)}function A(e,t,o,r){const d=D(t)
if(!d)return s(e,"That report no longer exists."),o()
const u=()=>A(e,t,o,r),m=r=>$(e,()=>D(t)?r():(s(e,"That report no longer exists."),o())),y=[`§7Reported: §f${d.tn}`,`§7By: §f${d.bn}`,`§7When: §f${c(d.at)} §8(${p(d.at)})`,`§7Reason: §f${d.r}`,`§7Details: §f${d.x||"-"}`,`§7${d.tn} was at: §f${w(d.loc)}`,`§7${d.bn} was at: §f${w(d.rloc)}`,`§7Status: ${S[d.st]}${d.cl?` §7(claimed by §f${d.cl}§7)`:""}`,"resolved"===d.st&&`§7Resolved by §f${d.res}§7: §f${d.note||"-"}`].filter(Boolean)
return i(e,{title:`Report #${d.id}`,body:y.join("\n"),buttons:["open"===d.st&&{text:"§aClaim\n§8tell staff you're on it",run:m(()=>(N(e,d,"claimed",{cl:e.name}),l(e,`You claimed report #${d.id}.`),u()))},"resolved"!==d.st&&{text:"§bResolve",run:m(()=>async function(e,t,o){const r=await a(e,{title:`Resolve #${t.id}`,fields:[{key:"note",type:"text",label:"What was done? (kept with the report)",placeholder:"e.g. warned, rolled back, no proof"}]})
return r?h(e)&&D(t.id)?(N(e,t,"resolved",{res:e.name,note:r.note.slice(0,200),rt:Date.now()}),f(t.by)?.sendMessage(`${b}§aYour report about ${t.tn} (#${t.id}) has been handled. Thank you!`),l(e,`Report #${t.id} resolved.`),o()):void 0:o()}(e,d,u))},"resolved"===d.st&&{text:"Reopen",run:m(()=>(N(e,d,"open",{cl:void 0,res:void 0,note:void 0}),u()))},d.loc&&{text:"Teleport to the scene",run:m(()=>{g(e,"move",40),e.teleport({x:d.loc[1]+.5,y:d.loc[2],z:d.loc[3]+.5},{dimension:x(d.loc)}),R("mod",e.name,`teleported to report #${d.id}`)})},d.t&&{text:`Open ${d.tn}'s card`,run:m(()=>r(e,d.t,u))},{text:"§cDelete",run:m(()=>async function(e,t,o){if(!await n(e,`Delete #${t.id}?`,`§7Delete the report about §f${t.tn}§7 for good?`,"Delete"))return o()
if(!h(e))return
const r=k.data.list,s=r.findIndex(e=>e.id===t.id)
return s>=0&&r.splice(s,1),k.save(),R("mod",e.name,`deleted report #${t.id} (${t.tn})`),l(e,`Report #${t.id} deleted.`),o()}(e,d,o))}],back:o})}