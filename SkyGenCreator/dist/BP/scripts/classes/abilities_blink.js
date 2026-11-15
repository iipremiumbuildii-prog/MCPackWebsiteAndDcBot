import{acExempt as t}from"../anticheat/movement_exempt.js"
import{warnThrottled as e}from"../core/events.js"
const o=/^minecraft:(?:air|water|flowing_water|short_grass|tall_grass|grass|fern|large_fern|dead_bush|seagrass|tall_seagrass|dandelion|poppy|blue_orchid|allium|azure_bluet|[a-z_]*tulip|oxeye_daisy|cornflower|lily_of_the_valley|torchflower|pink_petals|[a-z_]*torch|vine|glow_lichen)$/,r=/^minecraft:(?:water|flowing_water)$/,n=/^minecraft:(?:lava|flowing_lava|fire|soul_fire|magma|cactus|sweet_berry_bush|powder_snow|wither_rose|web|campfire|soul_campfire|pointed_dripstone|portal|end_portal|end_gateway)$/
function i(t,e,o,r){const n=t.heightRange
if(!(o<n.min||o>n.max))try{return t.getBlock({x:e,y:o,z:r})}catch{return}}function a(t){return!(!t||n.test(t.typeId))&&(t.isAir||o.test(t.typeId))}function s(t){return!(!t||t.isAir||n.test(t.typeId))&&(r.test(t.typeId)||!o.test(t.typeId))}function c(t,e,o,r){const c=t.heightRange
for(let l=o;l>=o-4;l--){if(l-1<c.min||l+1>c.max)return
if(!a(i(t,e,l,r))||!a(i(t,e,l+1,r)))return
const o=i(t,e,l-1,r)
if(!o||n.test(o.typeId))return
if(s(o))return l}}function l(t,e,o){return{x:t.x+e.x*o,y:t.y+e.y*o,z:t.z+e.z*o}}export function blinkSpots(t,e){const o=t.dimension,r=t.getHeadLocation(),n=function(t){const e=Math.hypot(t.x,t.y,t.z)
return e<1e-6?{x:0,y:0,z:1}:{x:t.x/e,y:t.y/e,z:t.z/e}}(t.getViewDirection())
let s=0
for(let t=.25;t<=e+1e-9;t+=.25){const e=l(r,n,t)
if(!a(i(o,Math.floor(e.x),Math.floor(e.y),Math.floor(e.z))))break
s=t}const f=[],u=new Set,y=`${Math.floor(t.location.x)},${Math.floor(t.location.z)}`
for(let t=s;t>=1;t-=.5){const e=l(r,n,t),i=Math.floor(e.x),a=Math.floor(e.z)
if(`${i},${a}`===y)continue
const s=Math.floor(e.y-1.62+.01),p=c(o,i,s,a)??c(o,i,s+1,a)
if(void 0===p)continue
const h=`${i},${p},${a}`
u.has(h)||(u.add(h),f.push({x:i+.5,y:p,z:a+.5}))}return f}function f(t,e){try{t.spawnParticle("minecraft:endrod",{x:e.x,y:e.y+1,z:e.z})}catch{}}export function blink(o,r){const n=o.dimension,i={...o.location}
for(const a of blinkSpots(o,r.distance)){let r=!1
try{r=o.tryTeleport(a,{checkForBlocks:!0,keepVelocity:!1})}catch(t){e("classes.ability.blink",t)}if(r)return t(o,"move",20),f(n,i),f(n,a),!0}return"No safe spot ahead."}