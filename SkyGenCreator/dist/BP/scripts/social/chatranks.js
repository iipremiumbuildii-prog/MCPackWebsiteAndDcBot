import{world as e}from"@minecraft/server"
import{Store as n}from"../core/db.js"
import{every as r,warnThrottled as t}from"../core/events.js"
import{isAdmin as a}from"../core/perm.js"
import{info as o}from"../core/ui.js"
import{addNameTagPart as i,applyPrefix as c}from"../eco/ranks.js"
import{isVanished as s}from"../staff/config.js"
import{addLog as d}from"../staff/logs.js"
export const TAG_PREFIX="rank:"
export const RANK_NAME_MAX=16
export const PRIORITY_MAX=100
export const COLORS=[{code:"0",name:"Black"},{code:"1",name:"Dark Blue"},{code:"2",name:"Dark Green"},{code:"3",name:"Dark Aqua"},{code:"4",name:"Dark Red"},{code:"5",name:"Dark Purple"},{code:"6",name:"Gold"},{code:"7",name:"Gray"},{code:"8",name:"Dark Gray"},{code:"9",name:"Blue"},{code:"a",name:"Green"},{code:"b",name:"Aqua"},{code:"c",name:"Red"},{code:"d",name:"Light Purple"},{code:"e",name:"Yellow"},{code:"f",name:"White"}]
export const DEFAULT_CHAT_RANKS=[{id:"Owner",name:"Owner",color:"4",bold:!0,priority:100,nick:!1},{id:"Admin",name:"Admin",color:"c",bold:!1,priority:90,nick:!1},{id:"Mod",name:"Mod",color:"2",bold:!1,priority:80,nick:!1},{id:"Media",name:"Media",color:"d",bold:!1,priority:50,nick:!0},{id:"VIP",name:"VIP",color:"6",bold:!1,priority:10,nick:!1}]
const l=new n("chat_ranks",()=>({list:DEFAULT_CHAT_RANKS.map(e=>({...e})),pending:{}}))
function u(){const e=l.data
return Array.isArray(e.list)||(e.list=[]),e.list}function f(){const e=l.data
return e.pending&&"object"==typeof e.pending||(e.pending={}),e.pending}const k=e=>e?{...e}:void 0,m=(e,n)=>n.priority-e.priority||e.name.localeCompare(n.name)
function p(e){let n=String(e??"").replace(/§[\s\S]?/g,"").trim().toLowerCase()
return n.startsWith("rank:")&&(n=n.slice(5).trim()),n.replace(/^\[/,"").replace(/\]$/,"").trim()}function h(e){return String(e).toLowerCase().startsWith("rank:")}function g(e,n){if(!h(n))return!1
const r=p(n)
return r===e.id.toLowerCase()||r===p(e.name)}export function rankTagOf(e){return`rank:${e.id}`}export function rankDisplay(e){return`§${e.color}${e.bold?"§l":""}[${e.name}]§r`}export function listChatRanks(){return u().map(k).sort(m)}export function findChatRank(e){const n=p(e)
if(!n)return
const r=u()
return k(r.find(e=>e.id.toLowerCase()===n)??r.find(e=>p(e.name)===n))}export function noSuchRank(e){const n=listChatRanks().map(e=>e.name)
return`There is no chat rank called "${String(e??"").trim()}". Ranks: ${n.join(", ")||"none yet"}.`}export function playerChatRanks(e){const n=e.getTags().filter(h)
return n.length?u().filter(e=>n.some(n=>g(e,n))).map(k).sort(m):[]}export function unknownRankTags(e){const n=u()
return e.getTags().filter(e=>h(e)&&!n.some(n=>g(n,e)))}export function topChatRank(e){return playerChatRanks(e)[0]}export function chatRankText(e){const n=topChatRank(e)
return n?rankDisplay(n):""}export const ADMIN_CHAT_RANKS=["owner","admin"]
export function holdsAdminRank(e){return!!e&&(a(e)||playerChatRanks(e).some(e=>ADMIN_CHAT_RANKS.includes(String(e.id).toLowerCase())))}export function canNickByRank(e){return playerChatRanks(e).some(e=>e.nick)}export function nickRankNames(){return listChatRanks().filter(e=>e.nick).map(e=>e.name)}export function chatRankHud(e){return{chatrank:chatRankText(e)||"none"}}const R=[],y=new Map
export function onChatRanksChanged(e){"function"==typeof e&&R.push(e)}function v(e){return e.getTags().filter(h).map(e=>e.toLowerCase()).sort().join(",")}function C(e){s(e)||c(e)}function x(e){y.set(e.id,v(e)),C(e)
for(const n of R)try{n(e)}catch(e){t("social.chatranks.listener",e)}}function T(){for(const n of e.getAllPlayers()){const e=v(n),r=y.get(n.id)
void 0===r?y.set(n.id,e):r!==e&&x(n)}}function A(){for(const n of e.getAllPlayers())C(n)}const $={ok:!1,error:"Only admins can change chat ranks."}
export function giveChatRank(e,n,r){if(!r||!a(r))return $
const t=findChatRank(n)
return t?e.getTags().some(e=>g(t,e))?{ok:!1,error:`${e.name} already has ${t.name}.`}:e.addTag(rankTagOf(t))?(x(e),d("mod",r.name,`gave chat rank ${t.name} to ${e.name}`),e.id!==r.id&&o(e,`You now have the ${rankDisplay(t)}§7 chat rank.`),{ok:!0,rank:t}):{ok:!1,error:`The tag could not be added to ${e.name}.`}:{ok:!1,error:noSuchRank(n)}}export function takeChatRank(e,n,r){if(!r||!a(r))return $
const t=findChatRank(n)
if(!t)return{ok:!1,error:noSuchRank(n)}
const i=e.getTags().filter(e=>g(t,e))
if(!i.length)return{ok:!1,error:`${e.name} does not have ${t.name}.`}
for(const n of i)e.removeTag(n)
return x(e),d("mod",r.name,`took chat rank ${t.name} from ${e.name}`),e.id!==r.id&&o(e,`Your ${rankDisplay(t)}§7 chat rank was removed.`),{ok:!0,rank:t}}export function pendingFor(e){const n=f()[e]
return n?{n:n.n,add:[...n.add??[]],del:[...n.del??[]]}:void 0}export function queueChatRank(e,n,r,t,o){if(!o||!a(o))return $
const i=findChatRank(r)
if(!i)return{ok:!1,error:noSuchRank(r)}
const c=f(),s=c[e]??={n:String(n),add:[],del:[]}
return s.add=(s.add??[]).filter(e=>e!==i.id),s.del=(s.del??[]).filter(e=>e!==i.id),(t?s.add:s.del).push(i.id),l.save(),d("mod",o.name,`${t?"queued chat rank":"queued removal of chat rank"} ${i.name} for ${n} (offline)`),{ok:!0,rank:i}}export function cancelPending(e,n){if(!n||!a(n))return!1
const r=f()
return!!r[e]&&(delete r[e],l.save(),!0)}export function dropQueuedChatRanks(e){const n=f()
return!!n[e]&&(delete n[e],l.save(),!0)}export function clearChatRanks(e){const n=e.getTags().filter(h)
for(const r of n)e.removeTag(r)
return n.length&&x(e),n.length}export function cleanRankName(e){const n=String(e??"").replace(/§[\s\S]?/g,"").replace(/\s+/g," ").trim()
return n?n.length>16?{ok:!1,error:"Rank names are at most 16 characters."}:/^[A-Za-z0-9 _+!-]+$/.test(n)?/[A-Za-z0-9]/.test(n)?{ok:!0,value:n}:{ok:!1,error:"A rank name needs at least one letter or number."}:{ok:!1,error:"Rank names may use letters, numbers, spaces and _ + ! -"}:{ok:!1,error:"A rank needs a name."}}function w(e,n,r){const t=[p(e),n.toLowerCase()]
return u().some(e=>e.id!==r&&(t.includes(e.id.toLowerCase())||t.includes(p(e.name))))}function b(e,n){const r=String(e.color??n.color??"f").toLowerCase(),t=Math.floor(Number(e.priority??n.priority))
return{color:/^[0-9a-f]$/.test(r)?r:"f",bold:!!(e.bold??n.bold),priority:Number.isFinite(t)?Math.min(100,Math.max(0,t)):0,nick:!!(e.nick??n.nick)}}export function createChatRank(e,n){if(!n||!a(n))return $
const r=cleanRankName(e?.name)
if(!r.ok)return r
const t=r.value.replace(/[^A-Za-z0-9_]/g,"")
if(w(r.value,t,void 0))return{ok:!1,error:`There is already a rank called ${r.value}.`}
const o={id:t,name:r.value,...b(e,{priority:20})}
return u().push(o),l.save(),d("mod",n.name,`created chat rank ${o.name}`),A(),{ok:!0,rank:k(o)}}export function seedChatRank(e){const n=cleanRankName(e?.name),r=String(e?.id??"")
return!(!n.ok||!/^[A-Za-z0-9_]+$/.test(r)||w(n.value,r,void 0)||(u().push({id:r,name:n.value,...b(e,{priority:20})}),l.save(),A(),0))}export function updateChatRank(e,n,r){if(!r||!a(r))return $
const t=u(),o=t.findIndex(n=>n.id===e)
if(o<0)return{ok:!1,error:"That rank no longer exists."}
const i=void 0===n?.name?{ok:!0,value:t[o].name}:cleanRankName(n.name)
return i.ok?w(i.value,t[o].id,t[o].id)?{ok:!1,error:`There is already a rank called ${i.value}.`}:(t[o]={...t[o],name:i.value,...b(n??{},t[o])},l.save(),d("mod",r.name,`edited chat rank ${t[o].name}`),A(),{ok:!0,rank:k(t[o])}):i}export function deleteChatRank(n,r){if(!r||!a(r))return $
const t=u(),o=t.find(e=>e.id===n)
if(!o)return{ok:!1,error:"That rank no longer exists."}
const i=e.getAllPlayers().filter(e=>e.getTags().some(e=>g(o,e)))
l.data.list=t.filter(e=>e.id!==n)
for(const e of Object.values(f()))e.add=(e.add??[]).filter(e=>e!==n),e.del=(e.del??[]).filter(e=>e!==n)
l.save()
for(const e of i){for(const n of e.getTags().filter(e=>g(o,e)))e.removeTag(n)
x(e)}return d("mod",r.name,`deleted chat rank ${o.name}`),{ok:!0,rank:k(o),removedFrom:i.length}}i(e=>{const n=chatRankText(e)
return n?{before:`${n} `}:void 0},{first:!0})
export function initChatRanks(){l.data.seeded||(l.data.seeded=!0,l.save()),e.afterEvents.playerSpawn.subscribe(e=>{e.initialSpawn&&function(e){const n=f(),r=n[e.id]
if(!r)return
delete n[e.id],l.save()
const t=u()
for(const n of r.del??[]){const r=t.find(e=>e.id===n)
if(r)for(const n of e.getTags().filter(e=>g(r,e)))e.removeTag(n)}for(const n of r.add??[]){const r=t.find(e=>e.id===n)
r&&!e.getTags().some(e=>g(r,e))&&e.addTag(rankTagOf(r))}x(e)
const a=playerChatRanks(e)
o(e,`Your chat ranks were changed while you were away: ${a.length?a.map(rankDisplay).join(" "):"§7none"}§7.`)}(e.player)}),e.afterEvents.playerLeave.subscribe(e=>y.delete(e.playerId)),r(40,"social.chatranks",T)}