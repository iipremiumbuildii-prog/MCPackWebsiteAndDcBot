import{world as e}from"@minecraft/server"
import{Store as n}from"../core/db.js"
import{every as r}from"../core/events.js"
import{withMoneyReason as t}from"../core/money.js"
import{isAdmin as o}from"../core/perm.js"
import{describeRewards as i}from"../core/rewards.js"
import{addStat as s,getStat as a}from"../core/stats.js"
import{info as d,ok as c}from"../core/ui.js"
import{duration as f}from"../core/util.js"
import{payRewards as l}from"../quests/pay.js"
import{isStaff as u,notifyStaff as m,onlineById as p}from"../staff/config.js"
import{addLog as h}from"../staff/logs.js"
import{getKnown as y,resolveName as g}from"../staff/players.js"
export const REFERRAL_DEFAULTS={enabled:!0,windowHours:48,minMinutes:30,rewards:[{type:"money",amount:25e3}]}
export const REFERRAL_LIMITS={windowHours:[1,720],minMinutes:[0,10080]}
const v=new n("social_referral_cfg",()=>({})),w=new n("social_referrals",()=>({}))
export function referralSettings(){return{...REFERRAL_DEFAULTS,...v.data}}export function setReferralSettings(e){for(const n of Object.keys(REFERRAL_DEFAULTS))n in e&&(v.data[n]=e[n])
v.save()}function x(){const e=w.data
return e.next??=1,e.pending??=[],e.claimed??={},e.done??={},e.counts??={},e.excluded??={},e.owed??={},e.notes??={},e.history??=[],e}const $=e=>({ok:!1,error:e}),b=e=>String(e??"").replace(/§./g,""),S=e=>String(e??"").toLowerCase().replace(/[^a-z]/g,"")
function j(e,n,r,t){const o=x()
o.history.push({t:Date.now(),k:e,mn:n.mn,in:n.in,by:r??"",x:t?String(t).slice(0,80):""}),o.history.length>300&&o.history.splice(0,o.history.length-300),w.save()}function k(e,n){const r=p(e)
if(r)return d(r,n)
const t=x(),o=t.notes[e]??=[]
o.push(n),o.length>10&&o.splice(0,o.length-10),w.save()}export function playtimeOf(e){const n=p(e)
return n?a(n,"playtime"):y(e)?.pt??0}export const isExcluded=e=>!!x().excluded[e]
export const pendingList=()=>[...x().pending]
export const getPending=e=>x().pending.find(n=>n.id===e)
export const countFor=e=>x().counts[e]?.c??0
export const approvedCount=()=>Object.keys(x().done).length
export const historyList=()=>[...x().history].reverse()
export const listExcluded=()=>Object.entries(x().excluded).map(([e,n])=>({id:e,...n}))
export function forgetReferralRecord(e){const n=x(),r=n.pending.filter(n=>n.i===e),t=!!(n.counts[e]||n.owed[e]||n.notes[e]||r.length)
delete n.counts[e],delete n.owed[e],delete n.notes[e]
for(const e of r)n.pending.splice(n.pending.indexOf(e),1),j("closed",e,"Server","inviter was reset"),k(e.m,`Your referral naming ${e.in} was closed: an admin reset ${e.in}'s progress.`)
return t&&w.save(),t}export function topInviters(e=30){return Object.entries(x().counts).map(([e,n])=>({id:e,name:n.n,count:n.c})).sort((e,n)=>n.count-e.count).slice(0,e)}function R(e){const n=x()
return n.done[e]?.i??n.pending.find(n=>n.m===e)?.i}export function memberStatus(e){const n=x()
if(n.done[e])return{state:"approved",in:n.done[e].in}
const r=n.pending.find(n=>n.m===e)
return r?{state:"pending",in:r.in}:n.claimed[e]?{state:"denied"}:void 0}export function claimStatus(e){const n=referralSettings(),r=x()
if(!n.enabled)return{can:!1,error:"Referral rewards are switched off on this server."}
if(r.done[e.id])return{can:!1,error:"You have already been counted as someone's referral."}
if(r.claimed[e.id])return{can:!1,error:"You have already said who invited you - that can only be done once."}
const t=y(e.id)
if(!t)return{can:!1,error:"The server has no record of your first join yet - try again in a minute."}
const o={can:!1,error:`That can only be done within ${n.windowHours} hours of first joining this server.`}
if(a(e,"joins")>(t.joins??0)+1)return o
const i=t.first+36e5*n.windowHours-Date.now()
return i>0?{can:!0,left:i}:o}function O(e,n,r,t){const o=x()
if(e===r)return"Nobody can be their own referral."
const i=S(n)
return i.length>=3&&i===S(t)?`"${t}" and "${n}" look like accounts of the same person, so that cannot count. Ask the staff if that is wrong.`:o.excluded[r]?`${t} cannot receive referral rewards.`:o.done[e]?`${o.done[e].mn} was already counted as ${o.done[e].in}'s referral - a new member only counts once.`:function(e,n){const r=new Set
for(let t=n;t&&!r.has(t);t=R(t)){if(t===e)return!0
r.add(t)}return!1}(e,r)?`${t} was invited by ${n} - a referral cannot go back the other way.`:void 0}function E(e,n,r,t,o){const i=referralSettings()
if(!i.enabled)return"Referral rewards are switched off - an admin can turn them on under Settings."
if(e&&!u(e))return"Only staff can approve referrals."
if(e&&(e.id===t||e.id===n))return"Another staff member has to approve a referral you are part of."
const s=O(n,r,t,o)
if(s)return s
const a=Math.max(0,Math.floor(60*i.minMinutes)),d=playtimeOf(n)
return d<a?`${r} has played ${f(d)} so far - they need ${f(a)} before this can be approved.`:void 0}export function warningsFor(e){const n=referralSettings(),r=[]
e.tog||r.push("They have not been online at the same time since the claim.")
const t=y(e.m)?.first,o=y(e.i)?.first
return t&&o&&t-o<6048e5&&r.push(`${e.in} is new too: first joined only ${f((t-o)/1e3)} before ${e.mn}.`),isExcluded(e.i)&&r.push(`${e.in} is on the exclusion list - approving is refused.`),playtimeOf(e.m)<60*n.minMinutes&&r.push(`${e.mn} has not played ${f(60*n.minMinutes)} yet - approving is refused until then.`),r}export function claimInviter(e,n){const r=claimStatus(e)
if(!r.can)return $(r.error)
const t="string"==typeof n?n.trim():"",o="string"==typeof n?t?g(t):void 0:n
if(!o?.id)return $(t?`Nobody called "${t}" has played here. Check the spelling, or use /invitedby on its own to pick from a list.`:"Say who invited you.")
const i=y(o.id),s=i?.n??o.name,a=O(e.id,e.name,o.id,s)
if(a)return $(a)
if(!i)return $(`The server has no join record for ${s} yet - try again in a minute.`)
if(i.first>(y(e.id)?.first??0))return $(`${s} first joined after you did, so they cannot have invited you.`)
const c=x()
if(c.pending.length>=200)return $("The referral queue is full right now - please tell a staff member.")
const f={id:c.next++,m:e.id,mn:e.name,i:o.id,in:s,at:Date.now(),mpt:playtimeOf(e.id),ipt:playtimeOf(o.id),tog:!!p(o.id)}
c.pending.push(f),c.claimed[e.id]=f.at,j("claim",f,e.name),m(`§f${e.name}§7 says §f${s}§7 invited them. §8/referrals to review it.`)
const l=p(o.id)
return l&&d(l,`${e.name} says you invited them. Once a staff member has checked it, you get your referral reward.`),{ok:!0,entry:f}}function T(e,n){return isExcluded(e.id)?(j("dropped",{mn:n.mn,in:e.name},"Server","excluded before delivery"),h("mod","Server",`referral reward for ${e.name} (inviting ${n.mn}) dropped: excluded`),!1):(t("referral",()=>l(e,n.r)),s(e,"referrals",1),c(e,`Referral reward for inviting ${n.mn}: ${i(n.r)}`),!0)}function L(e,n,r){const t=x(),o=e?.name??"Server",s=(a=referralSettings().rewards,JSON.parse(JSON.stringify(a??[])))
var a
t.done[n.m]={i:n.i,in:n.in,mn:n.mn,at:Date.now(),by:o,how:r},t.claimed[n.m]??=Date.now()
const d=t.counts[n.i]??={n:n.in,c:0}
d.n=n.in,d.c++,j(r,n,o),h("mod",o,`${"manual"===r?"rewarded":"approved"} referral: ${n.in} invited ${n.mn} (${b(i(s))})`)
const c=p(n.i)
let f=!1
return c?f=T(c,{r:s,mn:n.mn}):(t.owed[n.i]??=[]).push({r:s,mn:n.mn,at:Date.now()}),w.save(),k(n.m,`Your referral was approved - ${n.in} gets a reward for inviting you. Thanks for telling us!`),f}export function approveReferral(e,n){const r=x(),t=r.pending.find(e=>e.id===n)
if(!t)return $("That referral is no longer pending - somebody may have dealt with it already.")
const o=E(e,t.m,t.mn,t.i,t.in)
return o?$(o):(r.pending.splice(r.pending.indexOf(t),1),{ok:!0,entry:t,paidNow:L(e,t,"approved")})}export function denyReferral(e,n,r){if(e&&!u(e))return $("Only staff can deny referrals.")
const t=x(),o=t.pending.find(e=>e.id===n)
if(!o)return $("That referral is no longer pending - somebody may have dealt with it already.")
const i=b(r).replace(/\s+/g," ").trim().slice(0,80)||"no reason given",s=e?.name??"Server"
return t.pending.splice(t.pending.indexOf(o),1),j("denied",o,s,i),h("mod",s,`denied referral: ${o.in} invited ${o.mn} - ${i}`),k(o.m,`Your referral (${o.in} invited you) was not approved: ${i}`),k(o.i,`${o.mn}'s referral naming you was not approved: ${i}`),{ok:!0,entry:o}}export function checkManual(e,n,r){const t=y(n)
if(!t)return $("That inviter is not in the known-players list.")
const o=String(r??"").trim()
if(!o)return $("Type the new member's name.")
const i=g(o)
if(!i.id)return $(`Nobody called "${o}" has joined this world - the new member has to join first.`)
const s=E(e,i.id,i.name,n,t.n)
return s?$(s):{ok:!0,member:{id:i.id,name:i.name},inviter:{id:n,name:t.n}}}export function manualReferral(e,n,r){const t=checkManual(e,n,r)
if(!t.ok)return t
const o=x(),i={m:t.member.id,mn:t.member.name,i:t.inviter.id,in:t.inviter.name},s=o.pending.findIndex(e=>e.m===i.m)
return s>=0&&j("closed",o.pending.splice(s,1)[0],e?.name,"rewarded by hand instead"),{ok:!0,entry:i,paidNow:L(e,i,"manual")}}export function excludePlayer(e,n,r){if(e&&!u(e))return $("Only staff can change the exclusion list.")
const t=x()
if(t.excluded[n])return $(`${r} is already excluded.`)
const o=e?.name??"Server"
return t.excluded[n]={n:String(r),by:o,at:Date.now()},j("excluded",{mn:"",in:r},o),h("mod",o,`excluded ${r} from referral rewards`),{ok:!0}}export function unexcludePlayer(e,n){if(e&&!o(e))return $("Only an admin can take someone off the exclusion list.")
const r=x(),t=r.excluded[n]
if(!t)return $("That player is not excluded.")
delete r.excluded[n]
const i=e?.name??"Server"
return j("unexcluded",{mn:"",in:t.n},i),h("mod",i,`took ${t.n} off the referral exclusion list`),{ok:!0}}function M(){const n=x(),r=Object.keys(n.owed),t=Object.keys(n.notes)
if(!r.length&&!t.length&&!n.pending.length)return
const o=new Map(e.getAllPlayers().map(e=>[e.id,e]))
for(const e of r){const r=o.get(e)
if(!r)continue
const t=n.owed[e]
delete n.owed[e],w.save()
for(const e of t)T(r,e)}for(const e of t){const r=o.get(e)
if(!r)continue
const t=n.notes[e]
delete n.notes[e],w.save()
for(const e of t)d(r,e)}for(const e of n.pending)!e.tog&&o.has(e.m)&&o.has(e.i)&&(e.tog=!0,w.save())}export function initReferrals(){r(100,"social.referrals",M)}export function referralHud(e){return{referrals:a(e,"referrals")}}