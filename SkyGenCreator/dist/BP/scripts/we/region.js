import{BlockPermutation as n}from"@minecraft/server"
import{err as i}from"../core/ui.js"
import{addVec as t,clamp as e,floorVec as o}from"../core/util.js"
import{runEdit as r}from"./ops.js"
import{parseMask as a,parsePattern as m,resolveOr as s}from"./pattern.js"
import{getSelection as l,parseDirection as c,selectionOwner as x,selectionSize as d}from"./selection.js"
import{cuboidPoints as y,linePoints as u,shellPoints as f,spherePoints as z}from"./shapes.js"
import{captureRegion as h,deleteCapture as b,placeCapture as p,volumeOf as g}from"./struct.js"
let M
function k(){return M||(M=n.resolve("minecraft:air")),M}function v(n){const t=l(n)
if(t)return t
i(n,"Make a selection first: left click a block with the wand for corner 1, right click for corner 2.")}function C(n,t){return i(n,String(t?.message??t)),!1}function w(n,i){return m(i,n)}export function doSet(n,i){const t=v(n)
if(!t)return!1
let e
try{e=w(n,i)}catch(i){return C(n,i)}return r(n,{label:"Set",dimension:t.dimension,bounds:t,estimate:g(t.min,t.max),plan:n=>e.single?n.fillCuboid(t.min,t.max,e.single):n.paintCuboid(t.min,t.max,e)})}export function doReplace(n,i,t){const e=v(n)
if(!e)return!1
let o,m
try{o=a(i),m=w(n,t)}catch(i){return C(n,i)}return r(n,{label:"Replace",dimension:e.dimension,bounds:e,estimate:g(e.min,e.max),plan:n=>m.single&&o.filter?n.fillCuboid(e.min,e.max,m.single,o.filter):n.paintCuboid(e.min,e.max,m,o)})}function A(n,i,t){const e=i.x-n.x+1,o=i.y-n.y+1,r=i.z-n.z+1,a=2*o*(e+r)
return t?a+2*e*r:a}export function doShell(n,i,t){const e=v(n)
if(!e)return!1
let o
try{o=w(n,i)}catch(i){return C(n,i)}return r(n,{label:t?"Faces":"Walls",dimension:e.dimension,bounds:e,estimate:A(e.min,e.max,t),plan:n=>function*(n,i,t,e,o){if(e.single){const r=e.single
return yield*n.fillCuboid({x:i.x,y:i.y,z:i.z},{x:i.x,y:t.y,z:t.z},r),yield*n.fillCuboid({x:t.x,y:i.y,z:i.z},{x:t.x,y:t.y,z:t.z},r),yield*n.fillCuboid({x:i.x+1,y:i.y,z:i.z},{x:t.x-1,y:t.y,z:i.z},r),yield*n.fillCuboid({x:i.x+1,y:i.y,z:t.z},{x:t.x-1,y:t.y,z:t.z},r),void(o&&(yield*n.fillCuboid({x:i.x,y:i.y,z:i.z},{x:t.x,y:i.y,z:t.z},r),yield*n.fillCuboid({x:i.x,y:t.y,z:i.z},{x:t.x,y:t.y,z:t.z},r)))}yield*n.paintPoints(f(i,t,o),e)}(n,e.min,e.max,o,t)})}export function doHollow(n,t){const e=v(n)
if(!e)return!1
const o=Math.max(1,Math.floor(t||1)),a={x:e.min.x+o,y:e.min.y+o,z:e.min.z+o},m={x:e.max.x-o,y:e.max.y-o,z:e.max.z-o}
return a.x>m.x||a.y>m.y||a.z>m.z?(i(n,`A shell ${o} thick leaves nothing inside this selection.`),!1):r(n,{label:"Hollow",dimension:e.dimension,bounds:{min:a,max:m},estimate:g(a,m),plan:n=>n.fillCuboid(a,m,k())})}export function doOverlay(n,i){const t=v(n)
if(!t)return!1
let o
try{o=w(n,i)}catch(i){return C(n,i)}const a={min:t.min,max:{x:t.max.x,y:Math.min(t.max.y+1,t.dimension.heightRange.max-1),z:t.max.z}}
return r(n,{label:"Overlay",dimension:t.dimension,bounds:a,estimate:g(t.min,t.max),plan:n=>function*(n,i,t){for(let o=i.min.x;o<=i.max.x;o++)for(let r=i.min.z;r<=i.max.z;r++){if(n.canceled)return
let a
for(let t=i.max.y;t>=i.min.y;t--){const i=n.blockAt({x:o,y:t,z:r})
if(n.since++,i&&!i.isAir){a=t
break}n.due()&&(yield)}if(void 0===a)continue
const m=e(a+1,n.minY,n.maxY),s=n.blockAt({x:o,y:m,z:r})
s&&s.isAir&&n.setBlock({x:o,y:m,z:r},t.pick()),n.due()&&(yield)}}(n,t,o)})}export function doCenter(n,i){const t=v(n)
if(!t)return!1
let e
try{e=w(n,i)}catch(i){return C(n,i)}const o=(n,i)=>[Math.floor((n+i)/2),Math.ceil((n+i)/2)],a=o(t.min.x,t.max.x),m=o(t.min.y,t.max.y),s=o(t.min.z,t.max.z),l=[],c=new Set
for(const n of a)for(const i of m)for(const t of s){const e=`${n},${i},${t}`
c.has(e)||(c.add(e),l.push({x:n,y:i,z:t}))}const x={min:{x:a[0],y:m[0],z:s[0]},max:{x:a[1],y:m[1],z:s[1]}}
return r(n,{label:"Center",dimension:t.dimension,bounds:x,estimate:l.length,plan:n=>n.paintPoints(l,e)})}export function doDrain(n,i){let t,a,m=n.dimension
if(i){const r=e(Math.floor(i),1,64),m=o(n.location)
t={min:{x:m.x-r,y:m.y-r,z:m.z-r},max:{x:m.x+r,y:m.y+r,z:m.z+r}},a=()=>z(m,r,r,r,!1)}else{const i=v(n)
if(!i)return!1
m=i.dimension,t=i,a=()=>y(i.min,i.max)}return r(n,{label:"Drain",dimension:m,bounds:t,estimate:g(t.min,t.max),plan:n=>function*(n,i){for(const t of i){if(n.canceled)return
const i=n.blockAt(t)
if(n.visited++,n.since++,i)try{i.isLiquid?(i.setPermutation(k()),n.changed++):i.isWaterlogged&&(i.setWaterlogged(!1),n.changed++)}catch{n.skipped++}n.due()&&(yield)}}(n,a())})}export function doNaturalize(n){const i=v(n)
return!!i&&r(n,{label:"Naturalize",dimension:i.dimension,bounds:i,estimate:g(i.min,i.max),plan:n=>function*(n,i){const t=s("grass_block","grass"),e=s("dirt","dirt"),o=s("stone","stone")
for(let r=i.min.x;r<=i.max.x;r++)for(let a=i.min.z;a<=i.max.z;a++){if(n.canceled)return
let m=0
for(let s=i.max.y;s>=i.min.y;s--){const i={x:r,y:s,z:a},l=n.blockAt(i)
if(n.since++,!l||l.isAir||l.isLiquid){m=0,n.due()&&(yield)
continue}m++
const c=1===m?t:m<=4?e:o
n.setBlock(i,c),n.due()&&(yield)}}}(n,i)})}export function doStack(n,i,t){const o=v(n)
if(!o)return!1
const a=e(Math.floor(i||1),1,256)
let m
try{if(m=c(n,t),"vert"===m)throw new Error("§fvert§c is only for expand and contract.")}catch(i){return C(n,i)}const s=d(o),l=m.x*s.x,x=m.y*s.y,y=m.z*s.z,u={x:o.min.x+l*a,y:o.min.y+x*a,z:o.min.z+y*a},f={min:{x:Math.min(o.min.x,u.x),y:Math.min(o.min.y,u.y),z:Math.min(o.min.z,u.z)},max:{x:Math.max(o.max.x,u.x+s.x-1),y:Math.max(o.max.y,u.y+s.y-1),z:Math.max(o.max.z,u.z+s.z-1)}}
let z
try{z=h(o.dimension,o.min,o.max,"stack")}catch(i){return C(n,new Error(`Could not copy the selection: ${i?.message??i}`))}const M=r(n,{label:`Stack x${a}`,dimension:o.dimension,bounds:f,estimate:g(o.min,o.max)*a,plan:function*(n){try{for(let i=1;i<=a;i++){if(n.canceled)return
p(z,o.dimension,{x:o.min.x+l*i,y:o.min.y+x*i,z:o.min.z+y*i}),n.changed+=g(o.min,o.max),n.visited=n.changed,n.since=n.budget,yield}}finally{b(z)}}})
return M||b(z),M}export function doMove(n,i,o){const a=v(n)
if(!a)return!1
const m=e(Math.floor(i||1),1,512)
let s
try{if(s=c(n,o),"vert"===s)throw new Error("§fvert§c is only for expand and contract.")}catch(i){return C(n,i)}const l={x:s.x*m,y:s.y*m,z:s.z*m},d=t(a.min,l),u=t(a.max,l),f={min:{x:Math.min(a.min.x,d.x),y:Math.min(a.min.y,d.y),z:Math.min(a.min.z,d.z)},max:{x:Math.max(a.max.x,u.x),y:Math.max(a.max.y,u.y),z:Math.max(a.max.z,u.z)}}
let z
try{z=h(a.dimension,a.min,a.max,"move")}catch(i){return C(n,new Error(`Could not copy the selection: ${i?.message??i}`))}const M=n=>n.x>=d.x&&n.x<=u.x&&n.y>=d.y&&n.y<=u.y&&n.z>=d.z&&n.z<=u.z,w=r(n,{label:`Move ${m}`,dimension:a.dimension,bounds:f,estimate:2*g(a.min,a.max),plan:function*(n){try{n.note="The selection followed the blocks.",p(z,a.dimension,d),n.changed+=g(a.min,a.max),n.since=n.budget,yield
for(const i of y(a.min,a.max)){if(n.canceled)return
M(i)||n.setBlock(i,k()),n.due()&&(yield)}}finally{b(z)}}})
if(w)try{const i=x(n.id)
i&&(i.a=d,i.b=u)}catch{}else b(z)
return w}export function doLine(n,i){const t=x(n.id),e=v(n)
if(!e||!t?.a||!t?.b)return!1
let o
try{o=w(n,i)}catch(i){return C(n,i)}const a=Math.max(Math.abs(t.a.x-t.b.x),Math.abs(t.a.y-t.b.y),Math.abs(t.a.z-t.b.z))+1
return r(n,{label:"Line",dimension:e.dimension,bounds:e,estimate:a,plan:n=>n.paintPoints(u(t.a,t.b),o)})}