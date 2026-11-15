import{Store as e}from"../core/db.js"
import{clamp as t}from"../core/util.js"
export const PULSE_DUST="sg:pulse_dust"
export const PULSE_PRICE=2500
export const PERCENT_DEFAULT={percent:1,cap:25e4,min:500}
export const HILL_DEFAULTS={captureSeconds:10,payoutSeconds:60,mustStay:!0}
export const HILL_LIMITS={capture:[3,120],payout:[10,600]}
export const KOTH_DEFAULTS={mode:"always",eventMinutes:30,idleSeconds:90,teamPaidMax:3,announce:!0}
export const AFK_DEFAULTS={intervalSeconds:300,perLevel:.5,maxMult:5,dailyCap:0}
export function defaultHillRewards(){return[{type:"balancepercent",...PERCENT_DEFAULT},{type:"item",item:{typeId:PULSE_DUST,amount:1}}]}export function defaultAfkRewards(){return[{type:"money",amount:1e3}]}export function defaultTiers(){return[{level:1,rewards:[]},{level:3,rewards:[]},{level:5,rewards:[]}]}const n=new e("koth",()=>({hills:[],afkZones:[],cfg:{},afk:{},event:void 0,seq:0}))
function r(){const e=n.data
return Array.isArray(e.hills)||(e.hills=[]),Array.isArray(e.afkZones)||(e.afkZones=[]),e.cfg&&"object"==typeof e.cfg||(e.cfg={}),e.afk&&"object"==typeof e.afk||(e.afk={}),e}export function save(){n.save()}export function nextId(e){const t=r()
return t.seq=(Number(t.seq)||0)+1,`${e}${t.seq}`}export function secs(e,n,r,o){const a=Math.floor(Number(e))
return Number.isFinite(a)?t(a,r,o):n}export function listHills(){return r().hills}export function getHill(e){return r().hills.find(t=>t.id===e)}export function findHillByName(e){const t=String(e??"").toLowerCase()
return r().hills.find(e=>e.name.toLowerCase()===t)}export function captureSecondsOf(e){return secs(e.captureSeconds,HILL_DEFAULTS.captureSeconds,HILL_LIMITS.capture[0],HILL_LIMITS.capture[1])}export function payoutSecondsOf(e){return secs(e.payoutSeconds,HILL_DEFAULTS.payoutSeconds,HILL_LIMITS.payout[0],HILL_LIMITS.payout[1])}export function addHill(e){const t={id:nextId("h"),...HILL_DEFAULTS,rewards:defaultHillRewards(),holder:void 0,...e}
return r().hills.push(t),save(),t}export function removeHill(e){const t=r().hills,n=t.findIndex(t=>t.id===e)
if(n<0)return
const[o]=t.splice(n,1)
return save(),o}export function listAfkZones(){return r().afkZones}export function getAfkZone(e){return r().afkZones.find(t=>t.id===e)}export function findAfkZoneByName(e){const t=String(e??"").toLowerCase()
return r().afkZones.find(e=>e.name.toLowerCase()===t)}export function addAfkZone(e){const t={id:nextId("a"),...e}
return r().afkZones.push(t),save(),t}export function removeAfkZone(e){const t=r().afkZones,n=t.findIndex(t=>t.id===e)
if(n<0)return
const[o]=t.splice(n,1)
return save(),o}export function kothCfg(){return{...KOTH_DEFAULTS,...r().cfg}}export function setKothCfg(e){Object.assign(r().cfg,e),save()}export function afkCfg(){const e=r().afk
return{...AFK_DEFAULTS,...e,rewards:Array.isArray(e.rewards)?e.rewards:defaultAfkRewards(),tiers:(t=e.tiers,Array.isArray(t)&&t.length?t.map(e=>({level:secs(e?.level,1,1,1e3),rewards:Array.isArray(e?.rewards)?e.rewards:[]})):defaultTiers())}
var t}export function setAfkCfg(e){Object.assign(r().afk,e),save()}export function getEvent(){const e=r().event
return e&&"number"==typeof e.ends?e:void 0}export function setEvent(e){r().event=e,save()}export function inBox(e,t,n){return e.dim===t&&n.x>=e.min.x&&n.x<=e.max.x&&n.y>=e.min.y&&n.y<=e.max.y&&n.z>=e.min.z&&n.z<=e.max.z}function o(e,t){return e.dim===t.dim&&e.min.x<=t.max.x&&e.max.x>=t.min.x&&e.min.y<=t.max.y&&e.max.y>=t.min.y&&e.min.z<=t.max.z&&e.max.z>=t.min.z}export function overlapName(e){for(const t of r().hills)if(o(t,e))return`the hill "${t.name}"`
for(const t of r().afkZones)if(o(t,e))return`the AFK zone "${t.name}"`}export function boxCentre(e){return{x:Math.floor((e.min.x+e.max.x)/2),y:e.min.y,z:Math.floor((e.min.z+e.max.z)/2)}}export function clock(e){const t=Math.max(0,Math.floor(Number(e)||0))
return`${Math.floor(t/60)}:${String(t%60).padStart(2,"0")}`}