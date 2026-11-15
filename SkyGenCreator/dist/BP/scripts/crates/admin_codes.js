import{requireAdmin as e}from"../core/perm.js"
import{confirm as t,err as o,menu as n,modal as r,ok as s}from"../core/ui.js"
import{clamp as a,duration as i,parseCount as c}from"../core/util.js"
import{BATCH_MAX as d,cleanPrefix as l,codeStatus as u,createCode as f,deleteCode as y,deleteDeadCodes as m,generateCodes as p,getCode as h,listCodes as $,MAX_CODES as x,now as g,PREFIX_MAX as b}from"./codes.js"
import{getCrate as v,plainName as k}from"./store.js"
export const CODE_BUTTONS={add:"§aAdd my own code",generate:"§aMake single-use codes",purge:"§cDelete old codes\n§8used up or expired",prev:"« Previous page",next:"Next page »",remove:"§cDelete this code",done:"§aDone"}
const w=CODE_BUTTONS
function D(t,o){return()=>e(t)?o():void 0}export function codeSummary(e){const t=$(e)
if(!t.length)return"none"
const o=g()
return`${t.length} (${t.filter(e=>"active"===u(e,o)).length} usable)`}function T(e){return e.max>0?`${e.uses}/${e.max} used`:`${e.uses} used`}export function openCodesAdmin(j,M,S,N=0){const A=v(M)
if(!A)return o(j,"That crate no longer exists."),S?.()
const O=$(M),B=g(),U=Math.max(1,Math.ceil(O.length/40)),F=a(Math.floor(N),0,U-1),G=(e=F)=>openCodesAdmin(j,M,S,e),P=O.filter(e=>"active"!==u(e,B)).length,_=["key"===A.openWith?'§eThis crate opens with keys only, so its codes do nothing yet. Change that under "Opening & Keys".':`§7Players enter a code by using the crate, or with §f/crate redeem ${A.id}§7.`,`§7Codes: §f${O.length}§7 (at most ${x}), §f${O.length-P}§7 usable.`,"§7Capitals do not matter. A code only ever opens this crate.",U>1?`§7Page ${F+1} of ${U}`:null]
return n(j,{title:`${k(A)} codes`,body:_.filter(Boolean).join("\n"),buttons:[{text:w.add,run:D(j,()=>async function(t,n,a){const d=v(n)
if(!d)return a()
const l=await r(t,{title:`New ${k(d)} code`,fields:[{key:"code",type:"text",label:"The code: 3-24 letters, digits, - or _ (capitals do not matter)",placeholder:"SUMMER2026"},{key:"max",type:"text",label:"Total uses, all players together (0 = no limit)",value:"0"},{key:"once",type:"toggle",label:"Each player can use it only once",value:!0},{key:"days",type:"text",label:"Expires after this many days (0 = never, 0.5 = 12 hours)",value:"0"}]})
if(!l)return a()
if(!e(t))return
const u=c(l.max||"0")
if(!Number.isFinite(u)||u<0||u>1e9)return o(t,"Total uses must be a whole number, 0 for no limit."),a()
const y=C(l.days)
if(void 0===y)return o(t,"The expiry must be a number of days from 0 to 3650."),a()
if(!v(n))return a()
const m=f(n,l.code,{max:u,once:!0===l.once,days:y,by:t.name})
if(!m.ok)return o(t,m.error),a()
const p=m.code,h=[p.max>0?`${p.max} uses in all`:"no use limit",p.once?"once per player":"",p.expires?`expires in ${i((p.expires-g())/1e3)}`:""]
return s(t,`Added the ${k(d)} code §f${p.code}§a (${h.filter(Boolean).join(", ")}).`),a()}(j,M,()=>G()))},{text:w.generate,run:D(j,()=>async function(t,a,u){const f=v(a)
if(!f)return u()
const y=await r(t,{title:`Generate ${k(f)} codes`,fields:[{key:"count",type:"text",label:`How many (1 - ${d}). Each code works once.`,value:"10"},{key:"prefix",type:"text",label:`Start every code with (at most ${b} letters or digits, blank = none)`,value:l(k(f).split(/\s+/)[0])},{key:"days",type:"text",label:"Expire after this many days (0 = never)",value:"0"}]})
if(!y)return u()
if(!e(t))return
const m=c(y.count)
if(!(m>=1&&m<=d))return o(t,`Make 1 to ${d} codes at a time.`),u()
const h=C(y.days)
if(void 0===h)return o(t,"The expiry must be a number of days from 0 to 3650."),u()
if(!v(a))return u()
const $=p(a,m,{prefix:y.prefix,days:h,by:t.name})
if(!$.ok)return o(t,$.error),u()
console.warn(`[SkyGen] ${$.codes.length} new single-use codes for the ${k(f)} crate (id ${a}), made by ${t.name}`+(h>0?`, expiring in ${i(86400*h)}`:"")+":")
for(const e of $.codes)console.warn(e)
return console.warn(`[SkyGen] end of the ${$.codes.length} ${k(f)} crate codes`),s(t,`Made ${$.codes.length} codes. They are also in the content log, one per line.`),n(t,{title:`${$.codes.length} new codes`,body:`§7Each code opens the ${k(f)} crate once.\n§eForms cannot copy text, so these codes were also written to the content log - the server console or its ContentLog file - one per line. Copy them from there.\n\n§f${$.codes.join("\n")}`,buttons:[{text:w.done,run:u}]})}(j,M,()=>G()))},P>0&&{text:w.purge,run:D(j,()=>async function(o,n,r,a){return await t(o,"Delete codes",`Delete the ${r} used-up and expired code${1===r?"":"s"} of this crate?`,"Delete")?e(o)?(s(o,`Deleted ${m(n)} codes.`),a()):void 0:a()}(j,M,P,()=>G()))},...O.slice(40*F,40*(F+1)).map(r=>({text:`§f${r.code}\n§8${u(r,B)} · ${T(r)}`,run:D(j,()=>function(r,a,i,c){const d=h(a,i)
if(!d)return o(r,"That code no longer exists."),c()
const l=g(),f=[`§7Code: §f${d.code}`,`§7Used: §f${d.uses}${d.max>0?` of ${d.max}`:" (no limit)"}`,"§7Each player only once: §f"+(d.once?"yes":"no"),`§7Expires: §f${d.expires?E(d.expires,l):"never"}`,`§7Status: §f${u(d,l)}`,`§7Made by §f${d.by||"?"}§7 ${E(d.created,l)}${d.batch?" (generated)":""}`]
return n(r,{title:d.code,body:f.join("\n"),buttons:[{text:w.remove,run:D(r,()=>async function(o,n,r,a){return await t(o,"Delete code",`Delete the code ${r.code}? Nobody can use it after this.`,"Delete")?e(o)?(y(n,r.u)&&s(o,`Deleted the code ${r.code}.`),a()):void 0:a()}(r,a,d,c))}],back:c})}(j,M,r.u,()=>G()))})),F>0&&{text:w.prev,run:()=>G(F-1)},F<U-1&&{text:w.next,run:()=>G(F+1)}],back:S})}function C(e){const t=Number(String(e||"0").trim())
return Number.isFinite(t)&&t>=0&&t<=3650?t:void 0}function E(e,t){return e>t?`in ${i((e-t)/1e3)}`:`${i((t-e)/1e3)} ago`}