export const TICK_MS=50
export const BURST_MS=100
export const CREDIT_MAX=20
let t=0,n=0
const o=[]
export function clockTick(e=Date.now()){if(t&&e<t)n=0,o.length=0
else if(t){const r=Math.min(5e3,e-t-50)
n=Math.max(r,n-25,0),r>=50&&o.push({t:e,n:Math.floor(r/50)})}for(t=e;o.length&&e-o[0].t>=1e4;)o.shift()}export function lagAllowance(o=Date.now()){const e=t&&o>=t?Math.min(5e3,o-t-50):0
return Math.floor(Math.max(n,e,0)/50)}function e(t,n){let e=0
for(const r of o)t-r.t<n&&(e+=r.n)
return e}export function resetClock(){t=0,n=0,o.length=0}export function newCounter(){return{groups:[],lastMs:void 0}}function r(t,n){return void 0===t.lastMs?20:Math.min(20,Math.max(0,Math.floor((n-t.lastMs-100)/50)))}export function measure(t,n,o,s){!function(t,n,o){const e=t.groups;(e.length&&e[e.length-1].ms>n||t.lastMs>n)&&(e.length=0,t.lastMs=void 0)
let r=0
for(;r<e.length&&n-e[r].ms>=o;)r++
r&&e.splice(0,r)}(t,n,Math.max(o,100))
const a=t.groups,c=a[a.length-1]
let l=1,i=1,h=c&&c.tick===s?0:r(t,n)
for(const t of a)i+=t.n,n-t.ms<100&&(l+=t.n,h+=t.credit)
const u=a.length?a[0].credit:h,M=lagAllowance(n)
return{burst:l,rate:i,burstExtra:Math.max(M,Math.min(20,h)),rateExtra:Math.max(M,e(n,o),u)}}export function record(t,n,o){const e=t.groups,s=e[e.length-1]
s&&s.tick===o&&s.ms<=n?s.n++:(e.push({tick:o,ms:n,n:1,credit:r(t,n)}),t.lastMs=n)}