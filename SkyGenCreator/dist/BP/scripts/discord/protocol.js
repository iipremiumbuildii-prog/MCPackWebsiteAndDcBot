import{asciiJson as e}from"./frames.js"
export const IN_EVENT="sg:discord"
export const OUT_EVENT="sglink:out"
export const MAX_IN=32e3
export const MAX_EVENT=16e3
export const CODE_RE=/^[A-Z0-9]{6}$/
export const CHAT_CAP=256
export const AUTHOR_CAP=32
export const REASON_CAP=200
export const ITEM_MAX=6400
export const MONEY_MAX=9e13
export const BAN_MAX_SECONDS=31536e5
export const BOT_BAN_MAX_SECONDS=31536e4
export const LORE_LINES=20
export const LORE_CHARS=50
export const REDEEM_CODE_RE=/^[A-Z0-9]{6,24}$/
export const CODE_REWARDS_MAX=20
export const CODE_USES_MAX=100
export const CODE_MONEY_MAX=1e9
export const CODE_KEYS_MAX=1e3
export const CODE_NOTE_CAP=100
const t=/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/,r=/^([a-z0-9_-]+:)?[a-z0-9_][a-z0-9_.-]*$/,n=/^[^"\\§\n\r\t]{1,32}$/,o=/^[a-z0-9_]{1,24}$/
export function plain(e){return String(e??"").replace(/§[\s\S]?/g,"").replace(/\p{Co}/gu,"").replace(/[\u0000-\u001f\u007f]/g," ").replace(/\s+/g," ").trim()}export function cap(e,t){const r=Array.from(String(e??""))
return r.length<=t?r.join(""):`${r.slice(0,Math.max(0,t-3)).join("")}...`}export function forDiscord(e,t=256){return cap(plain(e),t).replace(/@(everyone|here)/gi,"@​$1").replace(/<@/g,"<@​")}export function normaliseCode(e){const t=String(e??"").toUpperCase().replace(/[\s-]/g,"")
return CODE_RE.test(t)?t:void 0}export function redeemKey(e){const t=String(e??"").toUpperCase().replace(/[\s-]/g,"")
return REDEEM_CODE_RE.test(t)?t:void 0}export function newId(){const e=e=>Array.from({length:e},()=>Math.floor(16*Math.random()).toString(16)).join(""),t=(8+Math.floor(4*Math.random())).toString(16)
return`${e(8)}-${e(4)}-4${e(3)}-${t}${e(3)}-${e(12)}`}class a extends Error{}function s(e,t,{min:r=1,max:n=200,optional:o=!1}={}){if(null==e||""===e){if(o)return
throw new a(`${t} is missing`)}if("string"!=typeof e)throw new a(`${t} must be text`)
if(e.length<r||e.length>n)throw new a(`${t} must be ${r}-${n} characters`)
return e}function i(e,t,r,n){if("number"!=typeof e||!Number.isInteger(e)||e<r||e>n)throw new a(`${t} must be a whole number from ${r} to ${n}`)
return e}function c(e){if(!e||"object"!=typeof e||Array.isArray(e))throw new a("target is missing")
const t=s(e.playerId,"target.playerId",{max:64,optional:!0}),r=s(e.name,"target.name",{max:32,optional:!0})
if(!t&&!r)throw new a("target needs a playerId or a name")
if(void 0!==r&&!n.test(r))throw new a("target.name has characters a Minecraft name cannot have")
return{...t?{playerId:t}:{},...r?{name:r}:{}}}function p(e,t){const n=s(e,t,{max:80}).toLowerCase()
if(!r.test(n))throw new a(`${t} is not an item id`)
return n.includes(":")?n:`minecraft:${n}`}function m(e,t){const r=`rewards[${t}]`
if(!e||"object"!=typeof e||Array.isArray(e))throw new a(`${r} is not a reward`)
const n=(e,t)=>plain(s(e,`${r}.${t}`,{max:40}))
switch(e.kind){case"money":{const t=e.amount
if("number"!=typeof t||!Number.isFinite(t)||t<1||t>1e9)throw new a(`${r}.amount must be from 1 to 1000000000`)
return{kind:"money",amount:Math.floor(t)}}case"rank":return{kind:"rank",rank:n(e.rank,"rank")}
case"item":return{kind:"item",item:p(e.item,`${r}.item`),amount:i(e.amount??1,`${r}.amount`,1,6400)}
case"key":return{kind:"key",crate:n(e.crate,"crate"),amount:i(e.amount??1,`${r}.amount`,1,1e3)}
case"package":return{kind:"package",package:n(e.package,"package")}
case"classunlock":{const t=s(e.class,`${r}.class`,{max:40}).trim().toLowerCase()
if(!o.test(t))throw new a(`${r}.class is not a class id`)
return{kind:"classunlock",class:t}}default:throw new a(`${r}.kind must be money, rank, item, key, package or classunlock`)}}function u(e){const t=s(e,"code",{max:32}).toUpperCase()
if(!redeemKey(t))throw new a("code must be 6-24 letters and digits (dashes allowed)")
return t.trim()}function l(e,t){return cap(plain(s(e,"reason",{max:1e3,optional:!0})??""),200)||t}const d={"link.result":e=>{if("boolean"!=typeof e.ok)throw new a("ok must be true or false")
return{code:s(e.code,"code",{max:16}),playerId:s(e.playerId,"playerId",{max:64}),ok:e.ok,discordTag:cap(plain(s(e.discordTag,"discordTag",{max:100,optional:!0})??""),40)||void 0,error:cap(plain(s(e.error,"error",{max:500,optional:!0})??""),200)||void 0}},"give.item":e=>{const t=s(e.item,"item",{max:80}).toLowerCase()
if(!r.test(t))throw new a("item is not an item id")
const n=s(e.name,"name",{max:100,optional:!0}),o=function(e){if(null==e||""===e)return
const t="string"==typeof e?e.split(/\n|\|/):e
if(!Array.isArray(t)||t.length>20)throw new a("lore must be at most 20 lines")
return t.map((e,t)=>{if("string"!=typeof e)throw new a(`lore line ${t+1} must be text`)
return cap(e.replace(/[\r\n\t]/g," "),50)})}(e.lore)
return{target:c(e.target),item:t.includes(":")?t:`minecraft:${t}`,amount:i(e.amount??1,"amount",1,6400),...n?{name:cap(n.replace(/[\r\n\t]/g," "),64)}:{},...o?{lore:o}:{}}},"give.money":e=>{const t=e.amount
if("number"!=typeof t||!Number.isFinite(t)||t<=0||t>MONEY_MAX)throw new a("amount must be a number above 0")
const r=Math.round(100*t)/100
if(r<=0)throw new a("amount must be at least 0.01")
return{target:c(e.target),amount:r}},"give.rank":e=>({target:c(e.target),rank:plain(s(e.rank,"rank",{max:40}))}),"give.package":e=>({target:c(e.target),package:plain(s(e.package,"package",{max:40}))}),"mod.ban":e=>({target:c(e.target),seconds:i(e.seconds??0,"seconds",0,31536e5),reason:l(e.reason,"Banned from Discord")}),"mod.unban":e=>({target:c(e.target)}),"mod.kick":e=>({target:c(e.target),reason:l(e.reason,"Kicked from Discord")}),console:e=>{const t=s(e.command,"command",{max:500}).trim().replace(/^\/+/,"")
if(!t)throw new a("command is empty")
if(/[\r\n]/.test(t))throw new a("command must be one line")
return{command:t}},chat:e=>{const t=cap(plain(s(e.author,"author",{max:100})),32),r=cap(plain(s(e.text,"text",{max:4e3})),256)
if(!t||!r)throw new a("author and text must have something to show")
return{author:t,text:r}},unlink:e=>({playerId:s(e.playerId,"playerId",{max:64})}),"packages.list":()=>({}),"code.create":e=>{if(!Array.isArray(e.rewards)||!e.rewards.length||e.rewards.length>20)throw new a("rewards must be a list of 1-20 rewards")
const t=e.expiresAt
if(null!=t&&0!==t&&("number"!=typeof t||!Number.isFinite(t)||t<0))throw new a("expiresAt must be a time in milliseconds")
const r=cap(plain(s(e.note,"note",{max:1e3,optional:!0})??""),100),n=void 0===e.forPlayer||null===e.forPlayer?void 0:c(e.forPlayer)
return{code:u(e.code),rewards:e.rewards.map(m),...n?{forPlayer:n}:{},uses:i(e.uses??1,"uses",1,100),expiresAt:t||0,...r?{note:r}:{}}},"code.revoke":e=>({code:u(e.code)}),"inv.see":e=>({target:c(e.target)})}
export const COMMAND_TYPES=Object.keys(d)
const f=e=>"number"==typeof e&&Number.isInteger(e)&&e>=0?e:void 0
function g(e){const t=void 0===e.version?"?":cap(plain(String(e.version)),24)||"?",r="number"==typeof e.lastSyncMs&&Number.isFinite(e.lastSyncMs)&&e.lastSyncMs>0?e.lastSyncMs:void 0,n="string"==typeof e.error&&cap(plain(e.error),200)||void 0
return{type:"hello",version:t,ok:!0===e.ok,lastSyncMs:r,dropped:f(e.dropped),queued:f(e.queued),error:n}}export function parseCommand(e){if("string"!=typeof e||!e||e.length>32e3)return{error:"empty or too long"}
let r
try{r=JSON.parse(e)}catch{return{error:"not JSON"}}if(!r||"object"!=typeof r||Array.isArray(r))return{error:"not an object"}
if("hello"===r.type)return{cmd:g(r)}
if("string"!=typeof r.id||!t.test(r.id))return{error:"no valid id"}
const n=r.id,o="string"==typeof r.type?d[r.type]:void 0
if(!o)return{error:`unknown command type "${cap(String(r.type),24)}"`,id:n}
try{const e=cap(plain("string"==typeof r.by?r.by:""),40)||"Discord",t="number"==typeof r.at&&Number.isFinite(r.at)?r.at:void 0
return{cmd:{id:n,type:r.type,by:e,at:t,...o(r)}}}catch(e){if(e instanceof a)return{error:e.message,id:n}
throw e}}export function makeEvent(e,t={},r=Date.now()){return{id:newId(),type:e,at:r,...t}}export function encodeEvent(t){const r=e(t)
return r.length<=16e3?r:void 0}