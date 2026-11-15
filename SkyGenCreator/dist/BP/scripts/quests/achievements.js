import{world as e}from"@minecraft/server"
import{Store as t}from"../core/db.js"
import{describeRewards as n}from"../core/rewards.js"
import{ok as r}from"../core/ui.js"
import{ACHIEVEMENT_TYPES as i,OBJECTIVES as a,cleanDef as s,matches as o,questSettings as c}from"./defs.js"
import{payRewards as l}from"./pay.js"
import{flushState as m,markDirty as p,questState as d,rawStat as u}from"./state.js"
const f=(e,t,n,r,i)=>({id:e,name:t,type:n,target:r,ids:[],rewards:[{type:"money",amount:i}],enabled:!0})
export const DEFAULT_ACHIEVEMENTS=[f("mined_1k","Rookie Miner","mine",1e3,1e3),f("mined_10k","Gen Grinder","mine",1e4,1e4),f("mined_100k","Gen Legend","mine",1e5,1e5),f("play_1h","Settling In","playtime",60,500),f("play_10h","Regular","playtime",600,5e3),f("play_100h","Veteran","playtime",6e3,5e4),f("earn_10k","Pocket Money","earn",1e4,1e3),f("earn_100k","Entrepreneur","earn",1e5,1e4),f("earn_1m","Millionaire","earn",1e6,5e4),f("earn_10m","Magnate","earn",1e7,25e4),f("kills_1","First Blood","kill_players",1,250),f("kills_25","Hunter","kill_players",25,5e3),f("kills_100","Warlord","kill_players",100,25e3),f("gens_5","Gen Starter","gens",5,1e3),f("gens_25","Gen Collector","gens",25,1e4),f("gens_100","Gen Empire","gens",100,1e5)]
const h=e=>JSON.parse(JSON.stringify(e)),v=new t("quests_achievements",()=>({next:1,list:DEFAULT_ACHIEVEMENTS.map(h)}))
let g
export function achievements(){return v.data.list}export function getAchievement(e){return g||(g=new Map(achievements().map(e=>[e.id,e]))),g.get(e)}function y(){g=void 0,v.save()}function A(e){const t=s({...e,period:"once"},i)
return{name:t.name,type:t.type,target:t.target,ids:t.ids,rewards:t.rewards,enabled:t.enabled}}export function addAchievement(e){const t=v.data,n={id:"a"+t.next++,...A(e)}
return t.list.push(n),y(),n}export function updateAchievement(e,t){const n=getAchievement(e)
if(n)return Object.assign(n,A({...n,...t,type:n.type}),{id:e,type:n.type}),v.save(),n}export function setAchievementRewards(e,t){const n=getAchievement(e)
n&&(n.rewards=Array.isArray(t)?t:[],v.save())}export function deleteAchievement(e){const t=v.data,n=t.list.length
return t.list=t.list.filter(t=>t.id!==e),t.list.length!==n&&y(),t.list.length!==n}export function restoreDefaultAchievements(){const e=new Set(achievements().map(e=>e.id)),t=DEFAULT_ACHIEVEMENTS.filter(t=>!e.has(t.id))
for(const e of t)v.data.list.push(h(e))
return t.length&&y(),t.length}export function achievementValue(e,t,n=d(e)){const r=a[t.type]
return r?r.event?n.ap[t.id]??0:Math.floor(u(e,t.type)/(r.scale??1)):0}export function hasAchievement(e,t){return d(e).a.includes(t)}export function checkAchievements(t,i=c()){if(!i.achievements)return[]
const s=d(t)
for(const e of Object.keys(s.ap))getAchievement(e)||delete s.ap[e]
const o=achievements().filter(e=>!1!==e.enabled&&a[e.type]&&!s.a.includes(e.id)&&achievementValue(t,e,s)>=e.target)
if(!o.length)return o
for(const e of o)s.a.push(e.id),delete s.ap[e.id]
m(t)
for(const e of o){l(t,e.rewards)
const i=e.rewards?.length?` §7Reward: ${n(e.rewards)}`:""
r(t,`Achievement unlocked: §f${e.name}§a!${i}`)}return i.announce&&e.sendMessage(`§6[Achievement] §f${t.name}§7 unlocked §e${o.map(e=>e.name).join("§7, §e")}§7!`),o}export function countAchievementEvent(e,t,n,r=1){const i=c()
if(!i.achievements)return
const a=d(e)
let s=!1,l=!1
for(const e of achievements())e.type===t&&!1!==e.enabled&&o(e,n)&&!a.a.includes(e.id)&&(a.ap[e.id]=(a.ap[e.id]??0)+r,s=!0,a.ap[e.id]>=e.target&&(l=!0))
s&&p(e),l&&checkAchievements(e,i)}