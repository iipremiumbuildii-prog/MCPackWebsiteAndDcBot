import{world as o}from"@minecraft/server"
import{warnThrottled as t}from"../core/events.js"
import{settings as n}from"../core/settings.js"
import{captureRegion as r,deleteCapture as e,placeCapture as i,volumeOf as c}from"./struct.js"
const u=new Map
function d(o){let t=u.get(o)
return t||(t={undo:[],redo:[]},u.set(o,t)),t}function s(){const o=Number(n().weHistorySize)
return Number.isFinite(o)&&o>=1?Math.floor(o):20}function p(o){for(;o.length>s();)e(o.shift().cap)}export function snapshot(o,t,n,i,u){const s=r(t,n,i,"undo"),a=d(o.id)
return a.undo.push({cap:s,min:n,max:i,dimId:t.id,label:u,blocks:c(n,i)}),function(o){for(const t of o.redo)e(t.cap)
o.redo.length=0}(a),p(a.undo),s}function a(t,n){const c=o.getDimension(t.dimId),u=r(c,t.min,t.max,"redo"===n?"redo":"undo")
try{i(t.cap,c,t.min)}catch(o){throw e(u),o}return e(t.cap),{cap:u,min:t.min,max:t.max,dimId:t.dimId,label:t.label,blocks:t.blocks}}export function undoOnce(o){const t=d(o.id),n=t.undo.pop()
if(!n)return
let r
try{r=a(n,"redo")}catch(o){throw t.undo.push(n),o}return t.redo.push(r),p(t.redo),n}export function redoOnce(o){const t=d(o.id),n=t.redo.pop()
if(!n)return
let r
try{r=a(n,"undo")}catch(o){throw t.redo.push(n),o}return t.undo.push(r),p(t.undo),n}export function historyCounts(o){const t=d(o.id)
return{undo:t.undo.length,redo:t.redo.length,limit:s()}}export function clearHistory(o){const t=u.get(o)
if(!t)return 0
const n=t.undo.length+t.redo.length
for(const o of t.undo)e(o.cap)
for(const o of t.redo)e(o.cap)
return u.delete(o),n}export function initHistory(){o.afterEvents.playerLeave.subscribe(o=>{try{clearHistory(o.playerId)}catch(o){t("we.history.leave",o)}})}