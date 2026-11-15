import{GameMode as e,system as t,world as o}from"@minecraft/server"
import{loadJSON as r}from"../core/db.js"
import{warnThrottled as i}from"../core/events.js"
import{settings as n}from"../core/settings.js"
import{opt as a}from"../staff/config.js"
import{addLog as s}from"../staff/logs.js"
import{checkCfg as c,exempt as f,isChecked as m,isExempt as d}from"./core.js"
import{tellStaff as l}from"./core_log.js"
import{inAnyFamily as p}from"./items_families.js"
import{clearCreativePass as u,hasCreativePass as v,keepItems as g,keptItems as y}from"./items_permit.js"
import{carriedItems as h,isIllegalId as w}from"./items_scan.js"
export const CREATIVE="items.creative"
export const CREATIVE_REPEAT=1200
const M=new Map,C=new Map
export function creativeAllowed(e,t=c(CREATIVE)){return!!v(e)||!(!t.builders||!e.hasTag(String(n().builderTag)))||!!t.staff&&e.hasTag(String(a("modTag")))}function E(e){return creativeAllowed(e)||!m(e,CREATIVE)}function A(e,t){try{e.sendMessage(`§c[AC]§r §7${t}`)}catch{}}function x(e,o){const r=t.currentTick,n=C.get(e.id)
if(void 0!==n&&r-n<200)return
C.set(e.id,r)
const a=String(e.name)
l(`§e[AC]§r ${a} §7${o}`),t.run(()=>{try{s("ac",a,`Creative Lock: ${e=o,String(e).replace(/§./g,"")}`)}catch(e){i("ac.items.creative.log",e)}var e})}const S=e=>String(e).toLowerCase()
export function onModeBefore(o){if(o.toGameMode!==e.Creative)return
const r=o.player
!m(r,CREATIVE)||d(r,"all")||creativeAllowed(r)||(M.set(r.id,t.currentTick),"block"===c(CREATIVE).action?(o.cancel=!0,x(r,`was put in creative - kept in ${S(o.fromGameMode)}. Staff > Game Mode allows it.`),t.run(()=>A(r,"Creative mode is locked for players."))):x(r,"was put in creative without a pass. Staff > Game Mode gives one."))}export function onModeAfter(t){const o=t.toGameMode
if(o!==e.Survival&&o!==e.Adventure)return
const r=t.player,i=t.fromGameMode
i!==e.Creative&&i!==e.Spectator||!E(r)||function(e,t){const o=t.map(e=>e.typeId).filter(T)
o.length&&g(e,o)}(r,h(r)),u(r)}const T=e=>p(e)||w(e)
export function noteCreativeItem(t,o){o&&T(o.typeId)&&t.getGameMode()===e.Creative&&!y(t).has(o.typeId)&&E(t)&&g(t,[o.typeId])}export function landSafely(e){try{if(e.isOnGround)return!1
const t=e.dimension,i=e.location,n=function(e,t){const o=e.heightRange,r=Math.floor(t.x),i=Math.floor(t.z)
for(let n=Math.min(Math.floor(t.y),o.max-1);n>=o.min;n--){const t=e.getBlock({x:r,y:n,z:i})
if(!t)return
if(!t.isAir)return t.typeId.includes("lava")?void 0:n+1}}(t,i)
return!(void 0!==n&&i.y-n<=3||(f(e,"move",100),void 0!==n?e.teleport({x:i.x,y:n,z:i.z},{dimension:t}):function(e){const t=r("warps",void 0)?.spawn
if(t?.pos&&"string"==typeof t.dim)return void e.teleport(t.pos,{dimension:o.getDimension(t.dim),rotation:t.rot})
const i=e.getSpawnPoint()
if(i)return void e.teleport({x:i.x+.5,y:i.y,z:i.z+.5},{dimension:i.dimension})
const n=o.getDimension("minecraft:overworld"),a={...o.getDefaultSpawnLocation()},s=n.heightRange
a.y=Math.min(Math.max(a.y,s.min+1),s.max-1),e.teleport(a,{dimension:n})}(e),e.addEffect("slow_falling",100,{amplifier:0,showParticles:!1}),e.addEffect("resistance",100,{amplifier:4,showParticles:!1}),0))}catch(e){return i("ac.items.creative.land",e),!1}}export function checkCreativeStay(o){if(o.getGameMode()!==e.Creative||!m(o,CREATIVE)||d(o,"all"))return!1
const r=c(CREATIVE)
if(creativeAllowed(o,r))return!1
const i=t.currentTick,n=M.get(o.id)
if("block"!==r.action)return void 0!==n&&i-n<1200||(M.set(o.id,i),x(o,"is in creative without a pass. Staff > Game Mode gives one.")),!1
M.set(o.id,i)
const a="adventure"===r.sendTo?e.Adventure:e.Survival
return landSafely(o),o.setGameMode(a),x(o,`was in creative - sent back to ${S(a)}. Staff > Game Mode allows it.`),A(o,`Creative mode is locked for players - you are back in ${S(a)}.`),!0}export function forgetCreative(e){M.delete(e),C.delete(e)}