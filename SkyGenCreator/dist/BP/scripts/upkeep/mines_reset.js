import{BlockVolume as e,system as t,world as n}from"@minecraft/server"
import{acExempt as r}from"../anticheat/movement_exempt.js"
import{every as o,warnThrottled as i}from"../core/events.js"
import{duration as s}from"../core/util.js"
import{suspendHud as c}from"../hud/hud.js"
import{ensureHologram as a}from"./mines_hologram.js"
import{fromStoredPattern as m,listMines as f,sampleMinedPercent as u,saveMines as l}from"./mines_store.js"
import{broadcast as d,now as p}from"./util.js"
export const DEFAULT_BUDGET=4e3
const x=32,h=new Map,y=new Map
function v(e){let t=y.get(e)
return t||(t={warned:!1,forceAt:void 0,nextPercentCheck:0},y.set(e,t)),t}export function isResetting(e){return h.has(e)}export function jobProgress(e){const t=h.get(e)
return t?{changed:t.changed,since:t.since}:void 0}export function cancelReset(e){const t=h.get(e)
return!!t&&(t.canceled=!0,!0)}export function startReset(n,r,o={}){if(h.has(n.name))return!1
const s=m(n.pattern),c={changed:0,since:0,canceled:!1}
h.set(n.name,c)
const a=o.budget??4e3
try{t.runJob(function*(){try{yield*function*(t,n,r,o,s,c){if(o.single)for(let a=n.x;a<=r.x;a+=x)for(let m=n.y;m<=r.y;m+=x)for(let f=n.z;f<=r.z;f+=x){if(s.canceled)return
const n={x:a,y:m,z:f},u={x:Math.min(a+x-1,r.x),y:Math.min(m+x-1,r.y),z:Math.min(f+x-1,r.z)},l=(u.x-n.x+1)*(u.y-n.y+1)*(u.z-n.z+1)
try{t.fillBlocks(new e(n,u),o.single,{ignoreChunkBoundErrors:!0}),s.changed+=l}catch(e){i("upkeep.mines.fill",e)}s.since+=l,s.since>=c&&(s.since=0,yield)}else for(let e=n.x;e<=r.x;e++)for(let a=n.y;a<=r.y;a++)for(let m=n.z;m<=r.z;m++){if(s.canceled)return
try{const n=t.getBlock({x:e,y:a,z:m})
n&&(n.setPermutation(o.pick()),s.changed++)}catch(e){i("upkeep.mines.paint",e)}s.since++,s.since>=c&&(s.since=0,yield)}}(r,n.min,n.max,s,c,a)}finally{h.delete(n.name),o.onDone?.(c)}}())}catch(e){return h.delete(n.name),i("upkeep.mines.startReset",e),!1}return!0}function g(e,t){return n.getAllPlayers().filter(n=>{return n.dimension.id===e.id&&(r=n.location,o=t.min,i=t.max,r.x>=o.x&&r.x<=i.x+1&&r.y>=o.y&&r.y<=i.y+1&&r.z>=o.z&&r.z<=i.z+1)
var r,o,i})}export function requestReset(e){const t=v(e.name)
t.forceAt=p()+1e4,t.warned=!1}function k(e,t){return`§f${e.name}\n${t}`}function A(e,t){if(h.has(e.name))return
let o
try{o=n.getDimension(e.dim)}catch(t){return void i(`upkeep.mines.dim.${e.name}`,t)}const m=v(e.name)
if(e.paused&&void 0===m.forceAt)return void a(e,o,k(e,"§7paused"))
if(e.resetPercent>0&&void 0===m.forceAt&&t>=m.nextPercentCheck){let n
m.nextPercentCheck=t+15e3
try{n=u(o,e.min,e.max,150)}catch(t){i(`upkeep.mines.sample.${e.name}`,t)}void 0!==n&&n>=e.resetPercent&&requestReset(e)}let f
if(e.resetMinutes>0&&void 0===e.nextResetAt&&void 0===m.forceAt&&(e.nextResetAt=t+6e4*e.resetMinutes,l()),void 0!==m.forceAt)f=m.forceAt
else{if(!(e.resetMinutes>0&&void 0!==e.nextResetAt))return void a(e,o,k(e,"§7manual reset only"))
f=e.nextResetAt}const p=Math.ceil((f-t)/1e3)
if(p>10)return m.warned=!1,void a(e,o,k(e,`§7resets in §f${s(p)}`))
const x=Math.max(0,p)
m.warned||(m.warned=!0,function(e,t,n){d(n)
for(const r of g(e,t))try{c(r,25),r.onScreenDisplay.setActionBar(n)}catch(e){i("upkeep.mines.actionbar",e)}}(o,e,`§e"${e.name}" resets in ${x}s! Get clear or you will be moved to the safe spot.`)),a(e,o,k(e,`§cresetting in §e${x}s`)),p>0||(function(e,t){if(t.safe)for(const n of g(e,t))try{r(n,"move",20),n.teleport(t.safe,{dimension:e})}catch(e){i("upkeep.mines.teleport",e)}else i(`upkeep.mines.nosafe.${t.name}`,new Error(`mine "${t.name}" has no safe spot set - players inside will not be moved`))}(o,e),m.warned=!1,m.forceAt=void 0,e.nextResetAt=e.resetMinutes>0?t+6e4*e.resetMinutes:void 0,l(),startReset(e,o,{onDone:()=>d(`§7"${e.name}" has been reset.`)}))}o(20,"upkeep.mines.clock",()=>{const e=f()
if(!e.length)return
const t=p()
for(const n of e)try{A(n,t)}catch(e){i(`upkeep.mines.tick.${n.name}`,e)}})
export function forgetRuntime(e){y.delete(e)}