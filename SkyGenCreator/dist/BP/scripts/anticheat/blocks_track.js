import{isChecked as e}from"./core.js"
export const JUMP=2
export const JUMP_TICKS=20
const t=new Map,i=(e,t)=>Math.hypot(e.x-t.x,e.y-t.y,e.z-t.z),o=e=>({x:e.x,y:e.y,z:e.z})
function n(e,t){return e>2&&e>2*t+1}export function sampleEyes(s,p){for(const c of s){if(!e(c)){t.delete(c.id)
continue}const s=c.getHeadLocation(),u=c.dimension.id,r=t.get(c.id)
if(!r){t.set(c.id,{eye:o(s),dim:u,step:0,jumps:[]})
continue}const d=r.dim===u?i(s,r.eye):1/0
for(n(d,r.step)&&r.jumps.push({tick:p,eye:r.eye});r.jumps.length&&(r.jumps.length>4||p-r.jumps[0].tick>20);)r.jumps.shift()
r.eye=o(s),r.dim=u,r.step=Number.isFinite(d)?d:0}}export function clickOrigins(e,o){const s=e.getHeadLocation(),p=[s],c=t.get(e.id)
if(!c)return{eyes:p,jumped:!1}
let u=!1
n(c.dim===e.dimension.id?i(s,c.eye):1/0,c.step)&&(p.push(c.eye),u=!0)
for(const e of c.jumps)o-e.tick>20||(p.push(e.eye),u=!0)
return{eyes:p,jumped:u}}export function forgetEyes(e){void 0===e?t.clear():t.delete(e)}