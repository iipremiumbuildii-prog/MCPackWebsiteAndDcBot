import{Store as e,getPlayerData as t,setPlayerData as a}from"../core/db.js"
import{addMoney as r,fmtMoney as s}from"../core/money.js"
import{isAdmin as n,requireAdmin as o}from"../core/perm.js"
import{describeRewards as i}from"../core/rewards.js"
import{editRewards as y}from"../core/rewards_ui.js"
import{err as l,info as u,menu as c,modal as d,ok as k}from"../core/ui.js"
import{clamp as f,duration as p,parseAmount as m,roundMoney as b}from"../core/util.js"
import{DAY_MS as D,now as w}from"../quests/clock.js"
import{payRewards as h}from"../quests/pay.js"
export const TRACK_DAYS=7
const g="textures/items/cake",x=e=>({type:"money",amount:e}),$=(e,t)=>({type:"item",item:{typeId:e,amount:t}}),S=e=>JSON.parse(JSON.stringify(e))
export const DEFAULT_TRACK=[[$("minecraft:bread",16)],[x(250)],[$("minecraft:iron_ingot",8)],[x(500)],[$("minecraft:diamond",3)],[x(1e3)],[{type:"egg",gen:"coal",amount:1},x(2500)]]
export const DEFAULT_WEEKLY_BONUS=[x(5e3)]
const z=new e("social_daily_settings",()=>({enabled:!0,base:100,bonus:20,cap:2e3}))
export function dailySettings(){const e=z.data
for(Array.isArray(e.track)||(e.track=S(DEFAULT_TRACK));e.track.length<7;)e.track.push([])
return Array.isArray(e.weekly)||(e.weekly=S(DEFAULT_WEEKLY_BONUS)),Number.isFinite(e.freezeDays)||(e.freezeDays=0),e}export function saveDailySettings(){z.save()}function v(e){return t(e,"daily",{last:0,streak:0})}export function timeUntilReady(e){return Math.max(0,D-(w()-v(e).last))}export function currentStreak(e){return v(e).streak}export function resetDaily(e){a(e,"daily",void 0)}export function trackDay(e){return(Math.max(1,e)-1)%7+1}export function moneyFor(e,t=dailySettings()){return b(Math.min(t.cap,t.base+t.bonus*e))}function _(e,t,a){const r=t-e.last,s=D*(2+Math.max(0,a.freezeDays))
return!e.last||r>s?{streak:1,froze:!1,lost:!!e.last&&e.streak>1}:{streak:e.streak+1,froze:r>2*D,lost:!1}}function A(e,t){const a=[x(moneyFor(e,t)),...t.track[trackDay(e)-1]??[]]
return e%7==0&&a.push(...t.weekly),a}export function claimDaily(e){const t=dailySettings()
if(!t.enabled)return{ok:!1,error:"Daily rewards are disabled."}
const s=v(e),n=w(),o=n-s.last
if(o<D)return{ok:!1,error:"not_ready",wait:D-o}
const{streak:y,froze:l}=_(s,n,t),c=moneyFor(y,t),d=trackDay(y),k=t.track[d-1]??[],f=y%7==0,p=[...k,...f?t.weekly:[]]
return a(e,"daily",{last:n,streak:y}),r(e,c,!1),p.length&&h(e,p),l&&u(e,"§bStreak freeze: you missed a day but kept your streak."),k.length&&u(e,`Day ${d} reward: ${i(k)}`),f&&t.weekly.length&&u(e,`§67 days in a row! Weekly bonus: ${i(t.weekly)}`),{ok:!0,reward:c,streak:y,day:d,froze:l,weekly:f,extras:p}}export function openDaily(e,t){const a=dailySettings(),r=v(e),n=w(),o=Math.max(0,D-(n-r.last)),y=_(r,n+o,a),u=y.streak+1,d=y.streak%7==0?1:8-y.streak%7,f=[]
if(a.enabled||f.push("§cDaily rewards are turned off on this server.\n"),f.push(`§7Streak: §f${r.streak} day${1===r.streak?"":"s"} in a row`),y.lost?f.push("§cYou missed too many days - your streak starts again at Day 1."):y.froze&&f.push("§bYou missed a day, but a streak freeze will keep your streak."),o>0?(f.push(`§7Next reward in §f${p(Math.ceil(o/1e3))}§7.`),f.push(`§6Tomorrow §7(Day ${trackDay(y.streak)}): ${i(A(y.streak,a))}`),f.push(`§6The day after §7(Day ${trackDay(u)}): ${i(A(u,a))}`)):(f.push("§aYour reward is ready!"),f.push(`§6Today §7(Day ${trackDay(y.streak)}): ${i(A(y.streak,a))}`),f.push(`§6Tomorrow §7(Day ${trackDay(u)}): ${i(A(u,a))}`)),a.weekly.length){const e=1===d?"with the next claim":`in ${d} claims`
f.push(`§6Weekly bonus §7(7 days in a row, ${e}): ${i(a.weekly)}`)}return a.freezeDays>0&&f.push(`§bStreak freeze: up to ${a.freezeDays} missed day${1===a.freezeDays?"":"s"} forgiven.`),f.push("","§l7-day track",function(e,t){const a=[]
for(let r=1;r<=7;r++){const s=r<t?"§a[x]":r===t?"§e[>]":"§8[ ]",n=e.track[r-1]??[]
a.push(`${s} §fDay ${r}§7: ${n.length?i(n):"§8streak money only"}`)}return a.join("\n")}(a,trackDay(y.streak))),c(e,{title:"Daily Reward",body:f.join("\n"),buttons:[a.enabled&&o<=0&&{text:"§a§lClaim",icon:g,run:()=>{const a=claimDaily(e)
return a.ok?k(e,`Claimed ${s(a.reward)} (streak ${a.streak}).`):l(e,"not_ready"===a.error?"Not ready yet - look again.":a.error),openDaily(e,t)}}],back:t})}export const dailyPlayerMenu={text:"Daily Reward",icon:g,group:"economy",open:openDaily}
function j(e,t){return()=>o(e)?t():void 0}function M(e,t,a,r,s){return y(e,{title:t,rewards:a,withChance:!1,save:e=>{r(e),saveDailySettings()},back:()=>s()})}export const dailyAdminMenu={text:"Daily Reward",icon:g,open:function e(t,a){if(!n(t))return l(t,"Admins only.")
const r=dailySettings(),i=()=>e(t,a),y=e=>e.length?`${e.length} reward${1===e.length?"":"s"}`:"streak money only"
return c(t,{title:"Daily Reward",body:`§7Every claim pays §f${s(r.base)}§7 + §f${s(r.bonus)}§7 per streak day (at most §f${s(r.cap)}§7), plus that day's track rewards, plus the weekly bonus on every 7th day in a row.\n§7Streak freeze: §f${r.freezeDays?`${r.freezeDays} missed day(s) forgiven`:"off"}§7. Status: ${r.enabled?"§aon":"§coff"}`,buttons:[{text:"Money, streak and freeze",icon:"textures/ui/settings_glyph_color_2x",run:j(t,()=>async function(e,t){const a=dailySettings(),r=await d(e,{title:"Daily Reward Settings",fields:[{key:"enabled",type:"toggle",label:"Daily reward enabled",value:a.enabled},{key:"base",type:"text",label:"Base reward",value:String(a.base)},{key:"bonus",type:"text",label:"Bonus per streak day",value:String(a.bonus)},{key:"cap",type:"text",label:"Max money per claim (cap)",value:String(a.cap)},{key:"freezeDays",type:"slider",label:"Streak freeze: missed days that do not break a streak (0 = off, the classic 48h rule)",min:0,max:7,value:a.freezeDays}]})
if(!r)return t()
if(!o(e))return
const s=m(r.base),n=m(r.bonus),i=m(r.cap)
return[s,n,i].every(e=>Number.isFinite(e)&&e>=0)?(a.enabled=!!r.enabled,a.base=s,a.bonus=n,a.cap=i,a.freezeDays=f(Math.floor(Number(r.freezeDays)||0),0,7),saveDailySettings(),k(e,"Daily reward settings saved."),t()):(l(e,"Base, bonus and cap must all be numbers."),t())}(t,i))},...r.track.slice(0,7).map((e,a)=>({text:`§lDay ${a+1}§r\n§8${y(e)}`,icon:g,run:j(t,()=>M(t,`Daily reward: Day ${a+1}`,()=>dailySettings().track[a]??[],e=>dailySettings().track[a]=e,i))})),{text:`§lWeekly bonus§r §8(7 days)\n§8${y(r.weekly)}`,icon:g,run:j(t,()=>M(t,"Weekly bonus",()=>dailySettings().weekly,e=>dailySettings().weekly=e,i))}],back:a})}}
