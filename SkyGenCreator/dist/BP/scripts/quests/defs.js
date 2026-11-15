import{BlockTypes as e,ItemTypes as t}from"@minecraft/server"
import{Store as n}from"../core/db.js"
import{fmtMoney as r}from"../core/money.js"
import{commas as l,prettyId as i,withNamespace as a}from"../core/util.js"
import{getRank as s}from"../eco/ranks.js"
export const PERIODS=["daily","weekly","once"]
export const PERIOD_LABEL={daily:"Daily",weekly:"Weekly",once:"One-time"}
export const OBJECTIVES={mine:{label:"Mine gen blocks",unit:"gen blocks",stat:!0},sell:{label:"Sell items",unit:"items",stat:!0},earn:{label:"Earn money (any way)",unit:"money",stat:!0},break:{label:"Break blocks",unit:"blocks",event:!0,filter:"block"},place:{label:"Place blocks",unit:"blocks",event:!0,filter:"block"},kill_players:{label:"Kill players",unit:"players",stat:!0},kill_mobs:{label:"Kill mobs",unit:"mobs",event:!0,filter:"mob"},playtime:{label:"Play time (minutes)",unit:"minutes",stat:!0,scale:60},consume:{label:"Eat or drink",unit:"items",event:!0,filter:"item"},gens:{label:"Own gens",unit:"gens",absolute:!0}}
export const QUEST_TYPES=Object.keys(OBJECTIVES).filter(e=>!OBJECTIVES[e].absolute)
export const ACHIEVEMENT_TYPES=Object.keys(OBJECTIVES)
const o={mine:"Mine",sell:"Sell",break:"Break",place:"Place",kill_players:"Kill",kill_mobs:"Kill",consume:"Eat or drink",gens:"Own"}
export const MAX_IDS=24
export const MAX_TARGET=1e12
export function fmtAmount(e,t){return"money"===OBJECTIVES[e]?.unit?r(t):l(t)}export function goalText(e){const t=OBJECTIVES[e?.type]
if(!t)return"§8(unknown objective)"
if("earn"===e.type)return`Earn ${r(e.target)}`
if("playtime"===e.type){const t=e.target/60
return Number.isInteger(t)?`Play for ${l(t)} hour${1===t?"":"s"}`:`Play for ${l(e.target)} minutes`}const n=1===e.target?t.unit.replace(/s$/,""):t.unit,a=t.filter&&e.ids?.length?function(e){const t=e.slice(0,3).map(i).join(", ")
return e.length>3?`${t} +${e.length-3} more`:t}(e.ids):n
return`${o[e.type]} ${l(e.target)} ${a}`}export const QUEST_DEFAULTS={enabled:!0,autoClaim:!0,dailyCount:3,weeklyCount:2,resetHour:0,weeklyDay:1,achievements:!0,announce:!0}
const c=new n("quests_settings",()=>({}))
let p
export function questSettings(){return p||(p={...QUEST_DEFAULTS,...c.data}),p}export function saveQuestSettings(e){Object.assign(c.data,e),c.save(),p=void 0}const u=(e,t,n,r,l,i)=>{return{id:e,name:t,type:n,target:r,period:l,ids:[],ranks:[],rewards:(a=i,[{type:"money",amount:a}]),enabled:!0}
var a}
export const DEFAULT_POOL=[u("d_mine","Gen Grinder","mine",500,"daily",1e3),u("d_sell","Market Day","sell",1e3,"daily",1e3),u("d_earn","Big Seller","earn",1e4,"daily",2e3),u("d_play","Stay Awhile","playtime",30,"daily",750),u("d_place","Builder","place",100,"daily",800),u("d_break","Clear the Way","break",200,"daily",800),u("d_kill","Hunter","kill_players",3,"daily",2500),u("d_mobs","Monster Hunter","kill_mobs",15,"daily",1e3),u("w_mine","Weekly Grind","mine",5e3,"weekly",1e4),u("w_earn","Weekly Profit","earn",1e5,"weekly",15e3),u("w_play","Dedicated","playtime",300,"weekly",7500),u("w_kill","Warlord","kill_players",20,"weekly",15e3),u("w_place","Architect","place",1e3,"weekly",6e3),u("o_mine","First Steps","mine",100,"once",500),u("o_sell","Open for Business","sell",64,"once",500),u("o_place","Home Sweet Home","place",250,"once",1e3),u("o_play","Making Friends","playtime",120,"once",1500)]
const m=new n("quests_pool",()=>({next:1,list:DEFAULT_POOL.map(e=>JSON.parse(JSON.stringify(e)))}))
let d
export function questTemplates(){return m.data.list}export function getTemplate(e){return d||(d=new Map(questTemplates().map(e=>[e.id,e]))),d.get(e)}function y(){d=void 0,m.save()}function f(e,t,n){const r=Math.floor(Number(e))
return Number.isFinite(r)?Math.min(n,Math.max(t,r)):t}export function cleanDef(e,t=QUEST_TYPES){const n=t.includes(e.type)?e.type:t[0]
return{name:String(e.name??"").replace(/\n/g," ").trim().slice(0,40)||"Quest",type:n,target:f(e.target,1,MAX_TARGET),period:PERIODS.includes(e.period)?e.period:"daily",ids:OBJECTIVES[n].filter&&Array.isArray(e.ids)?e.ids.slice(0,24).map(String):[],ranks:Array.isArray(e.ranks)?e.ranks.slice(0,10).map(String):[],rewards:Array.isArray(e.rewards)?e.rewards:[],enabled:!1!==e.enabled}}export function addTemplate(e){const t=m.data,n={id:"q"+t.next++,...cleanDef(e)}
return t.list.push(n),y(),n}export function updateTemplate(e,t){const n=getTemplate(e)
if(n)return Object.assign(n,cleanDef({...n,...t,type:n.type}),{id:e,type:n.type}),m.save(),n}export function setTemplateRewards(e,t){const n=getTemplate(e)
n&&(n.rewards=Array.isArray(t)?t:[],m.save())}export function deleteTemplate(e){const t=m.data,n=t.list.length
return t.list=t.list.filter(t=>t.id!==e),t.list.length!==n&&y(),t.list.length!==n}export function restoreDefaultQuests(){const e=new Set(questTemplates().map(e=>e.id)),t=DEFAULT_POOL.filter(t=>!e.has(t.id))
for(const e of t)m.data.list.push(JSON.parse(JSON.stringify(e)))
return t.length&&y(),t.length}export function matches(e,t){return!e.ids?.length||e.ids.includes(t)}export function allowedFor(e,t){return!t.ranks?.length||t.ranks.includes(s(e).id)}export function splitList(e){return[...new Set(String(e??"").toLowerCase().split(/[\s,;]+/).filter(Boolean))]}export function parseIds(n,r){const l=[],i=[]
for(const s of splitList(n)){const n=a(s)
let o
o="block"===r?!!e.get(n):"item"===r?!!t.get(n):/^[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(n),(o?l:i).push(n)}return{ids:l,bad:i}}export function parseRanks(e){return splitList(e).filter(e=>/^[a-z0-9_-]{1,32}$/.test(e))}