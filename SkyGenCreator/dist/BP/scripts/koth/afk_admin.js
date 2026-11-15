import{requireAdmin as e}from"../core/perm.js"
import{describeRewards as t}from"../core/rewards.js"
import{editRewards as r}from"../core/rewards_ui.js"
import{confirm as n,err as i,menu as o,modal as a,ok as s}from"../core/ui.js"
import{requestTeleport as l}from"../world/warps.js"
import{AFK_INTERVAL_LIMITS as u,afkIntervalSeconds as d,afkMultiplier as m,multText as c}from"./afk.js"
import{afkDestination as f}from"./afk_cmd.js"
import{powerCfg as h}from"./afk_power.js"
import{openAfkDestination as p,openPowerAdmin as b}from"./afk_power_admin.js"
import{cleanName as y,destOf as x,pickArea as v,protectArea as w,SAFE_RULES as g,sizeText as k,unprotect as A,useUpWand as $,whereText as z}from"./area.js"
import{addAfkZone as F,AFK_DEFAULTS as K,afkCfg as R,clock as M,findAfkZoneByName as j,getAfkZone as D,listAfkZones as _,overlapName as T,removeAfkZone as N,secs as P,setAfkCfg as L}from"./store.js"
function S(e){return`Rebirth ${e.level}+: ${e.rewards.length?t(e.rewards):"§8nothing yet"}`}function C(e){const t=Math.max(0,Math.floor(Number(e.dailyCap)||0))
return t>0?`§f${t}§7 AFK rewards per player per day`:"§fno daily limit"}export function openAfkAdmin(n,l){const y=()=>openAfkAdmin(n,l),x=R(),w=_(),g=Math.round(100*(Number(x.perLevel)||0)),A=[`§7Stand in an AFK zone for §f${M(d(x))}§7 to get: ${t(x.rewards)}`,`§7Money is multiplied by rebirth: §f+${g}%§7 per level, at most §f${c(Math.max(1,Number(x.maxMult)||1))}§7 (Rebirth 3 = §f${c(m(3,x))}§7).`,`§7Bonus tiers: ${x.tiers.map(S).join("§7; ")}`,`§7Daily limit: ${C(x)}§7.`,`§7Lucky roll: ${h(x).enabled?"§aon§7 - one extra prize a payout, better odds with a higher power score":"§coff"}§7.`,`§7/afk goes to: ${f()?`§f${f().name}`:"§cno AFK zone yet - /afk is refused"}§7.`,"§8AFK zones are safe zones: no PvP, no damage, no building."].join("\n")
return o(n,{title:"AFK Zones & Rewards",body:A,buttons:[{text:"§aNew AFK zone",icon:"textures/ui/color_plus",run:()=>function(t,r){return v(t,{what:"AFK zone",radius:[2,30,5],back:r,done:n=>async function(t,r,n){const o=await a(t,{title:"New AFK Zone",fields:[{key:"name",type:"text",label:`AFK zone name §7(${k(r)} blocks)`,placeholder:"AFK Room"}]})
if(!o)return n()
if(!e(t))return
const l=createAfkZone(t,r,o.name)
return l.ok?(s(t,`AFK zone "${l.zone.name}" is live. It is also a safe protected zone "${l.zone.zone}" (no PvP, no damage, no building).`),Z(t,l.zone.id,n)):(i(t,l.error),n())}(t,n,r)})}(n,y)},{text:"Settings\n§8time, bonus and limits",icon:"textures/ui/gear",run:()=>async function(t,r){const n=R(),o=await a(t,{title:"AFK Settings",fields:[{key:"minutes",type:"slider",label:"Minutes a player must stand in an AFK zone for one reward (leaving resets it)",min:1,max:60,value:Math.max(1,Math.round(d(n)/60))},{key:"perLevel",type:"slider",label:"Extra money per rebirth level, in % (50 = Rebirth 3 gets x2.5)",min:0,max:200,step:5,value:P(Math.round(100*(Number(n.perLevel)||0)),50,0,200)},{key:"maxMult",type:"text",label:"Highest multiplier anyone can reach (e.g. 5)",value:String(n.maxMult)},{key:"dailyCap",type:"slider",label:"AFK rewards per player per day (0 = no limit)",min:0,max:288,value:P(n.dailyCap,0,0,288)}]})
if(!o)return r()
if(!e(t))return
const l=parseFloat(String(o.maxMult).replace(",",".").replace(/^x/i,""))
return!Number.isFinite(l)||l<1||l>100?(i(t,"The highest multiplier must be a number from 1 to 100."),r()):(L({intervalSeconds:P(60*o.minutes,K.intervalSeconds,u[0],u[1]),perLevel:P(o.perLevel,50,0,200)/100,maxMult:Math.round(100*l)/100,dailyCap:P(o.dailyCap,0,0,288)}),s(t,"AFK settings saved."),r())}(n,y)},{text:"Rewards (everyone)\n§8money grows with rebirth",icon:"textures/items/gold_ingot",run:()=>r(n,{title:"AFK Rewards",rewards:()=>R().rewards,save:e=>L({rewards:e}),back:y})},{text:"Rebirth bonus tiers\n§8extra rewards by rebirth",icon:"textures/items/nether_star",run:()=>B(n,y)},{text:"Lucky roll\n§7power odds, money, keys",icon:"textures/items/emerald",run:()=>b(n,y)},w.length>1&&{text:"/afk goes to\n§7pick the AFK zone",icon:"textures/ui/flyingascend",run:()=>p(n,y)},...w.map(e=>({text:`${e.name}\n§r§8${z(e).replace(" in the ",", ")}`,icon:"textures/ui/timer",run:()=>Z(n,e.id,y)}))],back:l})}export function createAfkZone(e,t,r){const n=y(r)
if(!n)return{ok:!1,error:"Give the AFK zone a name."}
if(j(n))return{ok:!1,error:`There is already an AFK zone called "${n}".`}
const i={dim:t.dimension.id,min:{...t.min},max:{...t.max}},o=T(i)
if(o)return{ok:!1,error:`That area overlaps ${o}. Pick another spot.`}
const a=w("afk",n,t,g)
return a.ok?($(e,t),{ok:!0,zone:F({name:n,...i,zone:a.name})}):{ok:!1,error:a.error}}function Z(t,r,a){const u=D(r)
return u?o(t,{title:u.name,body:`§7Where: §f${z(u)}§7 (${k(u)} blocks)\n§7Protected zone: §f${u.zone??"none"}§7 (no PvP, no damage)`,buttons:[{text:"Teleport there",icon:"textures/ui/worldsIcon",run:()=>l(t,x(u),u.name)},{text:"§cDelete this AFK zone",run:()=>async function(t,r,i){const o=D(r)
if(!o)return i()
if(!await n(t,"Delete AFK Zone",`§7Delete the AFK zone "${o.name}" and its protected zone "${o.zone??"-"}"?`,"Delete"))return Z(t,r,i)
if(!e(t))return
const a=N(r)
return a&&(A(a.zone),s(t,`AFK zone "${a.name}" deleted.`)),i()}(t,r,a)}],back:a}):(i(t,"That AFK zone no longer exists."),a())}function E(e){L({tiers:[...e].sort((e,t)=>e.level-t.level)})}function B(t,r){const n=()=>B(t,r),i=R().tiers
return o(t,{title:"Rebirth Bonus Tiers",body:"§7A tier's rewards are ADDED to the normal AFK reward for every player at that rebirth level or higher (a Rebirth 5 player gets the R1+, R3+ and R5+ extras). Tap a tier to fill it.",buttons:[...i.map((e,r)=>({text:`Rebirth ${e.level}+\n§r§8${e.rewards.length?`${e.rewards.length} reward(s)`:"nothing yet"}`,run:()=>I(t,r,n)})),i.length<10&&{text:"§aAdd a tier",icon:"textures/ui/color_plus",run:()=>async function(t,r){const n=await a(t,{title:"New bonus tier",fields:[{key:"level",type:"slider",label:"Unlocked from this rebirth (prestige) level",min:1,max:100,value:10}]})
if(!n)return r()
if(!e(t))return
const i=R().tiers
return i.length>=10||(i.push({level:P(n.level,10,1,100),rewards:[]}),E(i),s(t,"Tier added - tap it to give it rewards.")),r()}(t,n)}],back:r})}function I(i,l,u){const d=R().tiers[l]
if(!d)return u()
const m=()=>I(i,l,u)
return o(i,{title:`Rebirth ${d.level}+`,body:`§7Extra AFK rewards for Rebirth ${d.level} and up: ${d.rewards.length?t(d.rewards):"§8nothing yet"}`,buttons:[{text:"Rewards",icon:"textures/items/gold_ingot",run:()=>r(i,{title:`Rebirth ${d.level}+ bonus`,rewards:()=>R().tiers[l]?.rewards??[],save(e){const t=R().tiers
t[l]&&(t[l].rewards=e,L({tiers:t}))},back:m})},{text:"Change the rebirth level",icon:"textures/items/nether_star",run:()=>async function(t,r,n){const i=R().tiers[r]
if(!i)return n()
const o=await a(t,{title:"Rebirth level",fields:[{key:"level",type:"slider",label:"Unlocked from this rebirth (prestige) level",min:1,max:100,value:Math.min(100,i.level)}]})
if(!o)return n()
if(!e(t))return
const l=R().tiers
return l[r]?(l[r].level=P(o.level,i.level,1,100),E(l),s(t,`That tier now starts at Rebirth ${l[r].level}.`),n()):n()}(i,l,u)},{text:"§cDelete this tier",run:()=>async function(t,r,i){const o=R().tiers[r]
if(!o)return i()
if(!await n(t,"Delete tier",`§7Delete the Rebirth ${o.level}+ bonus tier?`,"Delete"))return i()
if(!e(t))return
const a=R().tiers
return a.splice(r,1),E(a.length?a:[{level:1,rewards:[]}]),s(t,"Tier deleted."),i()}(i,l,u)}],back:u})}