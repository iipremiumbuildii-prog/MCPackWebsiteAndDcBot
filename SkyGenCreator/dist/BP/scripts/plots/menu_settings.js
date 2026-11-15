import{world as e}from"@minecraft/server"
import{fmtMoney as t}from"../core/money.js"
import{confirm as o,err as n,info as r,menu as s,modal as i,ok as a}from"../core/ui.js"
import{duration as l}from"../core/util.js"
import{isVanished as u}from"../staff/config.js"
import{availablePlots as c,describeMyPlot as d,goToPlot as p,loadError as f,ownerOnly as m,requestLoad as h,setPlotHome as g,trustPlayer as y,trustedList as b,untrustPlayer as k}from"./claim.js"
import{displayName as v,isMember as $,isPlotOwner as w,isTeamKey as P,ownerNameOf as x,plotKeyOf as T,rulesOf as M,setRule as j,visitsOpen as S}from"./keys.js"
import{closedLeftMs as E,confirmOpenNow as O,fmtLeft as A,lockStatus as D,openClosePlot as F}from"./lock.js"
import{adoptBlocked as I,adoptOwnPlot as N,extraPlotsOf as C,swapExtra as V}from"./teamsync.js"
import{deleteExtraForever as G}from"./wipe.js"
import{cfg as L,plotName as Y,slotOf as R}from"./plots.js"
const H="§aon",U="§coff"
export function rulesText(e){const t=M(e),o=[!1===L().visitsEnabled?"§fVisitors: §8visiting is off on this server":`§fVisitors: ${D(e)}${E(e)?" §7- they can look, not touch":" §7- doors, gates, buttons, levers"}`,"§fPvP on this plot: "+(t.noPvp?"§aoff while it is closed":"§con §7- close the plot to stop fights")]
return P(e)&&o.push(`§fShare gens with the team: ${t.shareGens?H:U}`),o.join("\n")}function z(e,t,o,r,s,i){const l=M(t)[o]
return{text:`${r}: ${l?"§aON":"§cOFF"}\n§7${s}`,run:()=>{const s=m(e,t)
return s?(n(e,s),i()):(j(t,o,!l),a(e,`${r} is now ${l?"OFF":"ON"}.`),i())}}}export function openPlotSettings(e,i){const l=()=>openPlotSettings(e,i),u=T(e.id),m=w(e.id,u),y=P(u),b=C(e.id),k=m?"":`\n§8Only §f${x(u)}§8 can change these.`,$=E(u)
return s(e,{title:"Plot Settings",body:`§7Rules of this plot:\n${rulesText(u)}${k}`,buttons:[{text:"Set Home Here\n§7Where TP to Plot lands",run:()=>function(e,t){const o=g(e)
return o.ok?a(e,"Plot home set where you are standing."):n(e,o.error),t()}(e,l)},{text:"Trusted Players\n§7Let others build here",run:()=>openTrustMenu(e,l)},$?{text:`Add Closing Time\n§7closed for ${A($)}`,run:()=>F(e,u,l)}:{text:"Close Plot\n§7Pay: look, don't touch",run:()=>F(e,u,l)},$&&{text:"Open Now\n§7no refund",run:()=>O(e,u,l)},y&&z(e,u,"shareGens","Share Gens","Mine each other's gens",l),{text:"Plot Info\n§7Size, gens, last save",run:()=>s(e,{title:"Plot Info",body:d(e),buttons:[],back:l})},{text:"Move to Another Space\n§7Pick a free space for it",run:()=>function(e,o){const i=c(),l=!!R(T(e.id))
return s(e,{title:"Move to Another Space",body:i.length?`§7Free spaces: §f${i.length}§7. The build moves with everything on it.`:"§7There is no free space right now.",buttons:i.slice(0,25).map(o=>({text:`§a${l?"Move here":"Place here"}\n§7${Y(o)} — ${t(Math.max(0,o.price??0))}`,run:()=>{const t=h(e,o,t=>{if(e.isValid){if(!t.ok)return n(e,f(t))
a(e,`Your plot is in ${Y(o)}.`),p(e,o)}})
return t.ok?r(e,`${t.moving?"Moving":"Placing"} your plot in §e${Y(o)}§7…`):n(e,t.error)}})),back:o})}(e,l)},y&&m&&!I(e)&&{text:"§6Make It the Team Plot\n§7the team gets your build",run:()=>async function(e,t){const r=T(e.id)
if(!await o(e,"Make it the team plot?",`§7Your own plot becomes the plot of §a${v(r)}§7: every member can build on it.\n§7It is the same build - nothing is copied or lost. You will not have a separate plot of your own; if the team is disbanded, it comes back to its last owner.`,"Use it","Cancel"))return t()
const s=N(e)
return s.ok?a(e,"Your plot is now the team plot."):n(e,s.error),t()}(e,l)},b.length>0&&{text:`Old Team Plots (${b.length})\n§7from disbanded teams`,run:()=>B(e,l)}],back:i})}export function openTrustMenu(t,o){const r=()=>openTrustMenu(t,o),i=T(t.id),l=b(i),c=w(t.id,i),d=c?e.getAllPlayers().filter(e=>!$(e.id,i)&&!l.some(t=>t.id===e.id)&&!u(e)):[]
return s(t,{title:"Trusted Players",body:(l.length?`§7Trusted: §f${l.map(e=>e.name).join(", ")}\n`:"§7Nobody is trusted yet.\n")+(c?"§7Trusted players may build, open containers and mine gens here. Tap a name to change it.":`§8Only §f${x(i)}§8 can change who is trusted.`),buttons:[...(c?l:[]).map(e=>({text:`§cRemove §f${e.name}`,run:()=>{const o=k(t,e.name)
return o.ok?a(t,`${o.name} can no longer build on your plot.`):n(t,o.error),r()}})),...d.slice(0,25).map(e=>({text:`§aTrust §f${e.name}`,run:()=>{const o=y(t,e)
return o.ok?a(t,`${o.name} can now build on your plot.`):n(t,o.error),r()}}))],back:o})}function B(e,t){const u=()=>B(e,t),c=C(e.id)
return s(e,{title:"Old Team Plots",body:c.length?"§7Swap one with your own plot to use it, or delete it.":"§7Nothing is kept for you.",buttons:c.map(t=>({text:`${t.name}\n§7saved ${t.savedAt?`${l((Date.now()-t.savedAt)/1e3)} ago`:"never"}`,run:()=>function(e,t,l){return s(e,{title:"Old Team Plot",body:"§7Swapping makes this build your plot, and keeps your current one here instead. Both must be packed away.",buttons:[{text:"§aMake It My Plot\n§7Swap it with your plot",run:()=>{const o=V(e,t)
return o.ok?a(e,`${o.name} is now your plot. TP to Plot places it.`):n(e,o.error),l()}},{text:"§4Delete It Forever\n§7Gens go back as eggs",run:()=>async function(e,t,s){if(!await o(e,"Delete it forever?","§cThis old team plot and its save are erased for ever. Its gens go back to their owners as eggs.","Continue","Cancel"))return s()
const l=await i(e,{title:"Really delete it?",fields:[{key:"name",type:"text",label:"Type §fDELETE§r to erase it for ever.",placeholder:"DELETE"}]})
if(!l||"DELETE"!==l.name.toUpperCase())return r(e,"Nothing was deleted."),s()
const u=G(e,t)
return u.ok?a(e,"Deleted."+(u.eggs?` ${u.eggs} gen egg(s) went back to their owners.`:"")):n(e,u.error),s()}(e,t,l)}],back:l})}(e,t.id,u)})),back:t})}export function visitablePlots(t){const o=R(T(t.id)),n=new Map
for(const r of e.getAllPlayers()){if(r.id===t.id||u(r))continue
const e=T(r.id),s=R(e)
if(!s||s.id===o?.id||!S(s))continue
const i=n.get(s.id)??{slot:s,key:e,online:[]}
i.online.push(r.name),n.set(s.id,i)}return[...n.values()]}export function openVisit(e,t){if(!1===L().visitsEnabled)return n(e,"Plot visiting is turned off on this server.")
const o=visitablePlots(e)
return s(e,{title:"Visit a Friend",body:o.length?"§7Tap a plot to go there. Visitors may use doors, gates, buttons and levers - never build, open containers or touch gens. On a §cclosed§7 plot they can only look.":"§7Nobody online has a plot to visit right now.",buttons:o.slice(0,25).map(t=>({text:`§b${v(t.key)}\n§7${t.online.join(", ")} - ${Y(t.slot)}`,run:()=>p(e,t.slot,`${v(t.key)}'s plot`)})),back:t})}