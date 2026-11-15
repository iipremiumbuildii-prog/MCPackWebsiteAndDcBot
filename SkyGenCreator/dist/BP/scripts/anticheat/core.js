import{GameMode as e,system as t,world as n}from"@minecraft/server"
import{Store as o}from"../core/db.js"
import{every as r,warnThrottled as s}from"../core/events.js"
import{isAdmin as c}from"../core/perm.js"
import{notifyFlag as i,recordFlag as a,startRecorder as f}from"./core_log.js"
import{punishLater as u}from"./core_punish.js"
export{clearFlags,flagsOf,recentFlags}from"./core_log.js"
export const GROUPS=["combat","movement","blocks","items","chat"]
export const GROUP_NAMES={combat:"Combat",movement:"Movement",blocks:"Blocks",items:"Items",chat:"Chat"}
export const ACTIONS=["block","alert"]
export const PUNISHES=["none","kick","ban"]
export const EXEMPT_KINDS=["move","combat","blocks","all"]
export const BYPASS_TAG="ac:bypass"
export const NAME_MAX=18
export const DECAY_TICKS=600
const l={combat:"combat",movement:"move",blocks:"blocks"}
export const BASE_DEFAULTS={on:!0,action:"alert",punish:"none",punishAt:20,banMinutes:30,decay:1}
export const BASE_LIMITS={punishAt:[1,200],banMinutes:[1,10080],decay:[0,10]}
export const GLOBAL_DEFAULTS={enabled:!0,exemptAdmins:!0,alerts:!0,alertCooldownSec:5,logFlags:!0}
export const GLOBAL_LIMITS={alertCooldownSec:[0,60]}
const p=new o("anticheat_cfg",()=>({g:{},c:{},off:{},t:{}})),d=new Map,m=new Map
let g,v=!1
const h=new Map
function x(){const e=p.data
return e.g??={},e.c??={},e.off??={},e.t??={},e}function y(e){return"string"==typeof e?e:e?.id}function b(e){const t=y(e)
let n=h.get(t)
return n||(n={vl:new Map,ex:{}},h.set(t,n)),n}const A=e=>Math.round(10*e)/10
function S(e,t){console.warn(`[SkyGen] anti-cheat check "${e}": ${t}`)}export function registerCheck(e){const t=e?.id
if("string"!=typeof t||!t)return S("?","registerCheck needs an id - skipped")
if(d.has(t))return S(t,"registered twice - the second one is skipped")
if(!GROUPS.includes(e.group))return S(t,`group must be one of ${GROUPS.join(", ")} - skipped`)
let n=String(e.name??"")||t
n.length>18&&(S(t,`name "${n}" is longer than 18 characters - cut`),n=n.slice(0,18))
const o={...BASE_DEFAULTS,...e.defaults??{}}
ACTIONS.includes(o.action)||(S(t,`action "${o.action}" must be block or alert - alert used`),o.action="alert"),"none"!==o.punish&&(S(t,'punish must default to "none" (admins opt in) - none used'),o.punish="none")
const r=[]
for(const n of(e.settings??[]).filter(Boolean))n.key in o?["toggle","slider","dropdown"].includes(n.type)?r.push({...n}):S(t,`setting "${n.key}" has type "${n.type}" - left out`):S(t,`setting "${n.key}" has no default - left out`)
const s={id:t,name:n,group:e.group,about:String(e.about??""),defaults:o,settings:r,init:e.init,checksCreative:!0===e.checksCreative,screens:Array.isArray(e.screens)?e.screens:void 0,noVl:!0===e.noVl}
return d.set(e.id,s),m.delete(e.id),v&&M(s),s}export function listChecks(e){const t=[...d.values()]
return e?t.filter(t=>t.group===e):t}export function getCheck(e){return d.get(e)}function k(e,[t,n]){return Math.min(n,Math.max(t,e))}function L(e,t,n){const o=e.defaults[t]
if("action"===t)return ACTIONS.includes(n)?n:void 0
if("punish"===t)return PUNISHES.includes(n)?n:void 0
const r=e.settings.find(e=>e.key===t)
if("boolean"==typeof o)return"boolean"==typeof n?n:void 0
if("number"==typeof o){const e=Number(n)
if(!Number.isFinite(e))return
return BASE_LIMITS[t]?k(e,BASE_LIMITS[t]):"slider"===r?.type&&Number.isFinite(r.min)&&Number.isFinite(r.max)?k(e,[r.min,r.max]):e}if("string"==typeof o){if("string"!=typeof n)return
return"dropdown"===r?.type&&Array.isArray(r.options)?r.options.map(e=>"object"==typeof e?e.value:e).includes(n)?n:void 0:n}return Array.isArray(o)?Array.isArray(n)?n.slice():void 0:n}export function checkCfg(e){const t=m.get(e)
if(t)return t
const n=d.get(e)
if(!n)return{...BASE_DEFAULTS,on:!1}
const o=x().c[e]??{},r={...n.defaults}
for(const[e,t]of Object.entries(o)){if(!(e in n.defaults))continue
const o=L(n,e,t)
void 0!==o&&(r[e]=o)}return m.set(e,r),r}export function setCheckCfg(e,t){const n=d.get(e)
if(!n)return
const o=x(),r={...o.c[e]??{}}
for(const[e,o]of Object.entries(t??{})){if(!(e in n.defaults))continue
const t=L(n,e,o)
void 0!==t&&(JSON.stringify(t)===JSON.stringify(n.defaults[e])?delete r[e]:r[e]=t)}return Object.keys(r).length?o.c[e]=r:delete o.c[e],p.save(),m.delete(e),checkCfg(e)}export function resetCheckCfg(e){const t=x()
e?delete t.c[e]:t.c={},p.save(),e?m.delete(e):m.clear()}export function acCfg(){if(g)return g
const e=x().g,t={...GLOBAL_DEFAULTS}
for(const[n,o]of Object.entries(e))n in GLOBAL_DEFAULTS&&typeof o==typeof GLOBAL_DEFAULTS[n]&&(t[n]=GLOBAL_LIMITS[n]?k(o,GLOBAL_LIMITS[n]):o)
return g=t,t}export function setAcCfg(e){const t=x()
for(const[n,o]of Object.entries(e??{}))n in GLOBAL_DEFAULTS&&typeof o==typeof GLOBAL_DEFAULTS[n]&&("number"!=typeof o||Number.isFinite(o))&&(t.g[n]=GLOBAL_LIMITS[n]?k(o,GLOBAL_LIMITS[n]):o)
return p.save(),g=void 0,acCfg()}export function alertsOn(e){return!x().off[y(e)]}export function setAlertsOn(e,t){const n=x()
t?delete n.off[y(e)]:n.off[y(e)]=1,p.save()}export function testerMode(e){return!!x().t[y(e)]}export function setTesterMode(e,t){const n=x()
t?n.t[y(e)]=1:delete n.t[y(e)],p.save()}export function bypassReason(t,n){if(t.hasTag(BYPASS_TAG))return"bypass tag"
if(!n?.checksCreative){const n=t.getGameMode()
if(n===e.Creative||n===e.Spectator)return"creative"}return acCfg().exemptAdmins&&c(t)&&!testerMode(t)?"admin":""}export function isChecked(e,t){try{if(!e?.isValid||!acCfg().enabled)return!1
const n=void 0===t?void 0:d.get(t)
return!!(void 0===t||n&&checkCfg(t).on)&&""===bypassReason(e,n)}catch(e){return s("ac.isChecked",e),!1}}export function exempt(e,n="move",o=40){if(!e||!EXEMPT_KINDS.includes(n))return
const r=b(e),s=t.currentTick+Math.max(0,Math.floor(Number(o)||0));(r.ex[n]??0)<s&&(r.ex[n]=s)}export function isExempt(e,n="all"){const o=h.get(y(e))
if(!o)return!1
const r=t.currentTick
return(o.ex.all??0)>r||"all"!==n&&(o.ex[n]??0)>r}export function vlOf(e,t){const n=h.get(y(e))
return void 0!==t?n?.vl.get(t)??0:Object.fromEntries(n?[...n.vl.entries()]:[])}export function resetVl(e,t){const n=h.get(y(e))
n&&(void 0===t?n.vl.clear():n.vl.delete(t))}function C(){const e=t.currentTick
for(const[t,n]of h){for(const[e,t]of n.vl){const o=A(t-Math.max(0,Number(checkCfg(e).decay)||0))
o<=0?n.vl.delete(e):n.vl.set(e,o)}n.vl.size||Object.values(n.ex).some(t=>t>e)||h.delete(t)}}export function flag(e,t,n="",o=1){try{const r=d.get(t)
if(!r||!isChecked(e,t))return!1
if(isExempt(e,l[r.group]??"all"))return!1
const s=checkCfg(t),c=b(e),f=r.noVl?0:Math.max(0,Number(o)||0),p=A((c.vl.get(t)??0)+f)
r.noVl||c.vl.set(t,p)
const m=String(n??"").replace(/§[\s\S]?/g,"").replace(/[\r\n]+/g," ").slice(0,60)
return a(e,r,m,p)&&i(e,r,m,p),!r.noVl&&"none"!==s.punish&&p>=s.punishAt&&u(e,r),"block"===s.action}catch(e){return s(`ac.flag ${t}`,e),!1}}function M(e){if("function"==typeof e.init)try{e.init()}catch(t){console.warn(`[SkyGen] anti-cheat check "${e.id}" failed to start: ${t}\n${t?.stack??""}`)}}export function startAntiCheat(){if(!v){v=!0,x(),f(),r(600,"ac.decay",C),n.afterEvents.playerSpawn.subscribe(e=>exempt(e.player,"move",60)),n.afterEvents.playerDimensionChange.subscribe(e=>exempt(e.player,"move",60)),n.afterEvents.playerLeave.subscribe(e=>{const t=h.get(e.playerId)
t&&!t.vl.size?h.delete(e.playerId):t&&(t.ex={})})
for(const e of d.values())M(e)}}export function resetAllVl(){for(const e of h.values())e.vl.clear()}export function resetRuntime(){h.clear()}export function forgetPlayer(e){h.delete(e)
const t=x()
delete t.off[e],delete t.t[e],p.save()}