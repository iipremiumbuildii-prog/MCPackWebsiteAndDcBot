const e=()=>Date.now()
let t=0,n=0
export function inGrace(c=e()){return t&&c-t>1500&&(n=Math.max(n,c+5e3)),c<n}export function clockTick(){const n=e()
inGrace(n),t=n}const c=new Map
export function remember(t,n,r){const i=e(),o=(c.get(t.id)??[]).filter(e=>i-e.at<2e3)
o.push({message:n,verdict:r,at:i}),o.length>20&&o.shift(),c.set(t.id,o)}export function chatVerdict(t,n){const r=c.get(t?.id)
if(!r)return
const i=e(),o=r.findIndex(e=>e.message===n&&i-e.at<2e3)
if(o<0)return
const[s]=r.splice(o,1)
return r.length||c.delete(t.id),s.verdict}export function forgetVerdicts(e){c.delete(e)}export function resetClock(){t=0,n=0,c.clear()}