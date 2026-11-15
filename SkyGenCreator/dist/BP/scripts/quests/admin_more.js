import{requireAdmin as e}from"../core/perm.js"
import{describeRewards as t}from"../core/rewards.js"
import{editRewards as n}from"../core/rewards_ui.js"
import{confirm as r,err as o,menu as a,modal as s,ok as i}from"../core/ui.js"
import{commas as c,duration as d,parseCount as u}from"../core/util.js"
import{ADMIN_ICONS as l,adminOnly as m,detailsForm as f,summaryOf as p}from"./admin_form.js"
import{achievements as w,addAchievement as h,deleteAchievement as y,getAchievement as b,restoreDefaultAchievements as $,setAchievementRewards as x,updateAchievement as v}from"./achievements.js"
import{DAY_MS as k,now as C}from"./clock.js"
import{ACHIEVEMENT_TYPES as g,OBJECTIVES as D,goalText as j}from"./defs.js"
import{codeStatus as N,createCode as A,deleteCode as U,getCode as M,listCodes as R,setCodeLimits as E,setCodeRewards as S}from"./redeem.js"
export function openAchievementAdmin(e,t){const n=()=>openAchievementAdmin(e,t),r=w()
return a(e,{title:"Achievements",body:"§7Milestones a player unlocks once, with a reward and a chat announcement. Mined, earned, kills, play time and gens count lifetime totals; block, mob and food ones count from when they were made.",buttons:[{text:"§2+ New achievement",icon:l.add,run:m(e,()=>function(e,t){return a(e,{title:"New achievement",body:"§7What should players reach?",buttons:g.map(n=>({text:D[n].label,run:m(e,()=>async function(e,t,n){const r=await f(e,{title:`New achievement: ${D[t].label}`,type:t,def:void 0,quest:!1})
if(!r)return n()
const o=h({...r,type:t,rewards:[]})
return i(e,`Achievement §f${o.name}§a made. Now add its rewards.`),T(e,o.id,()=>_(e,o.id,n))}(e,n,t))})),back:t})}(e,n))},...r.map(t=>({text:`${!1===t.enabled?"§8":"§f"}${t.name}${!1===t.enabled?" (off)":""}§r\n§8${j(t)}`,run:m(e,()=>_(e,t.id,n))})),{text:"Restore the defaults",icon:l.restore,run:m(e,()=>function(e,t){const n=$()
return i(e,n?`Put back ${n} default achievement${1===n?"":"s"}.`:"Every default achievement is already there."),t()}(e,n))}],back:t})}function T(e,t,r){const o=b(t)
return o?n(e,{title:`Rewards: ${o.name}`,rewards:()=>b(t)?.rewards??[],withChance:!1,save:e=>x(t,e),back:()=>r()}):r()}function _(t,n,s){const c=b(n)
if(!c)return o(t,"That achievement was deleted."),s()
const d=()=>_(t,n,s)
return a(t,{title:c.name,body:p(c,!1),buttons:[{text:"Edit details",icon:l.edit,run:m(t,()=>async function(e,t,n){const r=b(t)
if(!r)return n()
const o=await f(e,{title:`Edit: ${r.name}`,type:r.type,def:r,quest:!1})
return o&&v(t,o)&&i(e,"Achievement saved."),n()}(t,n,d))},{text:`Rewards §8(${c.rewards?.length??0})`,icon:l.rewards,run:m(t,()=>T(t,n,d))},{text:!1===c.enabled?"§aEnable":"Disable",run:m(t,()=>(v(n,{enabled:!1===c.enabled}),d()))},{text:"§cDelete",icon:l.delete,run:m(t,()=>async function(t,n,o,a){const s=b(n)
return s?await r(t,"Delete achievement",`Delete §f${s.name}§r?`,"Delete")?e(t)?(y(n),i(t,`Deleted ${s.name}.`),o()):void 0:a():o()}(t,n,s,d))}],back:s})}function I(e,t){const n=e.max>0?`${c(e.uses)}/${c(e.max)} used`:`${c(e.uses)} used`,r=N(e,t)
return"active"!==r?`${n}, §c${r}`:e.expires?`${n}, ${d(Math.ceil((e.expires-t)/1e3))} left`:`${n}, never ends`}export function openCodeAdmin(t,n){const r=()=>openCodeAdmin(t,n),c=C(),d=R()
return a(t,{title:"Redeem Codes",body:`§7${d.length} code${1===d.length?"":"s"}. Players type §f/redeem <code>§7 or use the menu. Each player can use a code once; 5 wrong guesses lock a player out for 10 minutes.`,buttons:[{text:"§2+ New code",icon:l.add,run:m(t,()=>async function(t,n){const r=await s(t,{title:"New redeem code",fields:[{key:"code",type:"text",label:"The code (3-24 letters, digits, - or _; capitals do not matter)",placeholder:"SUMMER"},...F(void 0)]})
if(!r)return n()
if(!e(t))return
const a=L(t,r)
if(!a)return n()
const c=A(r.code,a)
return c.ok?(i(t,`Code §f${c.code.code.toUpperCase()}§a made. Now add its rewards.`),q(t,c.code.id,()=>P(t,c.code.id,n))):(o(t,c.error),n())}(t,r))},...d.map(e=>({text:`§l${e.code.toUpperCase()}§r\n§8${I(e,c)}`,icon:l.codes,run:m(t,()=>P(t,e.id,r))}))],back:n})}function q(e,t,r){const o=M(t)
return o?n(e,{title:`Rewards: ${o.code.toUpperCase()}`,rewards:()=>M(t)?.rewards??[],withChance:!1,save:e=>S(t,e),back:()=>r()}):r()}function F(e){const t=e?.expires?Math.max(1,Math.ceil((e.expires-C())/k)):0
return[{key:"max",type:"text",label:"Total uses allowed (0 = no limit)",value:String(e?.max??0),placeholder:"100"},{key:"days",type:"text",label:"Ends in how many days (0 = never)",value:String(t),placeholder:"7"}]}function L(e,t){const n=u(t.max||"0"),r=u(t.days||"0")
if(!Number.isFinite(n)||n<0)o(e,"Total uses must be 0 or more.")
else{if(!(!Number.isFinite(r)||r<0||r>3650))return{max:n,days:r}
o(e,"Days must be from 0 to 3650.")}}function P(n,c,d){const u=M(c)
if(!u)return o(n,"That code was deleted."),d()
const f=()=>P(n,c,d)
return a(n,{title:u.code.toUpperCase(),body:[`§7Code: §f${u.code.toUpperCase()}`,`§7Status: §f${N(u,C())}`,`§7Uses: §f${I(u,C())}`,`§7Rewards: ${u.rewards?.length?t(u.rewards):"§cnone yet - players cannot redeem it"}`].join("\n"),buttons:[{text:`Rewards §8(${u.rewards?.length??0})`,icon:l.rewards,run:m(n,()=>q(n,c,f))},{text:"Change limits",icon:l.timer,run:m(n,()=>async function(t,n,r){const o=M(n)
if(!o)return r()
const a=await s(t,{title:`Limits: ${o.code.toUpperCase()}`,fields:F(o)})
if(!a)return r()
if(!e(t))return
const c=L(t,a)
return c&&E(n,c)&&i(t,"Limits saved."),r()}(n,c,f))},{text:"§cDelete",icon:l.delete,run:m(n,()=>async function(t,n,o,a){const s=M(n)
return s?await r(t,"Delete code",`Delete §f${s.code.toUpperCase()}§r? It stops working at once.`,"Delete")?e(t)?(U(n),i(t,`Deleted ${s.code.toUpperCase()}.`),o()):void 0:a():o()}(n,c,d,f))}],back:d})}