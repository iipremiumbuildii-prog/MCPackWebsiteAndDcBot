import{system as t}from"@minecraft/server"
import{every as o,safe as n,warnThrottled as r}from"../core/events.js"
import{err as e,info as i}from"../core/ui.js"
import{combatSecondsLeft as a,inCombat as u}from"../world/combat.js"
import{inDuel as l}from"../pvp/duels.js"
import{workBox as s}from"./cells.js"
import{goToPlot as c}from"./claim.js"
import{holdLoaded as p}from"./forceload.js"
import{slotLoaded as f}from"./jobs.js"
import{plotKeyOf as d}from"./keys.js"
import{slotOf as m}from"./plots.js"
export const POLL=5
export const LOAD_TICKS=200
export const HOLD_AFTER=40
const y="Your plot moved or changed on the way, so nothing was done. Try again.",h=new Map
let g,x=()=>!1
export function setFightCheck(t){x="function"==typeof t?t:()=>!1}function v(t,o){try{if(t.dimension.id!==o.dim)return!1
const n=s(o),r=t.location
return r.x>=n.min.x&&r.x<n.max.x+1&&r.z>=n.min.z&&r.z<n.max.z+1}catch{return!1}}export function tripOf(t){return h.get(t)}export function onTheWay(t){return!!h.has(t.id)&&(e(t,"You are already being taken to your plot - wait for it."),!0)}function w(t){h.get(t.player.id)===t&&h.delete(t.player.id)}function j(t){return d(t.player.id)!==t.key||m(t.key)?.id!==t.slotId}function k(o){const n=t.currentTick
o.phase="load",o.until=n+200,o.holdAt=n+40}function T(n,r,e,i){const a={player:n,again:r,key:e,slotId:i.id,phase:"tp",until:t.currentTick+700,holdAt:void 0}
return h.set(n.id,a),g??=o(5,"plots.nearplot",Y),a}export function goLoad(t,o,n,s){if(!o?.far)return!1
const p=d(t.id),f=m(p)
if(!f)return!1
if(onTheWay(t))return!0
if(v(t,f))return k(T(t,s,p,f)),i(t,`Your plot is still loading - waiting for it, to ${n} it...`),!0
const g=`Your plot is too far away to ${n} from here`
if(u(t))return e(t,`${g}, and you are in combat - wait §f${a(t)}s§c, then try again.`),!0
if(l(t))return e(t,`${g}. Leave the duel first.`),!0
if(function(t){try{return!!x(t)}catch(t){return r("plots.nearplot.fight",t),!1}}(t))return e(t,`${g}. Leave the boss arena first.`),!0
const Y=T(t,s,p,f)
i(t,`${g}. Teleporting you to your plot to load it...`)
try{c(t,f,void 0,{anyCombat:!0,still:()=>h.get(t.id)===Y&&t.isValid&&function(t){try{const o=t.getComponent("minecraft:health")
return!o||o.currentValue>0}catch{return!1}}(t)&&!j(Y),done:t=>function(t,o){if(h.get(t.player.id)===t)return o?k(t):(w(t),void(t.player.isValid&&e(t.player,j(t)?y:"You did not reach your plot, so nothing was done.")))}(Y,t)})}catch(o){r("plots.nearplot.tp",o),w(Y),e(t,"Could not take you to your plot - TP to Plot, then try again.")}return!0}function Y(){const o=t.currentTick
for(const t of[...h.values()]){const r=t.player
if(!r.isValid){w(t)
continue}if("tp"===t.phase){o>t.until&&(w(t),e(r,"You did not reach your plot, so nothing was done."))
continue}if(j(t)){w(t),e(r,y)
continue}const i=m(t.key)
if(f(i))w(t),n("plots.nearplot.run",t.again)()
else{if(void 0!==t.holdAt&&o>=t.holdAt){if(t.holdAt=void 0,!v(r,i)){w(t),e(r,"You are not on your plot any more, so nothing was done.")
continue}p(i,600)&&(t.until=Math.max(t.until,o+200))}o>t.until&&(w(t),e(r,"Your plot did not load in time, so nothing was done. Try again."))}}}