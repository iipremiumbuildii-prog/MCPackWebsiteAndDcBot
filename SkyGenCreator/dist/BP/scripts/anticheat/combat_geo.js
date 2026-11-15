const t=180/Math.PI,e=new RegExp(["slab","stairs","fence","_wall$","pane","door","bars","chain","ladder","lantern","torch","sign","banner","carpet","snow_layer","scaffolding","leaves","_bed$",":bed$","chest","cake","candle","head","skull","pot","anvil","hopper","cauldron","brewing_stand","enchanting_table","lectern","bell","grindstone","stonecutter","campfire","end_rod","lightning_rod","dripstone","amethyst_cluster","_bud$","cactus","dragon_egg","conduit","coral","sea_pickle","turtle_egg","daylight_detector","repeater","comparator","pressure_plate","button","lever","rail","farmland","path","soul_sand","honey_block",":mud$","frame","azalea","dripleaf","piston","portal","web","vine","lichen","roots","sculk_sensor","sculk_shrieker","trial_spawner","vault","heavy_core","bamboo","cocoa","kelp","seagrass","sapling","flower","bush","fungus","mushroom$","sprouts","tripwire","hook","barrier","light_block","structure_void","moss_carpet","pale_hanging_moss"].join("|"))
export const sub=(t,e)=>({x:t.x-e.x,y:t.y-e.y,z:t.z-e.z})
export const len=t=>Math.hypot(t.x,t.y,t.z)
const n=t=>({x:Math.floor(t.x),y:Math.floor(t.y),z:Math.floor(t.z)}),r=(t,e)=>t.x===e.x&&t.y===e.y&&t.z===e.z
function o(t){const e=len(t)
return e>1e-9?{x:t.x/e,y:t.y/e,z:t.z/e}:void 0}export function hitbox(t){try{const e=t.getAABB(),n=e?.center,r=e?.extent
if(!n||!r||![n.x,n.y,n.z,r.x,r.y,r.z].every(Number.isFinite))return
return{center:{...n},extent:{x:Math.abs(r.x),y:Math.abs(r.y),z:Math.abs(r.z)}}}catch{return}}export function nearestPoint(t,e){const n=e.center,r=e.extent,o=(t,e,n)=>Math.min(n,Math.max(e,t))
return{x:o(t.x,n.x-r.x,n.x+r.x),y:o(t.y,n.y-r.y,n.y+r.y),z:o(t.z,n.z-r.z,n.z+r.z)}}export function distToBox(t,e){return len(sub(nearestPoint(t,e),t))}export function velOf(t){try{const e=t.getVelocity()
if(e&&[e.x,e.y,e.z].every(Number.isFinite))return{x:e.x,y:e.y,z:e.z}}catch{}return{x:0,y:0,z:0}}export function speedOf(t){return len(velOf(t))}export function shiftBox(t,e){return{center:{x:t.center.x+e.x,y:t.center.y+e.y,z:t.center.z+e.z},extent:t.extent}}export function growBox(t,e){return{center:t.center,extent:{x:t.extent.x+e,y:t.extent.y,z:t.extent.z+e}}}export const add=(t,e)=>({x:t.x+e.x,y:t.y+e.y,z:t.z+e.z})
export function offAimDegrees(e,n,r){const c=o(n??{x:0,y:0,z:0})
if(!c)return
const s=sub(r.center,e),a=len(s),x=len(r.extent)
if(a<=x||a<1e-6)return 0
const i=Math.min(1,Math.max(-1,(l=s,((u=c).x*l.x+u.y*l.y+u.z*l.z)/a)))
var u,l
return Math.max(0,Math.acos(i)*t-Math.asin(x/a)*t)}function c(t,o,c){const s=sub(c,o),a=len(s)
if(a<.3)return
let x
try{x=t.getBlockFromRay(o,{x:s.x/a,y:s.y/a,z:s.z/a},{maxDistance:a,includeLiquidBlocks:!1,includePassableBlocks:!1})}catch{return}const i=x?.block
if(!i)return
const u=i.location??{x:i.x,y:i.y,z:i.z}
return r(u,n(c))||r(u,n(o))||function(t){const n=String(t?.typeId??"")
if(!n.startsWith("minecraft:")||e.test(n))return!0
try{return!1===t.isSolid}catch{return!0}}(i)?void 0:i.typeId}export function wallBetween(t,e,n,r){const s=[],a=o(n??{x:0,y:0,z:0})
if(a){const t=function(t,e,n){let r=0,o=1/0
for(const c of["x","y","z"]){const s=n.center[c]-n.extent[c],a=n.center[c]+n.extent[c]
if(Math.abs(e[c])<1e-9){if(t[c]<s||t[c]>a)return
continue}let x=(s-t[c])/e[c],i=(a-t[c])/e[c]
if(x>i&&([x,i]=[i,x]),r=Math.max(r,x),o=Math.min(o,i),r>o)return}return r}(e,a,r)
void 0!==t&&s.push(((t,e,n)=>({x:t.x+e.x*n,y:t.y+e.y*n,z:t.z+e.z*n}))(e,a,t+.02))}const x=r.center,i={x:.85*r.extent.x,y:.85*r.extent.y,z:.85*r.extent.z}
s.push(nearestPoint(e,{center:x,extent:i}),x,{x:x.x,y:x.y+i.y,z:x.z},{x:x.x,y:x.y-i.y,z:x.z})
for(const t of[-1,1])for(const e of[-1,1])for(const n of[-1,1])s.push({x:x.x+t*i.x,y:x.y+e*i.y,z:x.z+n*i.z})
let u
for(const n of s){const r=c(t,e,n)
if(!r)return
u??=r}return u}export function rhythmSpread(t){const e=t.length
if(e<3)return 1/0
const n=n=>{let r=-1/0,o=1/0
for(let c=0;c<e;c++){const e=t[c]-c*n
e>r&&(r=e),e<o&&(o=e)}return r-o}
let r=0,o=(t[e-1]-t[0])/(e-1)+2
for(let t=0;t<80;t++){const t=r+(o-r)/3,e=o-(o-r)/3
n(t)<=n(e)?o=e:r=t}return n((r+o)/2)}