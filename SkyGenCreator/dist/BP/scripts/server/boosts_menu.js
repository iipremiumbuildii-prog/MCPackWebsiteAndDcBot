import{command as e}from"../core/cmd.js"
import{isAdmin as t,requireAdmin as n}from"../core/perm.js"
import{confirm as o,err as r,flow as a,menu as s,modal as l,ok as i}from"../core/ui.js"
import{duration as u}from"../core/util.js"
import{activeEvents as m,deleteScheduleEntry as d,describeEvent as p,eventsData as c,evCfg as y,EVENT_IDS as v,EVENT_TYPES as f,saveScheduleEntry as h,scheduleText as b,setEvCfg as g,startEvent as x,stopEvent as k}from"./boosts.js"
import{clockParts as $,DAY_NAMES as S,now as E,offsetText as M,oneLine as j}from"./common.js"
const w=v.map(e=>`${f[e].name} - ${f[e].about}`),z="Strength: x1.5, x2, x3... for Gen Frenzy and Sell Boost; money per minute for Money Rain; ignored for Double Drops. Empty = the default."
function D(e){const t=/^\s*x?\s*(\d+(?:[.,]\d+)?)\s*([kmb]?)\s*$/i.exec(String(e??""))
if(!t)return
const n={"":1,k:1e3,m:1e6,b:1e9}[t[2].toLowerCase()]
return parseFloat(t[1].replace(",","."))*n}function R(){const e=Number(y().tz)||0
return`§7Server clock: §f${$(E(),e).text} §8(${M(e)} - Realms and most hosts run on UTC; set the offset in Settings)`}async function U(e,t,o){const r=t??{on:!0,day:6,hour:20,minute:0,type:v[0],minutes:60,value:f[v[0]].def},a=await l(e,{title:t?"Edit Scheduled Event":"Schedule an Event",fields:[{key:"on",type:"toggle",label:"Enabled",value:r.on},{key:"day",type:"dropdown",label:"Every",options:S,value:r.day},{key:"hour",type:"slider",label:"Hour (server clock)",min:0,max:23,value:r.hour},{key:"minute",type:"slider",label:"Minute",min:0,max:55,step:5,value:5*Math.floor((r.minute??0)/5)},{key:"type",type:"dropdown",label:"Event",options:w,value:Math.max(0,v.indexOf(r.type))},{key:"minutes",type:"slider",label:"Runs for (minutes)",min:5,max:720,step:5,value:Math.min(720,Math.max(5,r.minutes))},{key:"value",type:"text",label:z,value:String(r.value??"")}]})
if(!a)return o()
if(!n(e))return
const s=h({id:t?.id,on:!!a.on,day:a.day,hour:a.hour,minute:a.minute,type:v[a.type]??v[0],minutes:a.minutes,value:D(a.value)})
return i(e,`Scheduled: ${b(s)}`),o()}function A(e,t,r){const a=c().schedule.find(e=>e.id===t)
if(!a)return r()
const l=()=>A(e,t,r)
return s(e,{title:"Scheduled Event",body:`§f${b(a)}\n\n${R()}`,buttons:[{text:"Edit",run:()=>U(e,a,l)},{text:"§cDelete",run:async()=>await o(e,"Delete",b(a),"Delete")?n(e)?(d(t),i(e,"Removed from the schedule."),r()):void 0:l()}],back:r})}function C(e,t){const n=()=>C(e,t),o=c().schedule
return s(e,{title:"Weekly Schedule",body:`${R()}\n\n§7Each entry starts once a week on its day and hour, broadcasts, and ends by itself.`,buttons:[{text:"§a+ Schedule an event",run:()=>U(e,void 0,n)},...o.map(t=>({text:b(t),run:()=>A(e,t.id,n)}))],back:t})}export function openEventsAdmin(e,o){if(!t(e))return r(e,"Admins only.")
const a=()=>openEventsAdmin(e,o),d=m()
return s(e,{title:"Server Events",body:`${R()}\n\n`+(d.length?d.map(e=>`§a> §e${p(e.type,e.value)}§7 - ${u(e.left)} left`).join("\n"):"§7No event is running.")+`\n§7Scheduled: §f${c().schedule.length}\n\n§8Gen Frenzy and Double Drops apply to hand-mined block gens; auto miners and drop machines keep their normal pace. Scoreboard: {event} and {eventtime}.`,buttons:[{text:"§aStart an event",icon:"textures/items/nether_star",run:()=>async function(e,t){const o=await l(e,{title:"Start an Event",fields:[{key:"type",type:"dropdown",label:"Event",options:w,value:0},{key:"minutes",type:"slider",label:"Minutes",min:5,max:240,step:5,value:30},{key:"value",type:"text",label:z,placeholder:"2"}]})
if(!o)return t()
if(!n(e))return
const a=v[o.type]??v[0],s=x(a,o.minutes,D(o.value),e.name)
return s.ok?(i(e,`Started ${p(s.type,s.value)} for ${s.minutes} minutes.`),t()):r(e,s.error)}(e,a)},...d.map(t=>({text:`§cStop ${p(t.type,t.value)}\n§8${u(t.left)} left`,run:()=>{if(n(e))return k(t.type,!0),a()}})),{text:"Weekly schedule",icon:"textures/ui/timer",run:()=>C(e,a)},{text:"Settings",icon:"textures/ui/settings_glyph_color_2x",run:()=>async function(e,t){const o=y(),r=await l(e,{title:"Event Settings",fields:[{key:"tz",type:"slider",label:"Schedule clock: hours added to UTC (0 = UTC, which Realms use)",min:-12,max:14,value:Number(o.tz)||0},{key:"startMsg",type:"text",label:"Start broadcast ({event} {minutes} {about}; empty = none)",value:o.startMsg},{key:"endMsg",type:"text",label:"End broadcast ({event}; empty = none)",value:o.endMsg}]})
return r?n(e)?(g({tz:r.tz,startMsg:j(r.startMsg,300),endMsg:j(r.endMsg,300)}),i(e,"Event settings saved."),t()):void 0:t()}(e,a)}],back:o})}e({name:"events",description:"Start, stop or list server events (gen frenzy, double drops, sell boost, money rain)",permission:"admin",console:!0,params:[{name:"action",type:"enum",values:["start","stop","list","menu"]},{name:"type",type:"enum",values:[...v,"all"],optional:!0},{name:"minutes",type:"int",optional:!0},{name:"value",type:"float",optional:!0}]},(e,t,n,o,r)=>{if("menu"===t)return e.player?a(e.player,e=>openEventsAdmin(e,void 0)):e.fail("/events menu must be run by a player.")
if("list"===t){const t=m(),n=t.length?t.map(e=>`§e${p(e.type,e.value)}§7 - ${u(e.left)} left`).join("\n"):"§7No event is running.",o=c().schedule.map(b).join("\n")||"§8nothing scheduled"
return e.reply(`${n}\n${R()}\n${o}`)}if("stop"===t){if(!n)return e.fail(`Usage: /events stop <${v.join("|")}|all>`)
const t=("all"===n?Object.keys(c().active):[n]).filter(e=>k(e,!0))
return t.length?e.reply(`Stopped ${t.map(e=>f[e].name).join(", ")}.`):e.fail("That event is not running.")}if(!n||"all"===n)return e.fail(`Usage: /events start <${v.join("|")}> [minutes] [value]`)
const s=x(n,o??30,r,e.player?.name??"console")
return s.ok?e.reply(`Started ${p(s.type,s.value)} for ${s.minutes} minutes.`):e.fail(s.error)})
