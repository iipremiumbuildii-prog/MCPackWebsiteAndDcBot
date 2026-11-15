import{requireAdmin as e}from"../core/perm.js"
import{confirm as t,flow as n,menu as o,modal as a,ok as s}from"../core/ui.js"
import{acCfg as i,alertsOn as l,BASE_LIMITS as r,checkCfg as c,GROUP_NAMES as u,GLOBAL_LIMITS as p,GROUPS as f,listChecks as m,PUNISHES as d,resetCheckCfg as h,setAcCfg as y,setAlertsOn as k,setCheckCfg as b,setTesterMode as g,testerMode as x}from"./core.js"
import{recentFlags as $}from"./core_log.js"
import{openLookup as v,openRecentFlags as A}from"./menu_players.js"
const C={combat:"textures/items/iron_sword",movement:"textures/items/feather",blocks:"textures/items/diamond_pickaxe",items:"textures/blocks/chest_front",chat:"textures/items/book_writable"},w=["Block (cancel / set back)","Alert staff only"],_={none:"None",kick:"Kick",ban:"Temp ban"}
export const BAN_PRESETS=[5,15,30,60,180,720,1440,4320,10080]
function S(t,n){return()=>e(t)?n():void 0}export function fmtMinutes(e){return e%1440==0?e/1440+" d":e%60==0?e/60+" h":`${e} min`}export function openAntiCheat(t,n){if(!e(t))return
const a=()=>openAntiCheat(t,n),s=i(),r=m(),p=r.filter(e=>c(e.id).on).length,d=$(1e3).length,h=[`§7Anti-Cheat: ${s.enabled?"§aON":"§cOFF"}§7   Checks on: §f${p}/${r.length}`,`§7Admins: §f${s.exemptAdmins?"exempt":"checked"}§7   Test me: ${x(t)?"§aON":"§7off"}`,`§7Your alerts: ${l(t)&&s.alerts?"§aON":"§coff"}§7   Flags kept: §f${d}`,"","§7Each check can block, alert staff, and (only if you turn it on) kick or temp-ban. Creative players (except for Creative Lock) and the §fac:bypass§7 tag are never checked."].join("\n"),y=f.filter(e=>m(e).length)
return o(t,{title:"§lAnti-Cheat",body:h,buttons:[{text:`§lSettings§r\n§8${s.enabled?"on":"OFF"}, alerts, Test me`,icon:"textures/ui/settings_glyph_color_2x",run:S(t,()=>openGlobal(t,a))},...y.map(e=>{const n=function(e){const t=m(e)
return{on:t.filter(e=>c(e.id).on).length,all:t.length}}(e)
return{text:`§l${u[e]}§r\n§8${n.on}/${n.all} checks on`,icon:C[e],run:S(t,()=>openGroup(t,e,a))}}),{text:"§lRecent Flags§r\n§8who failed what",icon:"textures/ui/book_edit_default",run:S(t,()=>A(t,a))},{text:"§lPlayer Lookup§r\n§8VL, reset, bypass",icon:"textures/ui/magnifyingGlass",run:S(t,()=>v(t,a))}],back:n})}export async function openGlobal(t,n){const o=i(),r=await a(t,{title:"Anti-Cheat Settings",fields:[{key:"enabled",type:"toggle",label:"§fAnti-Cheat on\n§7Off = no check runs at all.",value:o.enabled},{key:"exemptAdmins",type:"toggle",label:"§fExempt admins\n§7Admins are never checked (unless Test me is on).",value:o.exemptAdmins},{key:"alerts",type:"toggle",label:"§fAlert staff in chat\n§7[AC] lines to admins and moderators.",value:o.alerts},{key:"alertCooldownSec",type:"slider",label:"§fAlert cooldown (seconds)\n§7One alert per player and check in this time.",min:p.alertCooldownSec[0],max:p.alertCooldownSec[1],value:o.alertCooldownSec},{key:"logFlags",type:"toggle",label:"§fKeep a flag log\n§7Recent Flags + the staff log.",value:o.logFlags},{key:"mine",type:"toggle",label:"§fMy alerts\n§7Your own [AC] lines.",value:l(t)},{key:"tester",type:"toggle",label:"§fTest me\n§7Check ME like a normal player, to try the checks (play in survival).",value:x(t)}],submit:"Save"})
if(!r||!e(t))return n?.()
const{mine:c,tester:u,...f}=r
return y(f),k(t,c),g(t,u),s(t,u?"Anti-Cheat settings saved. Test me is ON - the checks now watch you.":"Anti-Cheat settings saved."),n?.()}function O(e){const t=c(e.id)
return`${t.on?`§a${e.name}`:`§c${e.name} §7(off)`}\n§8${"none"===t.punish||e.noVl?t.action:`${t.action}, ${t.punish} at ${t.punishAt}`}`}export function openGroup(e,t,n){const a=()=>openGroup(e,t,n),i=m(t),l=n=>S(e,()=>{for(const e of i)b(e.id,{on:n})
return s(e,`Every ${u[t].toLowerCase()} check is now ${n?"on":"off"}.`),a()})
return o(e,{title:`${u[t]} Checks`,body:i.map(e=>`§f${e.name}§7 - ${e.about}`).join("\n"),buttons:[...i.map(t=>({text:O(t),run:S(e,()=>openCheck(e,t.id,a))})),{text:"§aTurn All On",run:l(!0)},{text:"§cTurn All Off",run:l(!1)}],back:n})}function F(e,t){const n=[`§7${e.about}`,"",`§7Status: ${t.on?"§aON":"§cOFF"}§7   Action: §f${"block"===t.action?"block":"alert only"}`]
e.noVl?n.push("§7Adds no VL: never kicks or bans."):n.push(`§7Punish: §f${_[t.punish]}${"none"===t.punish?"":`§7 at VL §f${t.punishAt}`}${"ban"===t.punish?`§7 for §f${fmtMinutes(t.banMinutes)}`:""}`,`§7VL decay: §f${t.decay}§7 every 30 s`)
for(const o of e.settings){const e=t[o.key],a="toggle"===o.type?e?"on":"off":"dropdown"===o.type?N(o,e):e
n.push(`§7${T(o.label)}: §f${a}`)}return n.join("\n")}const T=e=>String(e??"").split("\n")[0],M=e=>e&&"object"==typeof e?e.value:e,E=e=>e&&"object"==typeof e?e.label??String(e.value):String(e)
function N(e,t){const n=(e.options??[]).find(e=>M(e)===t)
return void 0===n?String(t):E(n)}export function openCheck(n,a,i){const l=m().find(e=>e.id===a)
if(!l)return i?.()
const r=()=>openCheck(n,a,i),u=c(a),p=(Array.isArray(l.screens)?l.screens:[]).filter(e=>e&&"function"==typeof e.open)
return o(n,{title:l.name,body:F(l,u),buttons:[{text:"§lEdit Settings§r\n§8action, punish, limits",icon:"textures/ui/settings_glyph_color_2x",run:S(n,()=>editCheck(n,a,r))},...p.map(e=>({text:e.text,icon:e.icon,run:S(n,()=>e.open(n,r))})),{text:u.on?"§cTurn Off":"§aTurn On",run:S(n,()=>(b(a,{on:!u.on}),s(n,`${l.name} is now ${u.on?"off":"on"}.`),r()))},{text:"Reset to Defaults",run:S(n,async()=>{if(await t(n,l.name,`Put every setting of ${l.name} back to its default?`,"Reset")){if(!e(n))return
h(a),s(n,`${l.name} is back to its defaults.`)}return r()})}],back:i})}export function checkFields(e,t){const n=BAN_PRESETS.includes(t.banMinutes)?BAN_PRESETS:[...BAN_PRESETS,t.banMinutes].sort((e,t)=>e-t),o=[{key:"on",type:"toggle",label:`§7${e.about}\n\n§fCheck on`,value:t.on},{key:"action",type:"dropdown",label:"§fWhen it fails",options:w,value:"block"===t.action?0:1}]
e.noVl||o.push({key:"punish",type:"dropdown",label:"§fPunishment\n§7Only when the VL below is reached.",options:d.map(e=>_[e]),value:d.indexOf(t.punish)},{key:"punishAt",type:"slider",label:"§fPunish at VL",min:r.punishAt[0],max:r.punishAt[1],value:t.punishAt},{key:"banMinutes",type:"dropdown",label:"§fTemp ban length",options:n.map(fmtMinutes),value:n.indexOf(t.banMinutes),__values:n},{key:"decay",type:"slider",label:"§fVL removed every 30 s",min:r.decay[0],max:r.decay[1],step:.5,value:t.decay})
for(const n of e.settings){const e=t[n.key]
if("toggle"===n.type)o.push({key:n.key,type:"toggle",label:`§f${n.label}`,value:!!e})
else if("slider"===n.type){const t=n.min??0,a=n.max??Math.max(t+1,Number(e)||1)
o.push({key:n.key,type:"slider",label:`§f${n.label}`,min:t,max:a,step:n.step??1,value:Math.min(a,Math.max(t,Number(e)||t))})}else if("dropdown"===n.type){const t=n.options??[],a=Math.max(0,t.findIndex(t=>M(t)===e))
o.push({key:n.key,type:"dropdown",label:`§f${n.label}`,options:t.map(E),value:a,__values:t.map(M)})}}return o}export function patchFrom(e,t){const n={}
for(const o of e){const e=t[o.key]
void 0!==e&&("action"===o.key?n.action=0===e?"block":"alert":"punish"===o.key?n.punish=d[e]??"none":o.__values?n[o.key]=o.__values[e]:n[o.key]=e)}return n}export async function editCheck(t,n,o){const i=m().find(e=>e.id===n)
if(!i)return o?.()
const l=checkFields(i,c(n)),r=await a(t,{title:i.name,fields:l,submit:"Save"})
return r&&e(t)?(b(n,patchFrom(l,r)),s(t,`${i.name} saved.`),o?.()):o?.()}export function openFromCommand(e){n(e,()=>openAntiCheat(e))}