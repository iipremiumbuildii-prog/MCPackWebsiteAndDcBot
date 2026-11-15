export const FACE={Up:{x:0,y:1,z:0},Down:{x:0,y:-1,z:0},North:{x:0,y:0,z:-1},South:{x:0,y:0,z:1},East:{x:1,y:0,z:0},West:{x:-1,y:0,z:0}}
const t=180/Math.PI,o=Math.sqrt(3)/2,n=(t,o,n)=>Math.min(n,Math.max(o,t))
export function sub(t,o){return{x:t.x-o.x,y:t.y-o.y,z:t.z-o.z}}export function cell(t){return{x:Math.floor(t.x),y:Math.floor(t.y),z:Math.floor(t.z)}}export function distToBlock(t,o){const n=Math.max(o.x-t.x,0,t.x-(o.x+1)),e=Math.max(o.y-t.y,0,t.y-(o.y+1)),r=Math.max(o.z-t.z,0,t.z-(o.z+1))
return Math.hypot(n,e,r)}export function distToCentre(t,o){return Math.hypot(o.x+.5-t.x,o.y+.5-t.y,o.z+.5-t.z)}export function angleTo(o,e,r){const x=sub(r,o),y=Math.hypot(x.x,x.y,x.z),a=Math.hypot(e.x,e.y,e.z)
if(y<1e-6||a<1e-6)return 0
const c=(x.x*e.x+x.y*e.y+x.z*e.z)/(y*a)
return Math.acos(n(c,-1,1))*t}export function angleToBlock(n,e,r){const x={x:r.x+.5,y:r.y+.5,z:r.z+.5},y=distToCentre(n,r)
return y<=o?0:Math.max(0,angleTo(n,e,x)-Math.asin(o/y)*t)}const e=t=>t>=-.01&&t<=1.01
export function relativeClick(t,o){const n=o
if(!n||![n.x,n.y,n.z].every(Number.isFinite))return
if(e(n.x)&&e(n.y)&&e(n.z))return{x:n.x,y:n.y,z:n.z}
const r=sub(n,t)
return e(r.x)&&e(r.y)&&e(r.z)?r:void 0}export function faceHidden(t,o,e,r,x){const y=FACE[e]
if(!y)return!1
const a=y.x?"x":y.y?"y":"z",c=y[a]
let z=c>0?1:0
const i=relativeClick(o,r)
return i&&(z=c>0?n(i[a],.5,1):n(i[a],0,.5)),(t[a]-(o[a]+z))*c<-x}export function clickAngle(t,o,n,e){const r=relativeClick(n,e)
return r?angleTo(t,o,{x:n.x+r.x,y:n.y+r.y,z:n.z+r.z}):angleToBlock(t,o,n)}