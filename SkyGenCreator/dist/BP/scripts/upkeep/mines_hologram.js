import{warnThrottled as e}from"../core/events.js"
export const HOLOGRAM_ID="sg:hologram"
export const TAG_PREFIX="sgmine:"
function t(t,n){try{return t.getEntities({type:HOLOGRAM_ID,tags:["sgmine:"+n]})}catch(t){return e("upkeep.mines.holo.find",t),[]}}export function ensureHologram(n,o,r){const a=function(e){return{x:(e.min.x+e.max.x)/2+.5,y:e.max.y+2,z:(e.min.z+e.max.z)/2+.5}}(n)
let i=function(t){if(t.length<=1)return t[0]
for(const n of t.slice(1))try{n.remove()}catch(t){e("upkeep.mines.holo.dedupe",t)}return t[0]}(t(o,n.name))
if(!i||!i.isValid){if(!function(e,t){const n=e.heightRange,o=Math.max(n.min,Math.min(n.max,Math.floor(t.y)))
try{return void 0!==e.getBlock({x:Math.floor(t.x),y:o,z:Math.floor(t.z)})}catch{return!1}}(o,a))return
try{i=o.spawnEntity(HOLOGRAM_ID,a),i.addTag("sgmine:"+n.name)}catch(t){return void e("upkeep.mines.holo.spawn",t)}}if(i.nameTag!==r)try{i.nameTag=r}catch(t){e("upkeep.mines.holo.nametag",t)}}export function removeHologram(n,o){for(const r of t(o,n.name))try{r.remove()}catch(t){e("upkeep.mines.holo.remove",t)}}