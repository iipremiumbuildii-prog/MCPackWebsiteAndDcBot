import{describeRewards as e}from"../core/rewards.js"
import{err as t,menu as n,modal as o,ok as r}from"../core/ui.js"
import{duration as i}from"../core/util.js"
import{achievementValue as s,achievements as a}from"./achievements.js"
import{nextReset as c,now as d}from"./clock.js"
import{OBJECTIVES as m,fmtAmount as l,goalText as f,questSettings as u}from"./defs.js"
import{claimAll as p,claimQuest as h,questList as $,refreshQuests as g}from"./progress.js"
import{lockedFor as y,redeemCode as b}from"./redeem.js"
import{questState as v}from"./state.js"
export const ICONS={quests:"textures/ui/icon_book_writable",achievements:"textures/ui/permissions_op_crown",redeem:"textures/items/name_tag",claim:"textures/ui/confirm"}
export function bar(e,t,n=20){const o=t>0?Math.max(0,Math.min(n,Math.floor(e/t*n))):n
return`§a${"|".repeat(o)}§8${"|".repeat(n-o)}`}function x(e,t,n){return`  ${bar(t,n)} §f${l(e,t)}§7/§f${l(e,n)}`}function k(t){return t.e.c?`§a[Claimed] §7${t.def.name}`:[`${t.done?`§a[Done] §f${t.def.name}`:`§e> §f${t.def.name}`} §8- ${f(t.def)}`,x(t.def.type,t.progress,t.def.target),`  §7Reward: ${e(t.def.rewards)}`].join("\n")}function w(e,t,n){return`${e}\n${t.length?t.map(k).join("\n"):`§8${n}`}`}function j(e,t,n){return i(Math.ceil((c(e,t,n)-t)/1e3))}const C=(n,o,i,s)=>({text:`§a§lClaim§r §f${i.def.name}`,icon:ICONS.claim,run:()=>function(n,o,i,s){const a=h(n,o,i)
return a.ok?r(n,`Claimed §f${a.def.name}§a: ${e(a.def.rewards)}`):t(n,a.error),s()}(n,o,i.def.id,s)})
export function openQuests(e,o){const i=u()
if(!i.enabled)return n(e,{title:"Quests",body:"§7Quests are turned off on this server.",buttons:[{text:"§lAchievements",icon:ICONS.achievements,run:()=>openAchievements(e,o)}],back:o})
const s=d()
g(e,s,i)
const c=()=>openQuests(e,o),m=$(e,"daily"),l=$(e,"weekly"),f=$(e,"once"),h=e=>e.done&&!e.e.c,y=[...m,...l,...f].filter(h).length,b=f.filter(e=>!e.e.c),x=f.filter(h).length,k=v(e),O=a().filter(e=>!1!==e.enabled).length,N=[w(`§6§lDaily§r §8- new quests in ${j("daily",s,i)}`,m,"No daily quests right now."),w(`§6§lWeekly§r §8- new quests in ${j("weekly",s,i)}`,l,"No weekly quests right now.")].join("\n\n")
return n(e,{title:"Quests",body:N,buttons:[y>1&&{text:`§a§lClaim all§r §8(${y})`,icon:ICONS.claim,run:()=>function(e,n){const o=p(e)
return o.length?r(e,`Claimed ${o.length} quest${1===o.length?"":"s"}: ${o.map(e=>e.name).join(", ")}.`):t(e,"There is nothing to claim."),n()}(e,c)},...m.filter(h).map(t=>C(e,"daily",t,c)),...l.filter(h).map(t=>C(e,"weekly",t,c)),{text:`§lOne-time quests§r\n§8${b.length} open${x?`, §a${x} ready`:""}`,icon:ICONS.quests,run:()=>openOnceQuests(e,c)},{text:`§lAchievements§r\n§8${k.a.filter(e=>a().some(t=>t.id===e)).length}/${O} unlocked`,icon:ICONS.achievements,run:()=>openAchievements(e,c)},{text:"Redeem a code",icon:ICONS.redeem,run:()=>openRedeem(e,c)}],back:o})}export function openOnceQuests(e,t){g(e)
const o=()=>openOnceQuests(e,t),r=e=>e.e.c?2:e.done?0:1,i=$(e,"once").sort((e,t)=>r(e)-r(t))
return n(e,{title:"One-time Quests",body:i.length?`§7Each of these can be done once.\n\n${i.map(k).join("\n")}`:"§8There are no one-time quests right now.",buttons:i.filter(e=>e.done&&!e.e.c).map(t=>C(e,"once",t,o)),back:t})}export function openAchievements(t,o){if(!u().achievements)return n(t,{title:"Achievements",body:"§7Achievements are turned off on this server.",buttons:[],back:o})
const r=v(t),i=a().filter(e=>!1!==e.enabled&&m[e.type]),c=i.filter(e=>r.a.includes(e.id)),d=i.filter(e=>!r.a.includes(e.id)).map(e=>({def:e,v:Math.min(e.target,s(t,e,r))})).sort((e,t)=>t.v/t.def.target-e.v/e.def.target).map(({def:t,v:n})=>[`§e> §f${t.name} §8- ${f(t)}`,x(t.type,n,t.target),`  §7Reward: ${e(t.rewards)}`].join("\n")),l=c.map(e=>`§a[x] §f${e.name} §8- ${f(e)}`)
return n(t,{title:"Achievements",body:[`§7Unlocked §f${c.length}§7 of §f${i.length}§7.`,`§6§lNext§r\n${d.length?d.join("\n"):"§8You have unlocked every achievement!"}`,`§6§lUnlocked§r\n${l.length?l.join("\n"):"§8None yet."}`].join("\n\n"),buttons:[],back:o})}export function reportRedeem(n,o){o.ok?r(n,`Code §f${o.code.code.toUpperCase()}§a redeemed: ${e(o.code.rewards)}`):t(n,o.error)}export async function openRedeem(e,n){if(y(e)>0)return reportRedeem(e,b(e,"")),n?.()
const r=await o(e,{title:"Redeem a Code",submit:"Redeem",fields:[{key:"code",type:"text",label:"Type the code (capitals do not matter).",placeholder:"SUMMER"}]})
return r?(r.code?reportRedeem(e,b(e,r.code)):t(e,"Type a code first."),n?.()):n?.()}