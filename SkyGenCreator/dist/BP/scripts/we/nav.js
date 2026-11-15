import{BlockPermutation as o}from"@minecraft/server"
import{acExempt as n}from"../anticheat/movement_exempt.js"
import{warnThrottled as t}from"../core/events.js"
import{err as i,info as e,ok as r}from"../core/ui.js"
import{clamp as s,floorVec as c}from"../core/util.js"
function m(o,n){try{return o.getBlock(n)}catch{return}}function u(o){return!!o&&(o.isAir||o.isLiquid)}function x(o){return!!o&&!o.isAir&&!o.isLiquid}function y(o){const n=o.heightRange
return{min:n.min,max:n.max-1}}function a(o,t,i,e){n(o,"move",20),o.teleport({x:t+.5,y:i,z:e+.5})}export function doUp(n,r){const m=s(Math.floor(r||1),1,384),u=c(n.location),x=y(n.dimension),f=s(u.y+m,x.min+1,x.max-1)
if(f===u.y)return i(n,"There is no room above you."),!1
try{const t=n.dimension.getBlock({x:u.x,y:f-1,z:u.z})
t&&t.isAir&&t.setPermutation(o.resolve("minecraft:glass"))}catch(o){t("we.up.glass",o)}return a(n,u.x,f,u.z),e(n,`Up ${f-u.y} block(s). §8(the glass is not part of undo)`),!0}export function doThru(o){const n=c(o.location),t=o.getViewDirection(),e=Math.hypot(t.x,t.z)||1,s=t.x/e,y=t.z/e
let f=!1
for(let t=1;t<=40;t++){const i=Math.floor(o.location.x+s*t),e=Math.floor(o.location.z+y*t),c=m(o.dimension,{x:i,y:n.y,z:e}),d=m(o.dimension,{x:i,y:n.y+1,z:e}),z=m(o.dimension,{x:i,y:n.y-1,z:e})
if(u(c)&&u(d)){if(f&&x(z))return a(o,i,n.y,e),r(o,"Through."),!0}else f=!0}return i(o,"No gap in front of you within 40 blocks."),!1}export function doAscend(o){const n=c(o.location),t=y(o.dimension)
for(let i=n.y+2;i<=t.max-1;i++){const t=m(o.dimension,{x:n.x,y:i-1,z:n.z}),e=m(o.dimension,{x:n.x,y:i,z:n.z}),s=m(o.dimension,{x:n.x,y:i+1,z:n.z})
if(x(t)&&u(e)&&u(s))return a(o,n.x,i,n.z),r(o,`Up to y=${i}.`),!0}return i(o,"Nothing to stand on above you."),!1}export function doDescend(o){const n=c(o.location),t=y(o.dimension)
for(let i=n.y-1;i>=t.min+1;i--){const t=m(o.dimension,{x:n.x,y:i-1,z:n.z}),e=m(o.dimension,{x:n.x,y:i,z:n.z}),s=m(o.dimension,{x:n.x,y:i+1,z:n.z})
if(x(t)&&u(e)&&u(s))return a(o,n.x,i,n.z),r(o,`Down to y=${i}.`),!0}return i(o,"Nothing to stand on below you."),!1}export function doUnstuck(o){const n=c(o.location),t=y(o.dimension)
for(let i=n.y;i<=t.max-1;i++){const t=m(o.dimension,{x:n.x,y:i,z:n.z}),e=m(o.dimension,{x:n.x,y:i+1,z:n.z})
if(u(t)&&u(e))return i!==n.y&&a(o,n.x,i,n.z),r(o,i===n.y?"You were not stuck.":`Freed you at y=${i}.`),!0}return i(o,"No free space above you."),!1}