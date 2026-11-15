import{system as e,world as r}from"@minecraft/server"
export const PRIORITY={WAND:10,TOOLS:20,GENS:30,PROTECT:60,LATE:90}
const t=[],n=[],o=[],c=new Map
export function warnThrottled(r,t){const n=e.currentTick
n-(c.get(r)??-1e3)<100||(c.set(r,n),console.warn(`[SkyGen] ${r}: ${t}\n${t?.stack??""}`))}function f(e,r,t,n){e.push({priority:r,fn:t,label:n}),e.sort((e,r)=>e.priority-r.priority)}function i(e,r){for(const t of e)try{if(!0===t.fn(r))return}catch(e){warnThrottled(t.label,e)}}export function onBreakBefore(e,r,n="breakBefore"){f(t,e,r,n)}export function onInteractBefore(e,r,t="interactBefore"){f(n,e,r,t)}export function onItemUseBefore(e,r,t="itemUseBefore"){f(o,e,r,t)}r.beforeEvents.playerBreakBlock.subscribe(e=>i(t,e)),r.beforeEvents.playerInteractWithBlock.subscribe(e=>i(n,e)),r.beforeEvents.itemUse.subscribe(e=>i(o,e))
export function safe(e,r){return(...t)=>{try{const n=r(...t)
return n&&"function"==typeof n.catch&&n.catch(r=>warnThrottled(e,r)),n}catch(r){return void warnThrottled(e,r)}}}export function every(r,t,n){return e.runInterval(safe(t,n),r)}