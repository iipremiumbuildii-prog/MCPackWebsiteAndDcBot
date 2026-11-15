import{requireAdmin as e}from"../core/perm.js"
import{editRewards as t}from"../core/rewards_ui.js"
import{confirm as n,err as r,menu as s,modal as a,ok as o}from"../core/ui.js"
import{clamp as l}from"../core/util.js"
import{ADMIN_ICONS as i,adminOnly as u,detailsForm as d,summaryOf as c}from"./admin_form.js"
import{openAchievementAdmin as y,openCodeAdmin as m}from"./admin_more.js"
import{achievements as f}from"./achievements.js"
import{WEEKDAYS as p,clockText as w,now as b}from"./clock.js"
import{OBJECTIVES as h,PERIOD_LABEL as k,QUEST_TYPES as $,addTemplate as v,deleteTemplate as q,getTemplate as g,goalText as C,questSettings as x,questTemplates as D,restoreDefaultQuests as N,saveQuestSettings as j,setTemplateRewards as Q,updateTemplate as R}from"./defs.js"
import{listCodes as E}from"./redeem.js"
export function openQuestAdmin(t,n){if(!e(t))return
const r=x(),d=D(),c=e=>d.filter(t=>t.period===e).length,h=()=>openQuestAdmin(t,n)
return s(t,{title:"Quests & Rewards",body:`§7Quests are ${r.enabled?"§aon":"§coff"}§7: each player gets §f${r.dailyCount}§7 daily and §f${r.weeklyCount}§7 weekly quests, new ones at §f${k=r.resetHour,k<10?`0${k}`:String(k)}:00§7 server time (weekly on §f${p[r.weeklyDay]??"?"}§7).\n§7Server time now: §f${w(b())}`,buttons:[{text:`§lDaily quests§r\n§8${c("daily")} in the pool`,icon:i.quests,run:u(t,()=>A(t,"daily",h))},{text:`§lWeekly quests§r\n§8${c("weekly")} in the pool`,icon:i.quests,run:u(t,()=>A(t,"weekly",h))},{text:`§lOne-time quests§r\n§8${c("once")} quests`,icon:i.quests,run:u(t,()=>A(t,"once",h))},{text:"§2+ New quest",icon:i.add,run:u(t,()=>W(t,h))},{text:"Quest settings",icon:i.settings,run:u(t,()=>async function(t,n){const r=x(),s=await a(t,{title:"Quest Settings",fields:[{key:"enabled",type:"toggle",label:"Quests enabled",value:r.enabled},{key:"autoClaim",type:"toggle",label:"Auto-claim: pay a quest's reward the moment it is finished",value:!1!==r.autoClaim},{key:"dailyCount",type:"slider",label:"Daily quests per player (from the next reset)",min:0,max:10,value:r.dailyCount},{key:"weeklyCount",type:"slider",label:"Weekly quests per player (from the next reset)",min:0,max:10,value:r.weeklyCount},{key:"resetHour",type:"slider",label:`Reset hour, SERVER clock (Realms: UTC; now ${w(b())}). Changing hour or day re-rolls all quests.`,min:0,max:23,value:r.resetHour},{key:"weeklyDay",type:"dropdown",label:"Weekly quests reset on",options:p,value:r.weeklyDay},{key:"achievements",type:"toggle",label:"Achievements enabled",value:r.achievements},{key:"announce",type:"toggle",label:"Announce unlocked achievements in chat",value:r.announce}]})
if(!s)return n()
if(!e(t))return
const i=(e,t,n,r)=>Number.isFinite(Number(e))?l(Math.floor(Number(e)),t,n):r
return j({enabled:!!s.enabled,autoClaim:!!s.autoClaim,dailyCount:i(s.dailyCount,0,10,r.dailyCount),weeklyCount:i(s.weeklyCount,0,10,r.weeklyCount),resetHour:i(s.resetHour,0,23,r.resetHour),weeklyDay:i(s.weeklyDay,0,6,r.weeklyDay),achievements:!!s.achievements,announce:!!s.announce}),o(t,"Quest settings saved."),n()}(t,h))},{text:`§lAchievements§r\n§8${f().length} milestones`,icon:i.achievements,run:u(t,()=>y(t,h))},{text:`§lRedeem codes§r\n§8${E().length} codes`,icon:i.codes,run:u(t,()=>m(t,h))},{text:"Restore default quests",icon:i.restore,run:u(t,()=>function(e,t){const n=N()
return o(e,n?`Put back ${n} default quest${1===n?"":"s"}.`:"Every default quest is already there."),t()}(t,h))}],back:n})
var k}function A(e,t,n){const r=()=>A(e,t,n),a=x(),o=D().filter(e=>e.period===t),l="daily"===t?a.dailyCount:a.weeklyCount,d="once"===t?"Every player gets each of these once.":`Each player is dealt §f${l}§7 of these at random.`
return s(e,{title:`${k[t]} quests`,body:o.length?`§7${o.length} quest${1===o.length?"":"s"}. ${d}`:"§7None yet.",buttons:[...o.map(t=>({text:`${!1===t.enabled?"§8":"§f"}${t.name}${!1===t.enabled?" (off)":""}§r\n§8${C(t)}`,run:u(e,()=>S(e,t.id,r))})),{text:"§2+ New quest",icon:i.add,run:u(e,()=>W(e,r))}],back:n})}function H(e,n,r){const s=g(n)
return s?t(e,{title:`Rewards: ${s.name}`,rewards:()=>g(n)?.rewards??[],withChance:!1,save:e=>Q(n,e),back:()=>r()}):r()}function S(t,a,l){const y=g(a)
if(!y)return r(t,"That quest was deleted."),l()
const m=()=>S(t,a,l)
return s(t,{title:y.name,body:c(y,!0),buttons:[{text:"Edit details",icon:i.edit,run:u(t,()=>async function(e,t,n){const r=g(t)
if(!r)return n()
const s=await d(e,{title:`Edit: ${r.name}`,type:r.type,def:r,quest:!0})
return s&&R(t,s)&&o(e,"Quest saved."),n()}(t,a,m))},{text:`Rewards §8(${y.rewards?.length??0})`,icon:i.rewards,run:u(t,()=>H(t,a,m))},{text:!1===y.enabled?"§aEnable":"Disable",run:u(t,()=>(R(a,{enabled:!1===y.enabled}),m()))},{text:"§cDelete",icon:i.delete,run:u(t,()=>async function(t,r,s,a){const l=g(r)
if(!l)return s()
return await n(t,"Delete quest",`Delete §f${l.name}§r? Players who have it lose it (unfinished progress is dropped).`,"Delete")?e(t)?(q(r),o(t,`Deleted ${l.name}.`),s()):void 0:a()}(t,a,l,m))}],back:l})}function W(e,t){return s(e,{title:"New quest",body:"§7What should players do?",buttons:$.map(n=>({text:h[n].label,run:u(e,()=>async function(e,t,n){const r=await d(e,{title:`New quest: ${h[t].label}`,type:t,def:void 0,quest:!0})
if(!r)return n()
const s=v({...r,type:t,rewards:[]})
return o(e,`Quest §f${s.name}§a made. Now add its rewards.`),H(e,s.id,()=>S(e,s.id,n))}(e,n,t))})),back:t})}