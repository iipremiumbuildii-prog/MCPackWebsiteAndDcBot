import{GameMode as e,system as t,world as o}from"@minecraft/server"
import{acExempt as n}from"../anticheat/movement_exempt.js"
import{Store as r}from"../core/db.js"
import{every as s,warnThrottled as a}from"../core/events.js"
import{err as i}from"../core/ui.js"
import{floorVec as c}from"../core/util.js"
import{suspendHud as m}from"../hud/hud.js"
import{isWatching as f}from"../cinema/play.js"
import{inDuel as l}from"../pvp/duels.js"
import{isFrozen as u,isSpectating as p}from"../staff/control.js"
import{listRegions as d}from"../world/regions.js"
import{getSpawn as x,requestTeleport as y,teleportToSpawn as h}from"../world/warps.js"
import{isPlotRegion as z}from"../world/zones.js"
import{classById as _}from"./data.js"
import{getClassId as w}from"./state.js"
import{isTester as g}from"./testers.js"
export{openClassZone,openClassZonesAdmin}from"./zones_menu.js"
export const ZONE_CHECK_TICKS=10
export const NOTICE_TICKS=60
export const STUCK_TICKS=100
export const OUT_STEPS=3
export const LATERAL=4
export const RISE=6
export const DROP=6
const b=new r("class_zones",()=>({})),k=new Map,$=new Map,v=new Map
export function classZoneOf(e){const t=b.data[e]
return t&&(t.box||t.tp)?t:void 0}function T(e){return b.data[e]??={}}export function holds(e,t){return t.x>=e.min.x&&t.x<=e.max.x&&t.y>=e.min.y&&t.y<=e.max.y&&t.z>=e.min.z&&t.z<=e.max.z}export function zoneBoxes(){const e=[]
for(const[t,o]of Object.entries(b.data))o?.box&&_(t)&&e.push({id:t,...o.box})
return e}export function zoneClassAt(e,t){const o=c(t)
return zoneBoxes().find(t=>t.dim===e&&holds(t,o))?.id}export function setZoneBox(e,t,o,n){if(!_(e))return{ok:!1,error:`There is no class "${e}".`}
const r={dim:t,min:{x:Math.min(o.x,n.x),y:Math.min(o.y,n.y),z:Math.min(o.z,n.z)},max:{x:Math.max(o.x,n.x),y:Math.max(o.y,n.y),z:Math.max(o.z,n.z)}},s=zoneBoxes().find(t=>t.id!==e&&function(e,t){return e.dim===t.dim&&e.min.x<=t.max.x&&e.max.x>=t.min.x&&e.min.y<=t.max.y&&e.max.y>=t.min.y&&e.min.z<=t.max.z&&e.max.z>=t.min.z}(t,r))
return s?{ok:!1,error:`That box overlaps the ${_(s.id).name} zone. Class zones cannot overlap - mark a different area.`}:(T(e).box=r,b.save(),{ok:!0})}export function setZoneTeleport(e,t,o,n){const r=_(e)
if(!r)return{ok:!1,error:`There is no class "${e}".`}
const s=zoneClassAt(t,o)
return s&&s!==e?{ok:!1,error:`This spot is inside the ${_(s).name} zone - ${r.name} members would be pushed straight back out.`}:(T(e).tp={dim:t,pos:{x:o.x,y:o.y,z:o.z},rot:{x:n?.x??0,y:n?.y??0}},b.save(),{ok:!0})}export function clearClassZone(e){return!!b.data[e]&&(delete b.data[e],b.save(),!0)}export function mayEnter(e,t){return g(e)||w(e)===t}export function teleportToClassZone(e,t){const o=_(t)
if(!o)return i(e,"That class does not exist.")
if(!mayEnter(e,t)){const t=_(w(e)),n=t?`you are ${t.color}${t.name}§c`:"you have no class yet"
return i(e,`Only ${o.color}${o.name}§c members may go to the ${o.name} zone - ${n}.`)}const n=classZoneOf(t)?.tp
return n?y(e,n,`the ${o.name} zone`):i(e,`The ${o.name} zone has not been set up yet.`)}const j=/^minecraft:(?:air|water|flowing_water|short_grass|tall_grass|grass|fern|large_fern|dead_bush|seagrass|tall_seagrass|dandelion|poppy|blue_orchid|allium|azure_bluet|[a-z_]*tulip|oxeye_daisy|cornflower|lily_of_the_valley|torchflower|pink_petals|[a-z_]*torch|vine|glow_lichen|snow_layer|[a-z_]*carpet)$/,C=/^minecraft:(?:lava|flowing_lava|fire|soul_fire|magma|cactus|sweet_berry_bush|powder_snow|wither_rose|web|campfire|soul_campfire|pointed_dripstone|portal|end_portal|end_gateway)$/,O=e=>!!e&&!C.test(e.typeId)&&(e.isAir||j.test(e.typeId))
function I(e,t,o){const n=new Map
return r=>(n.has(r)||n.set(r,function(e,t,o,n){const r=e.heightRange
if(!(o<r.min||o>=r.max))try{return e.getBlock({x:t,y:o,z:n})}catch{return}}(e,t,r,o)),n.get(r))}const M=(e,t)=>{return O(e(t))&&O(e(t+1))&&!!(o=e(t-1))&&!o.isAir&&!C.test(o.typeId)&&(o.isLiquid||!j.test(o.typeId))
var o}
export function standable(e,t){const o=c(t)
return M(I(e,o.x,o.z),o.y)}const S=[]
for(let L=1;L<=3;L++)for(let P=-4;P<=4;P++)S.push([L,P])
S.sort((e,t)=>e[0]**2+e[1]**2-(t[0]**2+t[1]**2)||e[0]-t[0]||t[1]-e[1])
const A=[]
for(let R=-2;R<=2;R++)for(let D=-2;D<=2;D++)A.push([R,D])
A.sort((e,t)=>e[0]**2+e[1]**2-(t[0]**2+t[1]**2))
const E=[0]
for(let N=1;N<=Math.max(6,6);N++)N<=6&&E.push(N),N<=6&&E.push(-N)
export function*exitSpots(e,t,o,n=()=>!1){const r=e.heightRange,s=c(o),a=E.map(e=>s.y+e),i=(e,t,o)=>Array.from({length:e},(e,n)=>t+n*o),m=(e,t,o,n)=>({d:e,offsets:t,colOf:o,ys:n}),f=[m(o.x-t.min.x,S,(e,o)=>[t.min.x-e,s.z+o],a),m(t.max.x+1-o.x,S,(e,o)=>[t.max.x+e,s.z+o],a),m(o.z-t.min.z,S,(e,o)=>[s.x+o,t.min.z-e],a),m(t.max.z+1-o.z,S,(e,o)=>[s.x+o,t.max.z+e],a)],l=(e,t)=>[s.x+e,s.z+t]
t.max.y+2<r.max&&f.push(m(t.max.y+1-o.y,A,l,i(7,t.max.y+1,1))),t.min.y-3>=r.min&&f.push(m(o.y-t.min.y,A,l,i(7,t.min.y-2,-1))),f.sort((e,t)=>e.d-t.d)
for(const o of f)for(const[s,a]of o.offsets){const[i,c]=o.colOf(s,a),m=I(e,i,c)
for(const e of o.ys)if(!(e-1<r.min||e+1>=r.max)&&!holds(t,{x:i,y:e,z:c})&&!holds(t,{x:i,y:e+1,z:c})&&M(m,e)&&!n({x:i,y:e,z:c})){yield{x:i+.5,y:e,z:c+.5}
break}}}function Z(e,t,o){try{return n(e,"move",20),e.tryTeleport(o,{dimension:t,checkForBlocks:!0,keepVelocity:!1})}catch(e){return a("classes.zones.push",e),!1}}export function pushOut(e,n,r=zoneBoxes()){const s=function(e,n,r){const s=e.dimension,i=w(e),m=(e,t)=>r.some(o=>o.dim===e&&o.id!==i&&holds(o,c(t))),f=e=>m(s.id,e)||function(e,t){return d(e).some(e=>z(e)&&holds(e,t))}(s.id,e)
for(const t of exitSpots(s,n,e.location,f))if(Z(e,s,t))return"face"
const l=k.get(e.id)
if(l&&l.dim===s.id&&!f(l)&&standable(s,l)){const t=c(l)
if(Z(e,s,{x:t.x+.5,y:t.y,z:t.z+.5}))return"last"}const u=function(){const e=x()
if(e)return{dim:e.dim,pos:e.pos}
try{return{dim:"minecraft:overworld",pos:o.getDefaultSpawnLocation()}}catch{return}}()
if(u&&!m(u.dim,u.pos))try{return h(e),"spawn"}catch(e){a("classes.zones.spawn",e)}return v.set(e.id,t.currentTick+100),a("classes.zones.stuck",new Error(`no safe spot outside the ${n.id} zone for ${e.name} (is spawn inside it?)`)),"stuck"}(e,n,r)
return function(e,o,n=!0){const r=_(o)
try{m(e,60),e.onScreenDisplay.setActionBar(`§cOnly ${r.color}${r.name}§c members may enter here.`)}catch(e){a("classes.zones.actionbar",e)}const s=t.currentTick
if(s-($.get(e.id)??-1e9)<60)return
$.set(e.id,s)
const c=n?"you were moved back outside.":"there is no safe way out from here, so ask an admin."
i(e,`The ${r.color}${r.name}§c zone is for ${r.name} members only - ${c}`)}(e,n.id,"stuck"!==s),s}function B(t,o,n){const r=t.dimension.id,s=t.location,a=c(s)
let i,m
for(const e of o)if(e.dim===r&&holds(e,a)&&(m??=g(t),!m&&w(t)!==e.id)){i=e
break}i?(v.get(t.id)??-1)>n||function(t){try{if(t.getGameMode()===e.Spectator)return!0
const o=t.getComponent("minecraft:health")
if(o&&o.currentValue<=0)return!0}catch{return!0}return l(t)||f(t)||u(t.id)||p(t)}(t)||pushOut(t,i,o):k.set(t.id,{dim:r,x:s.x,y:s.y,z:s.z})}export function keepOutPass(){const e=zoneBoxes()
if(!e.length)return
const n=t.currentTick
for(const t of o.getAllPlayers())try{B(t,e,n)}catch(e){a("classes.zones.keepOut",e)}}let K=!1
export function initClassZones(){K||(K=!0,s(10,"classes.zones",keepOutPass),o.afterEvents.playerLeave.subscribe(e=>{k.delete(e.playerId),$.delete(e.playerId),v.delete(e.playerId)}))}