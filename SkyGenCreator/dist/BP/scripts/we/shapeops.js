import{err as t,info as o}from"../core/ui.js"
import{clamp as n,floorVec as r}from"../core/util.js"
import{buildIsland as e,ISLAND_STYLES as a,planIsland as i}from"./island.js"
import{runEdit as l}from"./ops.js"
import{parsePattern as s}from"./pattern.js"
import{cylCount as c,cylPoints as m,discCount as u,discPoints as p,pyramidCount as y,pyramidPoints as x,sphereCount as f,spherePoints as d}from"./shapes.js"
function z(o,n){return t(o,String(n?.message??n)),!1}function h(t){return r(t.location)}function b(t,o,n,r){return{min:{x:t.x-o,y:t.y-n,z:t.z-r},max:{x:t.x+o,y:t.y+n,z:t.z+r}}}export function doSphere(t,o,r,e){let a
try{a=s(o,t)}catch(o){return z(t,o)}const i=n(Math.floor(r||0),1,128),c=h(t)
return l(t,{label:e?"Hollow sphere":"Sphere",bounds:b(c,i,i,i),estimate:f(i,i,i,e),plan:t=>t.paintPoints(d(c,i,i,i,e),a)})}export function doCyl(t,o,r,e,a){let i
try{i=s(o,t)}catch(o){return z(t,o)}const u=n(Math.floor(r||0),1,128),p=n(Math.floor(e||1),1,384),y=h(t)
return l(t,{label:a?"Hollow cylinder":"Cylinder",bounds:{min:{x:y.x-u,y:y.y,z:y.z-u},max:{x:y.x+u,y:y.y+p-1,z:y.z+u}},estimate:c(u,p,a),plan:t=>t.paintPoints(m(y,u,p,a),i)})}export function doPyramid(t,o,r,e){let a
try{a=s(o,t)}catch(o){return z(t,o)}const i=n(Math.floor(r||0),1,128),c=h(t)
return l(t,{label:e?"Hollow pyramid":"Pyramid",bounds:{min:{x:c.x-i+1,y:c.y,z:c.z-i+1},max:{x:c.x+i-1,y:c.y+i-1,z:c.z+i-1}},estimate:y(i,e),plan:t=>t.paintPoints(x(c,i,e),a)})}export function doPlatform(t,o,r){let e
try{e=s(o,t)}catch(o){return z(t,o)}const a=n(Math.floor(r||0),1,128),i=h(t),c={x:i.x,y:i.y-1,z:i.z}
return l(t,{label:"Platform",bounds:b(c,a,0,a),estimate:u(a),plan:t=>t.paintPoints(p(c,a),e)})}export function doIsland(t,r,s){const c=n(Math.floor(r||0),2,128),m=a.includes(String(s))?String(s):"classic",u=h(t),p={x:u.x,y:u.y-1,z:u.z}
let y
try{y=i(p,c,m)}catch(o){return z(t,o)}const x=l(t,{label:`Island (${m})`,bounds:{min:y.min,max:y.max},estimate:y.count,plan:t=>e(t,y)})
return x&&o(t,`§7Growing a §f${m}§7 island, radius §f${c}§7 - about §f${y.count}§7 blocks.`),x}