import{system as e}from"@minecraft/server"
import{Store as t}from"../core/db.js"
import{warnThrottled as r}from"../core/events.js"
import{frameText as o,Reassembler as n}from"./frames.js"
import{cap as s,encodeEvent as i,IN_EVENT as d,makeEvent as a,MAX_EVENT as c,OUT_EVENT as f,parseCommand as u}from"./protocol.js"
export const SEEN_MAX=1e3
export const OUTBOX_MAX=200
export const PRESENT_MS=3e4
export const CONNECTED_MS=25e3
const l={done:"d",queued:"q",delivered:"v",failed:"f"},p={d:"done",q:"queued",v:"delivered",f:"failed"},m=new t("discord_seen",()=>({ids:[]})),v=new t("discord_outbox",()=>({ever:!1,list:[]}))
let h,g=()=>Date.now()
const w={contact:-1/0,hello:void 0,helloAt:void 0},y=new Map,x=[]
let E=!1
const S=new n,k=Math.floor(Math.random()*36**5).toString(36).padStart(5,"0")
let $=0
export function setBridgeClock(e){g="function"==typeof e?e:()=>Date.now()}export function now(){return g()}function M(){if(!h){h=new Map
for(const e of m.data.ids??[])Array.isArray(e)&&h.set(e[0],e)}return h}export function seenStatus(e){const t=M().get(e)
return t?p[t[1]]:void 0}export function seenCount(){return M().size}export function linkState(){const e=now(),t=e-w.contact<3e4,r=w.hello
return{present:t,ok:t&&!0===r?.ok&&e-w.helloAt<25e3,version:r?.version,lastSyncMs:r?.lastSyncMs,helloAt:w.helloAt,error:r?.error,queued:r?.queued,dropped:r?.dropped,ever:!0===v.data.ever}}export function onConnect(e){x.push(e)}function A(){const e=linkState().present
if(w.contact=now(),!e){v.data.ever||(v.data.ever=!0,v.save()),function(){const e=v.data.list??[]
if(!e.length)return
v.data.list=[]
const t=e.filter(e=>!b(e))
v.data.list=t,v.save()}()
for(const e of x)try{e()}catch(e){r("discord.connect",e)}}}function b(t){const n=o(t,`${k}${(++$).toString(36)}`.slice(-12))
if(!n)return r("discord.size",new Error("an event too big for 64 frames was not sent")),!0
try{for(const t of n)e.sendScriptEvent(f,t)
return!0}catch(e){return r("discord.send",e),!1}}export function outboxSize(){return v.data.list?.length??0}export function sendEvent(e,t,{keep:o=!1}={}){const n=i(a(e,t,now()))
if(!n)return r(`discord.size.${e}`,new Error(`a "${e}" event is over ${c} characters - not sent`)),!1
if(linkState().present&&b(n))return!0
if(o&&v.data.ever){const e=v.data.list??=[]
e.push(n),e.length>200&&e.splice(0,e.length-200),v.save()}return!1}export function finish(t,{ok:r,status:o,detail:n}){(function(t,r){const o=M(),n=l[r]??"f",s=o.get(t)
if(s)s[1]=n
else{const e=[t,n],r=m.data.ids??=[]
for(r.push(e),o.set(t,e);r.length>1e3;)o.delete(r.shift()[0])}m.save(),E||(E=!0,e.run(()=>{E=!1,m.flush()}))})(t,o),sendEvent("cmd.result",{cmdId:t,ok:!!r,status:o,detail:s(String(n??""),300)},{keep:!0})}export function onCommand(e,t){y.set(e,t)}export function receive(e){let t
try{t=u(e)}catch(e){return void r("discord.parse",e)}if("hello"===t.cmd?.type)return o=t.cmd,w.hello=o,w.helloAt=now(),void A()
var o
const n=t.cmd?.id??t.id
if(!n)return void r("discord.bad",new Error(`ignored a malformed ${d} message (${t.error})`))
A()
const s=seenStatus(n)
if(s)return void finish(n,{ok:"failed"!==s,status:s,detail:`already ${s} - not applied again`})
if(t.error)return r("discord.refused",new Error(`refused command ${n}: ${t.error}`)),void finish(n,{ok:!1,status:"failed",detail:`refused: ${t.error}`})
const i=t.cmd
let a
try{a=y.get(i.type)?.(i)??{ok:!1,status:"failed",detail:`"${i.type}" is not handled`}}catch(e){r(`discord.${i.type}`,e),a={ok:!1,status:"failed",detail:`error: ${e?.message??e}`}}finish(n,a)}function q(e){if(e.id!==d)return
if(!function(e){return"Server"===e.sourceType||!e.sourceEntity&&!e.sourceBlock&&!e.initiator}(e))return void r("discord.source",new Error(`ignored ${d} from "${e.sourceType}" - only the link pack may send it`))
const t=S.malformed,o=S.push(e.message,now())
void 0!==o?receive(o):S.malformed>t&&r("discord.frame",new Error(`ignored a malformed ${d} message or frame`))}let C=!1
export function initBridge(){C||(C=!0,e.afterEvents.scriptEventReceive.subscribe(q,{namespaces:["sg"]}))}