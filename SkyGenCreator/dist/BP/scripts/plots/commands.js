import{world as e}from"@minecraft/server"
import{command as t}from"../core/cmd.js"
import{isAdmin as r}from"../core/perm.js"
import{fmtMoney as o}from"../core/money.js"
import{flow as n,info as s}from"../core/ui.js"
import{parseAmount as a}from"../core/util.js"
import{forceUnload as i,openPlotsAdmin as l,removeSpace as p,setTemplateFrom as d,stateOf as c,summarise as u,teleportTo as m,wipePlayer as f}from"./admin.js"
import{availablePlots as h,describeMyPlot as g,describeSlot as $,firstFreePlot as y,goToPlot as v,loadError as w,requestLoad as k,setPlotHome as b,trustPlayer as j,untrustPlayer as P}from"./claim.js"
import{busyFor as N}from"./jobs.js"
import{plotKeyOf as C}from"./keys.js"
import{confirmDeleteForever as S,confirmLeave as T,doClaimAll as A,doSave as W,doTp as x,openPlotMenu as L,startAbandon as U}from"./menu.js"
import{openPlotSettings as z,openTrustMenu as V,openVisit as Y}from"./menu_settings.js"
import{manifestOf as F,storageOverview as M}from"./saves.js"
import{startFill as _,startPlaceHere as q}from"./admin_place.js"
import{cfg as D,getPlot as O,listPlots as Z,plotAt as B,plotName as E,setPlotPrice as G,slotOf as H}from"./plots.js"
function I(t){const r=String(t??"").toLowerCase()
return e.getAllPlayers().find(e=>e.name.toLowerCase()===r)}function J(e){const t=String(e??"").trim(),r=/^(?:\[?\s*id\s*)?(\d+)\s*\]?$/i.exec(t)
if(r)return O(r[1])
const o=t.toLowerCase().replace(/\s+/g," ")
return o?Z().find(e=>E(e).toLowerCase().replace(/\s+/g," ")===o):void 0}const K=e=>`§7[id ${e.id}]`,Q=e=>`No space "${e}". Use the number shown as [id N] in the list.`,R=["list","load","auto","unload","home","sethome","info","trust","untrust","delete","save","tp","leave","claim","settings","visit","abandon","admin"],X={list:"/plot list  (every plot space and who holds it)",load:"/plot load <id>  (the [id N] in /plot list; places your plot there, or moves it)",auto:"/plot auto  (the first free space)",unload:"/plot unload  (same as /plot leave)",leave:"/plot leave  (saves your plot and packs it away - the build is kept)",home:"/plot home  (same as /plot tp)",tp:"/plot tp  (teleports to your plot, placing it first if it is packed away)",sethome:"/plot sethome  (where you are standing; team owner only)",info:"/plot info  (about the space you are standing in)",trust:"/plot trust <player>  (team owner only)",untrust:"/plot untrust <player>  (team owner only)",delete:"/plot delete  (erases your plot for ever - asks twice)",save:"/plot save",claim:"/plot claim  (claims every gen's storage on your plot)",admin:"/plot admin  (admins: Admin > Plots & World > Plots, where plot spaces are placed)",settings:"/plot settings",visit:"/plot visit",abandon:"/plot abandon  (wipes your plot back to empty - asks first)"}
function ee(e,t){const{player:r,reply:n,fail:s}=e
if(!t)return s("There is no free plot space right now. Try §f/plot list§c.")
const a=k(r,t,e=>{if(r.isValid){if(!e.ok)return s(w(e))
n(`Your plot is in §e${E(t)}§7.`),v(r,t)}})
return a.ok?n(`${a.moving?"Moving":"Placing"} your plot in §e${E(t)}§7…`+(a.price>0?` Charged ${o(a.price)}.`:"")):s(a.error)}t({name:"plot",description:"Your plot (your team's plot while you are in a team)",params:[{name:"action",type:"enum",values:R,optional:!0},{name:"arg",type:"string",optional:!0}]},(e,t,o)=>function(e,t,o){const{player:s,reply:a,fail:i}=e
if(!t)return n(s,e=>L(e))
if("admin"===t)return r(s)?n(s,e=>l(e,()=>{})):i("Only admins can place and manage plot spaces.")
if(!D().enabled)return i("Plots are turned off on this server.")
const p=()=>i(`Usage: ${X[t]}`),d=H(C(s.id))
switch(t){case"list":{const e=Z()
if(!e.length)return a("There are no plot spaces yet — ask an admin to place some.")
const t=e.slice(0,20).map(e=>`§e${E(e)} ${K(e)}§8 — ${c(e)}`).join("\n")
return a(`${g(s)}\n${t}${e.length>20?`\n§7...and ${e.length-20} more.`:""}`)}case"load":{if(!o)return p()
const t=J(o)
return t?ee(e,t):i(`${Q(o)} (§f/plot list§c)`)}case"auto":return ee(e,y(C(s.id)))
case"unload":case"leave":return d?n(s,e=>T(e)):i("Your plot is not placed anywhere right now.")
case"home":case"tp":return x(s)
case"save":return W(s)
case"claim":return A(s)
case"sethome":{const e=b(s)
return e.ok?a("Plot home set where you are standing."):i(e.error)}case"info":{const e=B(s.dimension,s.location)
return a(e?$(e):g(s))}case"trust":{if(!o)return n(s,e=>V(e,()=>{}))
const e=I(o)
if(!e)return i(`"${o}" is not online. Use Plot Settings > Trusted Players.`)
const t=j(s,e)
return t.ok?a(`${t.name} can now build on your plot.`):i(t.error)}case"untrust":{if(!o)return n(s,e=>V(e,()=>{}))
const e=P(s,o)
return e.ok?a(`${e.name} can no longer build on your plot.`):i(e.error)}case"settings":return n(s,e=>z(e,()=>{}))
case"visit":return n(s,e=>Y(e,()=>{}))
case"abandon":return U(s)
case"delete":return n(s,e=>S(e))
default:return p()}}(e,t,o))
const te=["create","grid","template","list","tp","unload","delete","deleteall","setprice","wipe","storage"],re={create:"/plotadmin create  (a space centred on you: outline preview, then a confirm)",grid:"/plotadmin grid [gap]  (fills the area you marked with the Zone Wand, after a confirm)",template:"/plotadmin template  (the space you are standing in becomes the starter template)",list:"/plotadmin list",tp:"/plotadmin tp <id>  (the [id N] in /plotadmin list)",unload:"/plotadmin unload <id>  (save the holder's plot and free the space)",delete:"/plotadmin delete <id>  (the [id N] in /plotadmin list)",deleteall:"/plotadmin deleteall confirm",setprice:"/plotadmin setprice <id|all> <price>  (the [id N] in /plotadmin list)",wipe:"/plotadmin wipe <player>  (erases their saved plot)",storage:"/plotadmin storage"}
t({name:"plotadmin",description:"Place and manage plot spaces",permission:"admin",params:[{name:"action",type:"enum",values:te,optional:!0},{name:"arg1",type:"string",optional:!0},{name:"arg2",type:"string",optional:!0}]},(e,t,r,c)=>function(e,t,r,c){const{player:g,reply:$,fail:y}=e
if(!t)return n(g,e=>l(e,()=>{}))
const v=()=>y(`Usage: ${re[t]}`),w=e=>{const t=J(e)
return t||y(`${Q(e)} (/plotadmin list)`),t}
switch(t){case"create":return q(g)
case"grid":{const e=void 0===r?D().gap:Math.trunc(Number(r))
return!Number.isFinite(e)||e<0?v():n(g,t=>_(t,void 0,e))}case"template":{const e=d(g)
return e.ok?$(`${E(e.slot)} is now the starting state for every ${e.size.x}x${e.size.y}x${e.size.z} space.`):y(e.error)}case"list":{const e=Z()
if(!e.length)return $("No spaces yet. Admin > Plots & World > Plots > Place a space here (or /plotadmin create).")
const t=e.slice(0,20).map(e=>`${u(e)} ${K(e)}`).join("\n")
return $(`${e.length} space(s):\n${t}${e.length>20?`\n§7...and ${e.length-20} more.`:""}`)}case"tp":{if(!r)return v()
const e=w(r)
if(!e)return
return m(g,e)}case"unload":{if(!r)return v()
const e=w(r)
if(!e)return
const t=i(e,t=>{g.isValid&&(t.ok?$(`${E(e)} is free again; the holder's build is saved.`):y(`${E(e)} could not be unloaded: ${t.error??t.reason}.`))})
return t.ok?$(`Saving ${E(e)} and freeing it…`):y(t.error)}case"delete":{if(!r)return v()
const e=w(r)
if(!e)return
const t=E(e),o=p(e,e=>{g.isValid&&(e.ok?$(`${t} deleted.`):y(`Could not unload ${t} first: ${e.error}. The space was kept.`))})
return o.ok?o.queued?$(`Saving the holder's plot, then deleting ${t}…`):void 0:y(o.error)}case"deleteall":{if("confirm"!==r)return y(`This removes all ${Z().length} spaces. Type: /plotadmin deleteall confirm`)
const{deleting:e,kept:t}=function(){let e=0,t=0
for(const r of[...Z()])p(r).ok?e++:t++
return{deleting:e,kept:t}}()
return $(`Deleting ${e} space(s). Saved plots are untouched.`+(t?` §e${t} kept (busy or chunks not loaded) - run it again later.`:""))}case"setprice":{if(!r||void 0===c)return v()
const e=a(c)
if(!Number.isFinite(e)||e<0)return y(`"${c}" is not a valid price.`)
if("all"===r.toLowerCase()){for(const t of Z())G(t,e)
return $(`${Z().length} space(s) now cost ${o(e)}.`)}const t=w(r)
if(!t)return
return G(t,e),$(`${E(t)} now costs ${o(e)}.`)}case"wipe":{if(!r)return v()
const e=I(r)
if(!e)return y(`"${r}" is not online. Use ${oe}.`)
if(N(e.id)||Z().some(t=>t.reserved===e.id))return y(`${e.name}'s plot is being loaded or saved - try again in a moment.`)
if(!F(e.id))return y(C(e.id)!==e.id?`${e.name} has no saved plot of their own. A team plot is wiped from ${oe}.`:`${e.name} has no saved plot.`)
const t=f(e.id)
return t.ok?($(`Wiped ${e.name}'s saved plot (${t.removed} structure(s)).`),void(e.isValid&&s(e,"An admin deleted your saved plot."))):y(t.error)}case"storage":{const e=M()
return $(`§7Saved plots: §f${e.saved}§7/§f${e.players}§7 · structures: §f${e.structures<0?"?":e.structures}§7 · templates: §f${e.templates}§7 · parked gens: §f${e.parked}§7 · free spaces: §f${h().length}§7 · trusted entries: §f${Z().reduce((e,t)=>e+(t.trusted?.length??0),0)}`)}default:return v()}}(e,t,r,c))
const oe="Admin > Plots & World > Plots > Wipe a player's plot"
export{R as PLOT_ACTIONS,te as ADMIN_ACTIONS}
