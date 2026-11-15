export const MINUTE_MS=6e4
export const HOUR_MS=36e5
export const DAY_MS=864e5
export const WEEKDAYS=["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"]
let t=()=>Date.now()
export function now(){return t()}export function setClock(e){t="function"==typeof e?e:()=>Date.now()}export function dayStart(t,e){const n=new Date(t)
return n.setHours(e,0,0,0),n.getTime()>t&&n.setDate(n.getDate()-1),n}export function weekStart(t,e,n){const r=dayStart(t,e)
return r.setDate(r.getDate()-(r.getDay()-n+7)%7),r}function e(t,e,n){return"weekly"===t?weekStart(e,n.resetHour,n.weeklyDay):dayStart(e,n.resetHour)}export function periodKey(t,n,r){const o=e(t,n,r)
return`${o.getFullYear()}-${o.getMonth()+1}-${o.getDate()}`}export function nextReset(t,n,r){const o=e(t,n,r)
return o.setDate(o.getDate()+("weekly"===t?7:1)),o.getTime()}function n(t){return t<10?`0${t}`:String(t)}export function clockText(t){const e=new Date(t)
return`${WEEKDAYS[e.getDay()]} ${n(e.getHours())}:${n(e.getMinutes())}`}