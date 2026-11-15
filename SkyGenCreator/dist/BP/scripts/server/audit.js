import{Store as e}from"../core/db.js"
import{command as t}from"../core/cmd.js"
import{fmtMoney as n,onMoneyChange as r}from"../core/money.js"
import{isAdmin as o,requireAdmin as a}from"../core/perm.js"
import{confirm as i,err as s,flow as c,menu as l,modal as u,ok as d}from"../core/ui.js"
import{clamp as m,duration as f,parseAmount as g,parseCount as p,roundMoney as h}from"../core/util.js"
import{now as b,tellAdmins as y}from"./common.js"
import{onBankChange as x}from"../social/bank.js"
export const AUDIT_DEFAULTS={enabled:!0,max:500,alertAt:1e6}
const $=new e("server_audit",()=>({cfg:{},e:[]}))
export function auditCfg(){return{...AUDIT_DEFAULTS,...$.data.cfg??{}}}export function auditEntries(){return $.data.e}export function recordChange({player:e,before:t,after:r,reason:o}){const a=auditCfg()
if(!a.enabled)return
const i=h(r-t),s=$.data.e
s.push([b(),e.id,e.name,i,r,o?String(o).slice(0,24):""])
const c=m(Math.floor(Number(a.max)||AUDIT_DEFAULTS.max),50,5e3)
s.length>c&&s.splice(0,s.length-c),$.save()
const l=Number(a.alertAt)||0
l>0&&Math.abs(i)>=l&&y(`§8[§cEco Alert§8]§r §f${e.name}§7's balance ${i>0?"§arose":"§cfell"}§7 by §f${n(Math.abs(i))}§7 to §f${n(r)}${o?` §8(${o})`:""}§7. §8/ecolog ${e.name}`)}export function clearAudit(){$.data.e=[],$.save()}export function topEarners(e=b()-864e5,t=10){const n=new Map
for(const[t,r,o,a]of $.data.e){if(t<e||a<=0)continue
const i=n.get(r)??{id:r,name:o,total:0}
i.total+=a,i.name=o,n.set(r,i)}return[...n.values()].sort((e,t)=>t.total-e.total).slice(0,t)}export function entriesFor(e){const t=String(e??"").toLowerCase()
return $.data.e.filter(n=>n[1]===e||String(n[2]).toLowerCase()===t)}function A(e){return f(Math.max(0,(b()-e)/1e3))}export function formatEntry(e){const[t,,r,o,a,i]=e,s=o>=0?"§a+":"§c-"
return`§8${A(t)} ago §f${r} ${s}${n(Math.abs(o))} §8-> §7${n(a)}${i?` §8(${i})`:""}`}export function initAudit(){r(recordChange),x(e=>{"interest"===e.reason&&recordChange({...e,reason:"bank interest"})})}function v(e,t){if(!e.length)return"§7Nothing recorded yet."
const n=[...e].reverse(),r=Math.max(1,Math.ceil(n.length/20)),o=m(t,0,r-1)
return`§7Page ${o+1}/${r} - newest first\n\n${n.slice(20*o,20*(o+1)).map(formatEntry).join("\n")}`}function E(e,t,n,r,o){const a=n(),i=Math.max(1,Math.ceil(a.length/20)),s=r=>()=>E(e,t,n,r,o)
return l(e,{title:t,body:v(a,r),buttons:[r+1<i&&{text:"Older >",run:s(r+1)},r>0&&{text:"< Newer",run:s(r-1)}],back:o})}function k(e,t){const n=new Map
for(let e=$.data.e.length-1;e>=0&&n.size<40;e--){const t=$.data.e[e]
n.has(t[1])||n.set(t[1],t[2])}const r=()=>k(e,t)
return l(e,{title:"Economy Log - Players",body:n.size?"§7Players with recorded changes, most recent first.":"§7Nothing recorded yet.",buttons:[...n.entries()].map(([t,n])=>({text:n,run:()=>E(e,`Log: ${n}`,()=>entriesFor(t),0,r)})),back:t})}export function openAuditAdmin(e,t){if(!o(e))return s(e,"Admins only.")
const r=()=>openAuditAdmin(e,t),c=$.data.e,m=auditCfg(),f=c.length?`§7Oldest entry: §f${A(c[0][0])} ago`:"§7Nothing recorded yet."
return l(e,{title:"Economy Log",body:`§7Recording: ${m.enabled?"§aon":"§coff"}§7 · §f${c.length}§7/${m.max} entries\n${f}\n§7Large-change alert: §f${m.alertAt>0?n(m.alertAt):"off"}\n\n§8Reasons are shown when the paying feature labels them (sales, prestige, events, starting balance).`,buttons:[{text:"Recent changes",icon:"textures/items/paper",run:()=>E(e,"Economy Log",()=>$.data.e,0,r)},{text:"By player",icon:"textures/items/name_tag",run:()=>k(e,r)},{text:"Top earners (24h)",icon:"textures/items/emerald",run:()=>function(e,t){const r=topEarners(),o=r.length?r.map((e,t)=>`§e#${t+1} §f${e.name} §a+${n(e.total)}`).join("\n"):"§7Nobody earned anything in the last 24 hours (or the log does not reach back that far)."
return l(e,{title:"Top Earners - 24h",body:`${o}\n\n§8Sum of every increase, including transfers received.`,buttons:[],back:t})}(e,r)},{text:"Settings",icon:"textures/ui/settings_glyph_color_2x",run:()=>async function(e,t){const n=auditCfg(),r=await u(e,{title:"Economy Log Settings",fields:[{key:"enabled",type:"toggle",label:"Record balance changes",value:n.enabled},{key:"max",type:"text",label:"Entries to keep (50 - 5000; the oldest go first)",value:String(n.max)},{key:"alertAt",type:"text",label:"Alert online admins about one change of at least (0 = never; 1m, 500k...)",value:String(n.alertAt)}]})
if(!r)return t()
if(!a(e))return
const o=p(r.max),i=g(r.alertAt)
return!Number.isFinite(o)||o<50||o>5e3?s(e,"Entries to keep must be between 50 and 5000."):!Number.isFinite(i)||i<0?s(e,"The alert amount must be 0 or more."):(c={enabled:!!r.enabled,max:o,alertAt:i},$.data.cfg={...$.data.cfg??{},...c},$.save(),d(e,"Economy log settings saved."),t())
var c}(e,r)},{text:"§cClear the log",run:async()=>await i(e,"Clear the log","Delete every recorded balance change?","Clear")?a(e)?(clearAudit(),d(e,"Economy log cleared."),r()):void 0:r()}],back:t})}t({name:"ecolog",description:"Economy audit log (optionally for one player)",permission:"admin",params:[{name:"player",type:"string",optional:!0}]},(e,t)=>c(e.player,e=>t?E(e,`Log: ${t}`,()=>entriesFor(t),0,void 0):openAuditAdmin(e,void 0)))
