import{CustomCommandSource as e,system as t,world as n}from"@minecraft/server"
import{setCommandGate as s}from"../core/cmd.js"
import{every as a,safe as o}from"../core/events.js"
import{requireAdmin as i}from"../core/perm.js"
import{modal as r,ok as m,PREFIX as l}from"../core/ui.js"
import{setChatGuard as c}from"../social/chat.js"
import{cleanChatText as d}from"../social/chat_format.js"
import{isVanished as p}from"../staff/config.js"
import{kickFor as u}from"../staff/punish.js"
import{clockTick as f,forgetVerdicts as h,inGrace as g,remember as y,resetClock as w}from"./chat_clock.js"
import{capsPercent as A,cleanHost as x,countMentions as k,findLink as S,nameProblem as M,repeatCounts as b,repeatKey as L}from"./chat_rules.js"
import{checkCfg as N,flag as C,isChecked as E,isExempt as P,registerCheck as I,setCheckCfg as $}from"./core.js"
import{tellStaff as j}from"./core_log.js"
import{kickByNameIsSafe as v}from"./core_punish.js"
export{chatVerdict}from"./chat_clock.js"
export const SPAM="chat.spam"
export const REPEAT="chat.repeat"
export const CAPS="chat.caps"
export const LINKS="chat.links"
export const MENTIONS="chat.mentions"
export const COMMANDS="chat.commands"
export const NAMES="chat.names"
const T=new Set(["sc"])
export const DEFAULT_ALLOW=["minecraft.net","youtube.com","youtu.be"]
const O=new Map
function U(e){let t=O.get(e.id)
return t||(t={msgs:[],minute:[],spamAt:-1/0,spamBlock:!1,minAt:-1/0,minBlock:!1,said:[],muteUntil:0,cmds:[],cmdAt:-1/0,cmdBlock:!1,notes:{}},O.set(e.id,t)),t}export function resetChatState(){O.clear(),w()}const _=()=>Date.now()
function D(e,n,s,a){const o=_()
o-(n.notes[s]??-1/0)<2e3||(n.notes[s]=o,t.run(()=>{e.isValid&&e.sendMessage(`${l}${a}`)}))}export function muteLeft(e){const t=O.get(e.id)
return t&&t.muteUntil>_()?Math.ceil((t.muteUntil-_())/1e3):0}export function unmute(e){const t=O.get(e.id)
t&&(t.muteUntil=0)}function K(e,t,n){return t.muteUntil>n?E(e,SPAM)&&!P(e,"all")?Math.ceil((t.muteUntil-n)/1e3):(t.muteUntil=0,0):0}function R(e,t,n){let s=0
for(;s<e.length&&t-e[s]>=n;)s++
return s&&e.splice(0,s),e.push(t),e.length>130&&e.splice(0,e.length-130),e.length}function Y(e,t,n,s,a,o,i,r,m,l){return!(a<=o)&&(r-t[`${n}At`]>=i&&(t[`${n}At`]=r,t[`${n}Block`]=C(e,s,l,m)),t[`${n}Block`])}export function allowList(){const e=N(LINKS).allow
return Array.isArray(e)?e.map(String):[]}function B(e,t,n,s=!0){if(!E(e,LINKS))return!1
const a=S(n,allowList(),N(LINKS).ips)
return!(!a||!C(e,LINKS,a)||(s&&D(e,t,"links","§cLinks and server addresses are not allowed in chat."),0))}export function checkChat(e){const t=e?.sender
if(!t?.isValid)return
const s=function(e,t){const s=d(e.message)
if(!s)return
const a=U(t),o=_(),i=K(t,a,o)
return i?(D(t,a,"mute",`§cYou are muted for spamming - ${i} s left.`),!0):!!function(e,t,n){if(!E(e,SPAM)||g(n))return!1
const s=N(SPAM),a=R(t.msgs,n,1e3*s.window),o=R(t.minute,n,6e4),[i,r]=[t.spamAt,t.minAt]
let m=Y(e,t,"spam",SPAM,a,s.maxMessages,1e3*s.window,n,2,`${a} msgs in ${s.window}s`)
if(!m&&t.spamAt===i&&s.perMinute>0&&(m=Y(e,t,"min",SPAM,o,s.perMinute,6e4,n,2,`${o} msgs in 60s`)),!m)return!1
const l=Math.max(0,Math.round(s.muteSeconds))
return(t.spamAt!==i||t.minAt!==r)&&l>0?(t.muteUntil=n+1e3*l,D(e,t,"spam",`§cSlow down! You are muted for ${l} s for spamming.`)):D(e,t,"spam","§cSlow down - that message was not sent."),!0}(t,a,o)||!!function(e,t,n,s,a){if(!E(e,REPEAT))return!1
if(p(e))return!1
const o=N(REPEAT)
if(!b(s,o.minLength))return!1
const i=`${Array.isArray(a)?a.map(e=>e?.id??"").sort().join(","):""}|${L(s)}`
t.said=t.said.filter(e=>n-e.t<1e3*o.window)
const r=t.said.filter(e=>e.k===i).length
return r>=o.maxCopies&&C(e,REPEAT,`"${s.slice(0,20)}" x${r+1}`)?(D(e,t,"repeat","§cYou already said that - say something new."),!0):(t.said.push({k:i,t:n}),t.said.length>30&&t.said.shift(),!1)}(t,a,o,s,e.targets)||!!B(t,a,s)||!!function(e,t,s){if(!E(e,MENTIONS))return!1
const a=N(MENTIONS),o=n.getAllPlayers().filter(t=>t.id!==e.id).map(e=>e.name)
if(o.length<=a.maxNames)return!1
const i=k(s,o)
return!(i<=a.maxNames||!C(e,MENTIONS,`${i} names`)||(D(e,t,"mentions","§cPlease do not name that many players in one message."),0))}(t,a,s)||(e.targets?void 0:function(e,t,n){if(!E(e,CAPS))return
const s=N(CAPS),a=A(n,s.minLetters)
return a<s.maxPercent||!C(e,CAPS,`${a}% caps`)?void 0:(D(e,t,"caps","§7Easy on the caps - your message was sent in lower case."),n.toLowerCase())}(t,a,s))}(e,t)
return y(t,e.message,s),s}export function checkCommand(t,n,s,a){if(!n?.isValid||T.has(t?.name))return
if(s&&s.sourceType!==e.Entity)return
if("team"===t?.name&&Array.isArray(a)&&"chat"===a[0]){const e=function(e,t){const n=U(e),s=K(e,n,_())
return s?`You are muted for spamming - ${s} s left.`:B(e,n,d(t),!1)?"Links and server addresses are not allowed in chat.":void 0}(n,String(a[1]??""))
if(e)return e}if("any"!==(t?.permission??"any"))return
if(!E(n,COMMANDS))return
const o=_()
if(g(o))return
const i=N(COMMANDS),r=U(n),m=R(r.cmds,o,1e3*i.window)
return Y(n,r,"cmd",COMMANDS,m,i.maxCommands,1e3*i.window,o,1,`${m} cmds in ${i.window}s`)?"You are sending commands too fast - wait a few seconds.":void 0}export function nameIssue(e){const t=N(NAMES),s=t.dupes?n.getAllPlayers().filter(t=>t.id!==e.id).map(e=>e.name):[]
return M(e.name,{maxLength:t.maxLength,strict:t.strict,others:s})}const V=v
function F(e){if(!e.initialSpawn)return
const n=e.player
if(!E(n,NAMES))return
const s=nameIssue(n)
s&&C(n,NAMES,s)&&t.run(()=>{n.isValid&&(V(n)?u(n,`Your name is not allowed here (${s}). Please change it and rejoin.`,"Anti-Cheat"):j(`§c[AC]§r ${n.name} §7was not kicked: a kick by that name could hit another player.`))})}I({id:SPAM,name:"Chat Spam",group:"chat",about:"Too many messages in a few seconds or in a minute: the rest are dropped and the sender is muted briefly.",defaults:{on:!1,action:"block",punishAt:10,maxMessages:6,window:5,perMinute:30,muteSeconds:30},settings:[{key:"maxMessages",label:"Messages allowed",type:"slider",min:2,max:20,step:1},{key:"window",label:"In this many seconds",type:"slider",min:2,max:30,step:1},{key:"perMinute",label:"Messages a minute (0 = off)",type:"slider",min:0,max:120,step:5},{key:"muteSeconds",label:"Mute seconds (0 = none)",type:"slider",min:0,max:300,step:5}],init:function(){c(o("ac.chat",checkChat)),s(o("ac.commands",checkCommand)),a(1,"ac.chat.clock",f),n.afterEvents.playerSpawn.subscribe(o("ac.names",F)),n.afterEvents.playerLeave.subscribe(e=>{h(e.playerId)
const t=O.get(e.playerId)
!t||t.muteUntil>_()||O.delete(e.playerId)})}}),I({id:REPEAT,name:"Repeated Messages",group:"chat",about:"The same message again and again: the extra copies are not sent.",defaults:{on:!1,action:"block",maxCopies:2,window:30,minLength:8},settings:[{key:"maxCopies",label:"Copies allowed",type:"slider",min:1,max:5,step:1},{key:"window",label:"In this many seconds",type:"slider",min:5,max:120,step:5},{key:"minLength",label:"Ignore shorter than (letters)",type:"slider",min:1,max:20,step:1}]}),I({id:CAPS,name:"Caps Lock",group:"chat",about:"Mostly capital letters: the message is sent in lower case instead (never dropped).",defaults:{on:!1,action:"block",maxPercent:70,minLetters:8},settings:[{key:"maxPercent",label:"Caps percent limit",type:"slider",min:50,max:100,step:5},{key:"minLetters",label:"Only from this many letters",type:"slider",min:4,max:30,step:1}]}),I({id:LINKS,name:"Links / Ads",group:"chat",about:"Web links and server addresses that are not on the Allow List are not sent.",defaults:{on:!1,action:"block",ips:!0,allow:DEFAULT_ALLOW.slice()},settings:[{key:"ips",label:"Also IP addresses",type:"toggle"}],screens:[{text:"§lAllow List§r\n§7links players may post",icon:"textures/ui/world_glyph_color_2x",open:(e,t)=>editAllowList(e,t)}]}),I({id:MENTIONS,name:"Mass Mentions",group:"chat",about:"Naming lots of online players in one message (a ping flood): the message is not sent.",defaults:{on:!1,action:"block",maxNames:8},settings:[{key:"maxNames",label:"Names allowed",type:"slider",min:2,max:20,step:1}]}),I({id:COMMANDS,name:"Command Spam",group:"chat",about:"Too many of the pack's commands in a few seconds: refused until the player slows down.",defaults:{on:!1,action:"block",maxCommands:8,window:5},settings:[{key:"maxCommands",label:"Commands allowed",type:"slider",min:3,max:30,step:1},{key:"window",label:"In this many seconds",type:"slider",min:2,max:30,step:1}]}),I({id:NAMES,name:"Invalid Names",group:"chat",about:"On join: names with formatting codes, hidden or odd characters, too long or copying an online name.",defaults:{action:"alert",maxLength:20,strict:!0,dupes:!0},settings:[{key:"maxLength",label:"Longest name",type:"slider",min:12,max:40,step:1},{key:"strict",label:"Flag odd characters",type:"toggle"},{key:"dupes",label:"Flag copies of online names",type:"toggle"}]})
export async function editAllowList(e,t){const n=await r(e,{title:"Links Allow List",fields:[{key:"list",type:"text",label:"§7Hosts players may post, comma separated. A host covers its subdomains too.",placeholder:"example.com, youtube.com",value:allowList().join(", ")}],submit:"Save"})
if(n&&i(e)){const t=function(e){const t=[...new Set(e.map(x).filter(e=>e.includes(".")))].slice(0,50)
return $(LINKS,{allow:t}),allowList()}(String(n.list).split(/[,\s]+/))
m(e,`Links allow list saved: ${t.join(", ")||"(empty - every link is blocked)"}`)}return t?.()}