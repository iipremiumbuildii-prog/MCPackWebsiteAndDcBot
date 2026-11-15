import{world as e}from"@minecraft/server"
import{Store as t}from"../core/db.js"
import{every as s}from"../core/events.js"
import{isAdmin as n,requireAdmin as a}from"../core/perm.js"
import{confirm as r,err as o,info as i,menu as l,modal as m,ok as d}from"../core/ui.js"
import{clamp as g}from"../core/util.js"
import{fill as c,intOr as u,oneLine as f}from"./common.js"
export const BC_DEFAULTS={enabled:!0,interval:600,random:!1,prefix:"§8[§6Tip§8]§r ",messages:["§7Open the menu any time with §f/menu§7 or the menu item.","§f/sell all§7 sells everything your gens produced in one go.","§7Rank up with §f/rankup§7 - higher ranks sell for more.","§7There are §f{online}§7 players on {server}§7 right now. Say hi!"]}
const p=new t("server_broadcasts",()=>({...BC_DEFAULTS,messages:[...BC_DEFAULTS.messages],i:0,last:-1}))
let x=0
export function bcData(){return p.data}function h(){p.save()}export function broadcastNext(){const t=p.data
if(!t.messages.length)return
const s=function(e,t=Math.random){const s=e.messages.length
if(!e.random||s<2)return(e.i%s+s)%s
if(!(e.last>=0&&e.last<s))return g(Math.floor(t()*s),0,s-1)
let n=Math.floor(t()*(s-1))
return n>=e.last&&n++,g(n,0,s-1)}(t),n=c(`${t.prefix??""}${t.messages[s]}`)
return e.sendMessage(n),t.last=s,t.i=(s+1)%t.messages.length,h(),n}export function initBroadcasts(){s(20,"server.broadcasts",()=>{const t=p.data
t.enabled&&t.messages.length&&e.getAllPlayers().length&&(x++,x<Math.max(30,t.interval)||(x=0,broadcastNext()))})}async function v(e,t,s){const n=p.data,r=await m(e,{title:t<0?"Add Message":`Message #${t+1}`,fields:[{key:"text",type:"text",label:"Message (§ colour codes; {online} {server}; type \\n for a new line)",placeholder:"§7Vote for us to get a key!",value:t<0?"":n.messages[t]}]})
if(!r)return s()
if(!a(e))return
const i=f(r.text,400)
if(!i)return o(e,"A message cannot be empty.")
if(t<0){if(n.messages.length>=40)return o(e,"At most 40 messages.")
n.messages.push(i)}else n.messages[t]=i
return h(),d(e,"Message saved."),s()}function b(e,t){const s=p.data.messages,n=e+t
n<0||n>=s.length||([s[e],s[n]]=[s[n],s[e]],p.data.i=0,h())}function y(e,t,s){const n=p.data
if(!n.messages[t])return s()
const o=()=>y(e,t,s)
return l(e,{title:`Message #${t+1}`,body:`§7As players see it:\n\n${c(`${n.prefix??""}${n.messages[t]}`)}`,buttons:[{text:"Edit",run:()=>v(e,t,o)},t>0&&{text:"Move up",run:()=>a(e)?(b(t,-1),y(e,t-1,s)):void 0},t<n.messages.length-1&&{text:"Move down",run:()=>a(e)?(b(t,1),y(e,t+1,s)):void 0},{text:"Preview (only to me)",run:()=>(e.sendMessage(c(`${n.prefix??""}${n.messages[t]}`)),o())},{text:"§cDelete",run:async()=>await r(e,"Delete message",n.messages[t],"Delete")?a(e)?(n.messages.splice(t,1),n.i=0,h(),d(e,"Message deleted."),s()):void 0:o()}],back:s})}export function openBroadcastAdmin(e,t){if(!n(e))return o(e,"Admins only.")
const s=p.data,r=()=>openBroadcastAdmin(e,t),g=e=>{const t=String(e).replace(/§./g,"")
return t.length>20?`${t.slice(0,17)}...`:t}
return l(e,{title:"Auto Broadcasts",body:`§7Status: ${s.enabled?"§aon":"§coff"}§7 · every §f${s.interval}s§7 · ${s.random?"random":"in order"}\n§7Messages: §f${s.messages.length}§7 · nothing is sent while the server is empty.`,buttons:[{text:"Settings",icon:"textures/ui/settings_glyph_color_2x",run:()=>async function(e,t){const s=p.data,n=await m(e,{title:"Broadcast Settings",fields:[{key:"enabled",type:"toggle",label:"Auto-broadcasts on",value:s.enabled},{key:"interval",type:"text",label:"Seconds between messages (at least 30)",value:String(s.interval)},{key:"random",type:"toggle",label:"Random order (never the same one twice in a row)",value:s.random},{key:"prefix",type:"text",label:"Prefix in front of every message",value:s.prefix}]})
if(!n)return t()
if(!a(e))return
const r=u(n.interval,NaN)
return!Number.isFinite(r)||r<30||r>86400?o(e,"The interval must be between 30 and 86400 seconds."):(Object.assign(s,{enabled:!!n.enabled,interval:r,random:!!n.random,prefix:f(n.prefix,64)}),h(),d(e,"Broadcast settings saved."),t())}(e,r)},{text:"§a+ Add message",run:()=>v(e,-1,r)},...s.messages.map((t,s)=>({text:`#${s+1} §8${g(t)}`,run:()=>y(e,s,r)})),s.messages.length>0&&{text:"Send the next one now",run:()=>{if(a(e))return broadcastNext(),i(e,"Sent."),r()}}],back:t})}