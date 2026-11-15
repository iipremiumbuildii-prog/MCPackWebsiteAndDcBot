import{classById as e}from"../classes/data.js"
import{Store as r}from"../core/db.js"
import{warnThrottled as o}from"../core/events.js"
import{giveReward as t}from"../core/rewards.js"
import{err as d,sound as n}from"../core/ui.js"
import{commas as s,duration as c}from"../core/util.js"
import{findCrate as a,getCrate as i,keyName as u,own as l}from"../crates/store.js"
import{addLog as f}from"../staff/logs.js"
import{now as p,onCommand as k,sendEvent as m}from"./bridge.js"
import{apply as h,describeData as y,prepare as g}from"./deliver.js"
import{giveKeysKept as $}from"./give.js"
import{plain as v,redeemKey as x}from"./protocol.js"
export const CODES_MAX=1e3
export const WRONG_TRIES=5
export const WRONG_WINDOW_MS=6e5
const w=new r("discord_codes",()=>({codes:{}})),b=new Map
function j(){return w.data.codes??={}}const C=e=>({ok:!0,status:"done",detail:e}),A=e=>({ok:!1,status:"failed",detail:e})
export function codeStatus(e,r=p()){return e.revoked?"revoked":e.expiresAt&&r>=e.expiresAt?"expired":(e.usedBy?.length??0)>=e.uses?"used up":"active"}function S(r){const o=e(String(r??""))
return o?.paid?o:void 0}export function describeCodeReward(e){if("key"===e.kind){const r=i(e.crate)
return`${s(e.amount)}x ${r?u(r):`${e.crate} key (crate deleted)`}`}return"classunlock"===e.kind?`the ${S(e.class)?.name??e.class} class unlock`:y(e.t,e.d)}export function findCode(e){const r=x(e)
if(!r)return
const o=j()
return l(o,r)?{key:r,rec:o[r]}:l(o,`SG${r}`)?{key:`SG${r}`,rec:o[`SG${r}`]}:void 0}export function listCodes(){const e=p()
return Object.entries(j()).map(([r,o])=>({...o,key:r,status:codeStatus(o,e)})).reverse().sort((e,r)=>r.createdAt-e.createdAt)}export function codeCount(){return Object.keys(j()).length}function T(e){if("key"===e.kind){const r=a(e.crate)
return r?{reward:{kind:"key",crate:r.id,amount:e.amount}}:{error:`there is no crate called "${e.crate}"`}}if("classunlock"===e.kind){const r=S(e.class)
return r?{reward:{kind:"classunlock",class:r.id}}:{error:`there is no paid class called "${e.class}"`}}const r=`give.${e.kind}`,o=g({type:r,...e})
return o.error?{error:o.error}:{reward:{kind:e.kind,t:r,d:o.data}}}export function handleCreate(e){const r=x(e.code),o=j()[r]
if(o)return o.c===e.id?C(`${o.code} is already made`):A(`the code ${e.code} already exists in game`)
if(e.expiresAt&&e.expiresAt<=p())return A("it has already expired")
const t=[]
for(const r of e.rewards){const e=T(r)
if(e.error)return A(e.error)
t.push(e.reward)}if(!function(){const e=j(),r=p(),o=Object.entries(e).filter(([,e])=>"active"!==codeStatus(e,r)).sort((e,r)=>e[1].createdAt-r[1].createdAt)
for(;Object.keys(e).length>=1e3&&o.length;)delete e[o.shift()[0]]
return Object.keys(e).length<1e3}())return A("1000 codes are already waiting to be redeemed in game - revoke some first")
const d={code:e.code,rewards:t,...e.forPlayer?{forPlayer:{...e.forPlayer}}:{},uses:e.uses,usedBy:[],log:[],expiresAt:e.expiresAt||0,...e.note?{note:e.note}:{},by:e.by,createdAt:p(),c:e.id}
j()[r]=d,w.flush(),f("mod",`Discord (${e.by})`,`made redeem code ${r.slice(0,6)}****`)
const n=d.forPlayer?` for ${d.forPlayer.name??d.forPlayer.playerId}`:""
return C(`code active${n}: ${t.map(describeCodeReward).join(", ")} (${d.uses} use${1===d.uses?"":"s"})`)}export function revokeCode(e,r){const o=findCode(e)
if(!o)return{ok:!1}
const{rec:t}=o
return t.revoked?{ok:!0,already:!0,rec:t}:(t.revoked=!0,t.revokedBy=v(r).slice(0,40)||"staff",w.flush(),f("mod",t.revokedBy,`revoked redeem code ${o.key.slice(0,6)}****`),{ok:!0,rec:t})}export function revokeInGame(e,r){const o=revokeCode(e,r)
return o.ok&&!o.already&&m("code.revoked",{code:o.rec.code,by:o.rec.revokedBy},{keep:!0}),o}export function handleRevoke(e){const r=revokeCode(e.code,`Discord (${e.by})`)
return r.ok?r.already?C(`${r.rec.code} was already revoked`):C(`revoked ${r.rec.code} (used ${r.rec.usedBy.length} of ${r.rec.uses})`):A(`there is no code ${e.code} in game`)}function R(e,r){const o=(b.get(e.id)??[]).filter(e=>r-e<6e5)
return o.length?b.set(e.id,o):b.delete(e.id),o}k("code.create",handleCreate),k("code.revoke",handleRevoke)
export function lockedFor(e,r=p()){const o=R(e,r)
return o.length<5?0:Math.max(0,o[o.length-5]+6e5-r)}function O(e){return`Too many wrong codes. Try again in ${c(Math.ceil(e/1e3))}.`}function M(e,r,o){if("classunlock"===r.kind){const o=describeCodeReward(r)
return t(e,{type:"classunlock",class:r.class})?{ok:!0,what:o}:{ok:!1,detail:o}}if("key"!==r.kind)return h(r.t,e,r.d,o)
const d=i(r.crate)
if(!d)return{ok:!1,detail:`${r.amount}x key of a deleted crate`}
const n=$(e,d,r.amount)
return{ok:!0,what:`${s(r.amount)}x ${u(d)}`,dropped:n}}export function redeemCode(e,r){const t=p(),d=lockedFor(e,t)
if(d>0)return{ok:!1,error:O(d)}
if(!String(r??"").trim())return{ok:!1,error:"Type a code first."}
const n=findCode(r)
if(!n){const r=function(e,r){const o=R(e,r)
return o.push(r),b.set(e.id,o),5-o.length}(e,t)
return{ok:!1,error:r>0?`That code does not exist (${r} ${1===r?"try":"tries"} left).`:`That code does not exist. ${O(lockedFor(e,t))}`}}const{rec:s}=n
if(s.revoked)return{ok:!1,error:"That code was cancelled by the staff."}
if(s.expiresAt&&t>=s.expiresAt)return{ok:!1,error:"That code has expired."}
const c=s.usedBy??=[]
if(c.length>=s.uses)return{ok:!1,error:1===s.uses?"That code has already been used.":"That code has been used up."}
if(!function(e,r){return!e||(e.playerId?e.playerId===r.id:String(e.name??"").toLowerCase()===r.name.toLowerCase())}(s.forPlayer,e))return{ok:!1,error:"That code was made for another player."}
if(c.includes(e.id))return{ok:!1,error:"You have already used that code."}
c.push(e.id)
const a=s.log??=[]
a.push([e.name,t]),a.length>100&&a.splice(0,a.length-100),w.flush()
const i=function(e,r){const t={got:[],failed:[],dropped:0}
for(const d of r.rewards){let n
try{n=M(e,d,r.by)}catch(e){o(`discord.code.${d.kind}`,e),n={ok:!1,detail:`${describeCodeReward(d)}: ${e?.message??e}`}}n.ok?(t.got.push(n.what),t.dropped+=n.dropped??0,n.note&&t.failed.push(n.note)):t.failed.push(v(n.detail))}return t}(e,s),u=Math.max(0,s.uses-c.length)
return f("mod",e.name,`redeemed code ${n.key.slice(0,6)}****: ${i.got.join(", ")||"nothing"}${i.failed.length?` (not given: ${i.failed.join(", ")})`:""}`),m("code.redeemed",{code:s.code,playerId:e.id,name:e.name,usesLeft:u},{keep:!0}),{ok:!0,code:s.code,...i,usesLeft:u}}export function reportRedeem(e,r){if(!r.ok)return d(e,r.error)
try{const o=r.got.length?`§f${r.got.join("§7, §f")}`:"§fnothing"
e.sendMessage(`§b[Discord]§r §7Code §f${r.code}§7 redeemed! You got ${o}§7.`),r.dropped>0&&e.sendMessage(`§e${s(r.dropped)} item${1===r.dropped?"":"s"} didn't fit and dropped at your feet (inventory full) - pick them up!`),r.failed.length&&d(e,`Not given: ${r.failed.join(", ")} - tell the staff.`),n(e,"random.levelup")}catch(e){o("discord.code.tell",e)}}