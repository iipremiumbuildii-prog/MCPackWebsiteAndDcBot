import{system as e}from"@minecraft/server"
import{fmtMoney as t,MAX_MONEY as n}from"../core/money.js"
import{requireAdmin as o}from"../core/perm.js"
import{describeRewards as r,giveReward as i}from"../core/rewards.js"
import{editRewards as s}from"../core/rewards_ui.js"
import{confirm as a,err as l,menu as u,modal as c,ok as d}from"../core/ui.js"
import{parseAmount as m}from"../core/util.js"
import{requestTeleport as p}from"../world/warps.js"
import{openAfkAdmin as h}from"./afk_admin.js"
import{cleanName as f,destOf as y,HILL_RULES as g,pickArea as x,protectArea as v,sizeText as w,unprotect as b,useUpWand as k,whereText as $}from"./area.js"
import{eventSecondsLeft as H,forgetHill as S,isContested as P,payLeftOf as D,resetHolder as T,scheduleActive as K,setScheduleMode as M,startKothEvent as O,stopKothEvent as j}from"./hills.js"
import{removeHillLabels as _,syncLabels as N}from"./labels.js"
import{pulsePrice as z,setPulsePrice as C}from"./pulse.js"
import{addHill as I,captureSecondsOf as R,clock as W,findHillByName as E,getEvent as A,getHill as U,HILL_DEFAULTS as F,HILL_LIMITS as G,kothCfg as Z,KOTH_DEFAULTS as q,listAfkZones as B,listHills as J,overlapName as L,payoutSecondsOf as Q,PULSE_DUST as V,removeHill as X,save as Y,secs as ee,setKothCfg as te}from"./store.js"
export const CROWN="textures/ui/permissions_op_crown"
export const DUST_ICON="textures/items/pulse_dust"
const ne="textures/ui/gear"
function oe(){const e=z()
return e>0?`§f${t(e)}§7 each`:"§cnot sellable§7 (price 0)"}export function openKothHub(e,t){const n=()=>openKothHub(e,t),r=J(),i="event"===Z().mode
return u(e,{title:"King of the Hill",body:`§7King of the Hill: ${"event"!==Z().mode?"§aalways on":K()?`§aevent running§7, §f${W(H())}§7 left`:"§eonly during events§7 (none running)"}\n§7Hills: §f${r.length}§7 (AFK zones: Rewards & Events)\n§7Pulse Dust sells for ${oe()}.`,buttons:[{text:`Hills\n§8${r.length} hill(s) and holders`,icon:CROWN,run:()=>openHills(e,n)},{text:"KOTH Settings\n§8schedule, idle, payouts",icon:ne,run:()=>openKothSettings(e,n)},i&&!A()&&{text:"§aStart a KOTH event",run:()=>async function(e,t){const n=await c(e,{title:"Start a KOTH event",fields:[{key:"minutes",type:"slider",label:"How long, in minutes",min:5,max:240,step:5,value:ee(Z().eventMinutes,30,5,240)}]})
if(!n)return t()
if(!o(e))return
const r=O(n.minutes,e.name)
return r.ok?d(e,`King of the Hill is live for ${r.minutes} minutes.`):l(e,r.error),t()}(e,n)},i&&A()&&{text:"§cStop the KOTH event",run:()=>function(e,t){if(!o(e))return
const n=j()
return n.ok?d(e,"King of the Hill event stopped."):l(e,n.error),t()}(e,n)},{text:"Pulse Dust\n§8its price and source",icon:DUST_ICON,run:()=>openPulseDust(e,n)}],back:t})}function re(e){return e.holder?`King: ${e.holder.name}${P(e)?" · contested":""}`:"uncaptured"}export function openHills(e,t){const n=()=>openHills(e,t),r=J()
return u(e,{title:"Hills",body:r.length?"§7Tap a hill to change it. The holder of each is shown under its name.":"§7No hills yet. Mark one with the Zone Wand, or stand in the middle of it and pick Around me.",buttons:[{text:"§aNew hill",icon:"textures/ui/color_plus",run:()=>function(e,t){return x(e,{what:"hill",radius:[2,30,4],back:t,done:n=>async function(e,t,n){const r=await c(e,{title:"New Hill",fields:[{key:"name",type:"text",label:`Hill name §7(${w(t)} blocks)`,placeholder:"Main Hill"},...ie(F)]})
if(!r)return n()
if(!o(e))return
const i=createHill(e,t,r)
return i.ok?(d(e,`Hill "${i.hill.name}" is live. It is also a PvP-on protected zone "${i.hill.zone}" (no building, explosions or gens) - you can see it under Protected Zones.`),ae(e,i.hill.id,n)):(l(e,i.error),n())}(e,n,t)})}(e,n)},...r.map(t=>({text:`${t.name}\n§r§8${re(t)}`,icon:CROWN,run:()=>ae(e,t.id,n)}))],back:t})}function ie(e){return[{key:"capture",type:"slider",label:"Seconds a player (or team) must hold it alone to capture it",min:G.capture[0],max:G.capture[1],value:R(e)},{key:"payout",type:"slider",label:"Seconds between rewards for the holder",min:G.payout[0],max:G.payout[1],step:5,value:Q(e)},{key:"mustStay",type:"toggle",label:"Holder must stay on the hill\n§7On: stepping off (or dying) loses the hill. Off: it stays theirs until someone else captures it. Either way they are only paid while standing on it.",value:!1!==e.mustStay}]}function se(e){return{captureSeconds:ee(e.capture,F.captureSeconds,G.capture[0],G.capture[1]),payoutSeconds:ee(e.payout,F.payoutSeconds,G.payout[0],G.payout[1]),mustStay:!!e.mustStay}}export function createHill(t,n,o){const r=f(o.name)
if(!r)return{ok:!1,error:"Give the hill a name."}
if(E(r))return{ok:!1,error:`There is already a hill called "${r}".`}
const i={dim:n.dimension.id,min:{...n.min},max:{...n.max}},s=L(i)
if(s)return{ok:!1,error:`That area overlaps ${s}. Pick another spot.`}
const a=v("koth",r,n,g)
if(!a.ok)return{ok:!1,error:a.error}
k(t,n)
const l=I({name:r,...i,zone:a.name,...se(o)})
return N(e.currentTick,!0),{ok:!0,hill:l}}function ae(e,t,n){const i=U(t)
if(!i)return l(e,"That hill no longer exists."),n()
const m=()=>ae(e,t,n),h=[`§7Where: §f${$(i)}§7 (${w(i)} blocks)`,`§7Protected zone: §f${i.zone??"none"}§7 (PvP on, no building)`,`§7King: §f${i.holder?i.holder.name:"nobody"}${P(i)?" §c(contested)":""}`,`§7Capture: §f${R(i)}s§7 · rewards every §f${Q(i)}s§7`+(i.holder?` (next in ${W(D(i))})`:""),"§7Holder must stay on it: §f"+(!1!==i.mustStay?"yes":"no"),`§7Pays: ${r(i.rewards)}`].join("\n")
return u(e,{title:i.name,body:h,buttons:[{text:"Edit name and timing",icon:ne,run:()=>async function(e,t,n){const r=U(t)
if(!r)return n()
const i=await c(e,{title:`${r.name}: Settings`,fields:[{key:"name",type:"text",label:"Hill name",value:r.name},...ie(r)]})
if(!i)return n()
if(!o(e))return
const s=U(t)
if(!s)return n()
const a=f(i.name),u=E(a)
return!a||u&&u.id!==t?(l(e,a?`There is already a hill called "${a}".`:"The hill needs a name."),n()):(Object.assign(s,{name:a,...se(i)}),Y(),d(e,`Saved ${a}.`),n())}(e,t,m)},{text:"Rewards",icon:"textures/items/gold_ingot",run:()=>s(e,{title:`${i.name}: Rewards`,rewards:()=>U(t)?.rewards??[],save(e){const n=U(t)
n&&(n.rewards=e,Y())},back:m})},i.holder&&{text:"§eTake it from the holder",run:()=>function(e,t,n){if(!o(e))return
const r=U(t)
return r&&(T(r),d(e,`${r.name} is uncaptured again.`)),n()}(e,t,m)},{text:"Teleport there",icon:"textures/ui/worldsIcon",run:()=>p(e,y(i),i.name)},{text:"§cDelete this hill",run:()=>async function(e,t,n){const r=U(t)
if(!r)return n()
if(!await a(e,"Delete Hill",`§7Delete the hill "${r.name}" and its protected zone "${r.zone??"-"}"?`,"Delete"))return ae(e,t,n)
if(!o(e))return
const i=X(t)
return i&&(b(i.zone),_(i),S(i.id),d(e,`Hill "${i.name}" deleted.`)),openHills(e,n)}(e,t,n)}],back:n})}const le=["always","event"]
export async function openKothSettings(e,t){const n=Z(),r=await c(e,{title:"KOTH Settings",fields:[{key:"mode",type:"dropdown",label:"When King of the Hill runs",options:["Always on","Only during events (/koth start)"],value:Math.max(0,le.indexOf(n.mode))},{key:"eventMinutes",type:"slider",label:"Event length when /koth start gives no minutes",min:5,max:240,step:5,value:ee(n.eventMinutes,q.eventMinutes,5,240)},{key:"idleSeconds",type:"slider",label:"Idle limit (seconds): a player who stops looking around cannot capture, contest or be paid",min:30,max:600,step:10,value:ee(n.idleSeconds,q.idleSeconds,30,600)},{key:"teamPaidMax",type:"slider",label:"Most teammates paid per payout (stops one player's alt accounts multiplying a team's rewards)",min:1,max:10,value:ee(n.teamPaidMax,q.teamPaidMax,1,10)},{key:"announce",type:"toggle",label:"Tell the server when a hill is captured or contested",value:!1!==n.announce}]})
if(!r)return t()
if(!o(e))return
const i=le[r.mode]??"always"
return M(i)&&d(e,"Schedule changed: every hill starts uncaptured again."),te({mode:i,eventMinutes:ee(r.eventMinutes,q.eventMinutes,5,240),idleSeconds:ee(r.idleSeconds,q.idleSeconds,30,600),teamPaidMax:ee(r.teamPaidMax,q.teamPaidMax,1,10),announce:!!r.announce}),d(e,"KOTH settings saved."),t()}export function openPulseDust(e,r){const s=()=>openPulseDust(e,r)
return u(e,{title:"Pulse Dust",body:`§dPulse Dust§7 is only obtainable from King of the Hill (and from crates or reward lists an admin fills with it). It has no recipe and is not in the shop. Players sell it with §f/sell§7 like a gen item.\n\n§7Price: ${oe()}.`,buttons:[{text:"Change the price",icon:"textures/items/gold_ingot",run:()=>async function(e,r){const i=await c(e,{title:"Pulse Dust price",fields:[{key:"price",type:"text",label:"Sell price of one Pulse Dust (e.g. 2500 or 2.5k; 0 = cannot be sold)",value:String(z())}]})
if(!i)return r()
if(!o(e))return
const s=m(i.price)
return!Number.isFinite(s)||s<0||s>n?(l(e,`"${i.price}" is not a price.`),r()):(C(s),d(e,s>0?`Pulse Dust now sells for ${t(s)} each.`:"Pulse Dust can no longer be sold."),r())}(e,s)},{text:"Give me 64 Pulse Dust\n§8for crates or rewards",icon:DUST_ICON,run:()=>function(e,t){if(o(e))return i(e,{type:"item",item:{typeId:V,amount:64}})?d(e,"64 Pulse Dust added to your inventory."):l(e,"Pulse Dust is not in this pack's items - reinstall the pack."),t()}(e,s)}],back:r})}