import{EquipmentSlot as e,system as t,world as n}from"@minecraft/server"
import{deleteKey as o,loadJSON as r,saveJSON as a,Store as s}from"../core/db.js"
import{every as i,safe as c,warnThrottled as d}from"../core/events.js"
import{LOCK_ITEM as l}from"../echest/ids.js"
import{now as f,onCommand as p,sendEvent as m}from"./bridge.js"
import{NEVER_JOINED as u,resolveTarget as h}from"./deliver.js"
import{asciiJson as v}from"./frames.js"
import{cap as g,MAX_EVENT as y,plain as E}from"./protocol.js"
export const SNAP_MAX=300
export const SNAP_EVERY_TICKS=6e3
export const STALE_MS=18e4
export const EVENT_BUDGET=y-400
export const NAME_CAP=40
export const NOTE_CAP=120
export const ENCH_MAX=8
export const INV_SLOTS=36
export const EC_NOTE_NONE="the ender chest can't be read on this server"
export const EC_NOTE_SIZE="left out: the inventory was too big to send whole"
const N=[["head",e.Head],["chest",e.Chest],["legs",e.Legs],["feet",e.Feet],["offhand",e.Offhand]],b=new Map(N.map(([e,t])=>[t,e])),x=new s("discord_invsnaps",()=>({ids:{}})),S=new Map,w=new Map
let O=!1,_=()=>{},q=()=>{}
const A=e=>({ok:!0,status:"done",detail:e}),C=e=>({ok:!1,status:"failed",detail:e}),I=e=>String(e??"").replace(/^minecraft:/,""),P=e=>`invsnap_${e}`
export function itemOf(e,t){if(!e)return
const n={s:t,t:I(e.typeId)}
if(e.typeId===l)return n
e.amount>1&&(n.n=e.amount)
const o=g(E(e.nameTag??""),40)
o&&(n.nm=o)
const r=function(e){try{const t=_(e)
return t&&"object"==typeof t?t:void 0}catch{return}}(e),a=Object.entries(r?.levels??{}).filter(([,e])=>Number.isInteger(e)&&e>0),s=function(e){try{return(e.getComponent("minecraft:enchantable")?.getEnchantments()??[]).map(e=>[I(e.type?.id),e.level]).filter(([e,t])=>e&&Number.isInteger(t)&&t>0)}catch{return[]}}(e).filter(([e])=>e!==r?.glint&&!a.some(([t])=>t===e))
s.length&&(n.e=s.slice(0,8)),a.length&&(n.sg=a.slice(0,8))
try{const t=e.getComponent("minecraft:durability")
t&&t.damage>0&&t.maxDurability>0&&(n.d=[t.damage,t.maxDurability])}catch{}return n}function $(e,t){const n=[]
for(let o=0;o<Math.min(e.size,t);o++){const t=itemOf(e.getItem(o),o)
t&&n.push(t)}return n}export function readPlayer(e){const t=e.getComponent("minecraft:inventory")?.container,n={inv:t?$(t,36):[],eq:[]},o=e.getComponent("minecraft:equippable")
for(const[e,t]of N){let r
try{r=o?.getEquipment(t)}catch{r=void 0}const a=itemOf(r,e)
a&&n.eq.push(a)}const r=function(e){try{const t=e.getComponent("minecraft:ender_inventory")?.container
return t&&!1!==t.isValid?t:void 0}catch{return}}(e)
return r?n.ec=$(r,27):n.ecNote=EC_NOTE_NONE,n}function j(e){const{nm:t,e:n,sg:o,...r}=e
return(n?.length||o?.length||e.g)&&(r.g=1),r}const M=[e=>e,function(e){const t={...e}
return t.nm&&(t.nm=g(t.nm,16)),t.e&&(t.e=t.e.slice(0,3)),t.sg&&(t.sg=t.sg.slice(0,3)),t},j]
export function fitPayload(e,t,n=EVENT_BUDGET){const o=e=>v(e).length
for(const[r,a]of M.entries()){const s={...t,inv:e.inv.map(a),eq:e.eq.map(a)}
if(e.ec&&(s.ec=e.ec.map(a)),e.ecNote&&(s.ecNote=e.ecNote),r&&(s.trim=r),o(s)<=n)return s}const r={...t,inv:e.inv.map(j),eq:e.eq.map(j),ecNote:e.ec?EC_NOTE_SIZE:e.ecNote,trim:3}
for(;o(r)>n&&r.inv.length;)r.inv.pop(),r.cut=(r.cut??0)+1
return r}const T=e=>e.inv.length+e.eq.length+(e.ec?.length??0)
export function saveSnapshot(e,t,n,{at:r=f(),force:s=!1}={}){const i=fitPayload(n,{name:g(E(t),32),at:r}),c=JSON.stringify([i.name,i.inv,i.eq,i.ec??null])
if(!s&&w.get(e)===c&&x.data.ids?.[e])return!1
try{a(P(e),i)}catch(e){return d("discord.invsnap.save",e),!1}w.set(e,c)
const l=x.data.ids??={}
return l[e]=[r,i.name],function(e){const t=Object.entries(e)
if(!(t.length<=300)){t.sort((e,t)=>e[1][0]-t[1][0])
for(const[n]of t.slice(0,t.length-300)){delete e[n],w.delete(n)
try{o(P(n))}catch(e){d("discord.invsnap.prune",e)}}}}(l),x.save(),!0}export function loadSnapshot(e){if(!e)return
const t=S.get(e)
if(t)return{...fitPayload(t.snap,{name:t.name,at:t.at})}
if(!x.data.ids?.[e])return
const n=r(P(e),void 0)
return n&&Array.isArray(n.inv)&&Array.isArray(n.eq)?n:void 0}export function snapshotIdByName(e){const t=String(e??"").toLowerCase()
for(const[e,[,n]]of Object.entries(x.data.ids??{}))if(String(n).toLowerCase()===t)return e}export function snapshotCount(){return Object.keys(x.data.ids??{}).length+[...S.keys()].filter(e=>!x.data.ids?.[e]).length}export function flushUnsaved(){for(const[e,t]of S)saveSnapshot(e,t.name,t.snap,{at:t.at,force:!0})
S.clear()}function k(e){const n=e.player
S.set(n.id,{name:n.name,at:f(),snap:readPlayer(n)}),O||(O=!0,t.run(()=>{O=!1,flushUnsaved()}))}export function snapshotOnline(){let e=0
for(const t of n.getAllPlayers())try{saveSnapshot(t.id,t.name,readPlayer(t))&&e++}catch(e){d("discord.invsnap.online",e)}return e}function D(){try{flushUnsaved()
for(const e of n.getAllPlayers())saveSnapshot(e.id,e.name,readPlayer(e),{force:!0})
x.flush()}catch(e){console.warn(`[SkyGen] inventory snapshots at shutdown: ${e}`)}}export function leaveOutDropped(e,t){let n
try{n=q(e)}catch{n=void 0}if(!n)return
const o=new Set(Array.isArray(n.slots)?n.slots:[]),r=new Set((Array.isArray(n.equip)?n.equip:[]).map(e=>b.get(e)??e)),a=t.inv.length+t.eq.length
t.inv=t.inv.filter(e=>!o.has(e.s)),t.eq=t.eq.filter(e=>!r.has(e.s))
const s=a-t.inv.length-t.eq.length
return s?g(`Combat logged: ${s} stack${1===s?" was":"s were"} dropped where they left (gone from this inventory when they rejoin)`,120):void 0}export function handleInvsee(e){if("number"==typeof e.at&&f()-e.at>18e4)return C("not answered: the request is over 3 minutes old (the server was not connected) - ask again")
const t=h(e.target)
if(t.player){const n=fitPayload(readPlayer(t.player),{cmdId:e.id,name:t.player.name,pid:t.player.id,live:!0,taken:f()})
return m("inv.data",n),A(`sent ${t.player.name}'s inventory (online, ${T(n)} stacks)`)}const n=t.id??snapshotIdByName(t.name),o=loadSnapshot(n)
if(!o)return t.known||n?C(`${t.name} is offline and no inventory was saved for them yet - it is saved whenever a player leaves the game`):C(`${t.name} ${u}`)
const{at:r,name:a,trim:s,cut:i,...c}=o,d=leaveOutDropped(n,c),l=fitPayload(c,{cmdId:e.id,name:a||t.name,pid:n,live:!1,taken:r,...d?{note:d}:{}})
return s&&(l.trim=Math.max(l.trim??0,s)),i&&(l.cut=(l.cut??0)+i),m("inv.data",l),A(`sent ${l.name}'s last saved inventory (offline, saved ${function(e){const t=Math.max(0,Math.round((f()-e)/6e4))
return t<60?`${t} min ago`:t<2880?`${Math.round(t/60)} h ago`:`${Math.round(t/1440)} days ago`}(r)}, ${T(l)} stacks${d?", combat-log drop left out":""})`)}p("inv.see",handleInvsee)
let L=!1
export function initInvsee(){L||(L=!0,import("../sgenchant/item.js").then(e=>{"function"==typeof e.readSg&&(_=e.readSg)}).catch(()=>{}),import("../world/combatlog.js").then(e=>{"function"==typeof e.pendingDrop&&(q=e.pendingDrop)}).catch(()=>{}),n.beforeEvents.playerLeave.subscribe(c("discord.invsnap.leave",k)),t.beforeEvents.shutdown.subscribe(D),i(6e3,"discord.invsnap",snapshotOnline))}