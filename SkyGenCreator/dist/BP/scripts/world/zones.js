import{warnThrottled as n}from"../core/events.js"
import{clamp as e,floorVec as o}from"../core/util.js"
import{createRegion as t,getRegion as i,listRegions as r,redefineRegion as a,setFlag as s}from"./regions.js"
export function isPlotRegion(n){return n.name.startsWith("plot_")}export function listZones(){return r().filter(n=>!isPlotRegion(n))}export function countPlotRegions(){return r().filter(isPlotRegion).length}export function zonesIn(n){return r(n).filter(n=>!isPlotRegion(n))}function l(n){return(n.max.x-n.min.x+1)*(n.max.y-n.min.y+1)*(n.max.z-n.min.z+1)}function c(n,e){return e.x>=n.min.x&&e.x<=n.max.x&&e.y>=n.min.y&&e.y<=n.max.y&&e.z>=n.min.z&&e.z<=n.max.z}export function zoneAt(n,e){let o
for(const t of zonesIn(n.id))c(t,e)&&(!o||t.priority>o.priority||t.priority===o.priority&&l(t)<l(o))&&(o=t)
return o}export const ZONE_RULES=[{flag:"build",label:"Players can break and place blocks"},{flag:"interact",label:"Doors, buttons and levers work"},{flag:"containers",label:"Chests and other storage can be opened\n§7Turn this off on a spawn build so the doors still work but nobody empties the chests."},{flag:"pvp",label:"PvP allowed\n§7Off applies a weakness effect twice a second — it discourages fights, it cannot truly block a hit."},{flag:"invincible",label:"Players can be hurt here\n§7Off applies a resistance effect twice a second — it cannot stop fall, void, fire or drowning damage.",invert:!0},{flag:"explosions",label:"Explosions damage blocks"},{flag:"gens",label:"Players can place gens here"}]
export const FRESH_RULES={build:!1,interact:!0,containers:!0,pvp:!0,invincible:!0,explosions:!1,gens:!1}
export function ruleOn(n,e){const o=n.flags[e.flag]
return e.invert?!0!==o:!1!==o}export function applyRules(n,e){for(const o of ZONE_RULES){const t=!!e[o.flag]
o.invert?s(n,o.flag,!t||void 0):s(n,o.flag,!!t&&void 0)}}export function blockedSummary(n){const e=[]
return!1===n.flags.build&&e.push("no building"),!1===n.flags.interact?e.push("no doors or chests"):!1===n.flags.containers&&e.push("no opening chests"),!1===n.flags.pvp&&e.push("no PvP"),!0===n.flags.invincible&&e.push("no damage"),!1===n.flags.explosions&&e.push("no explosions"),!1===n.flags.gens&&e.push("no gens"),e.length?e.join(" · "):"nothing blocked yet"}export function skyToVoid(n,e,o){const t=n.heightRange
return{min:{...e,y:t.min},max:{...o,y:t.max-1}}}export function isFullHeight(n,e){const o=n.heightRange
return e.min.y<=o.min&&e.max.y>=o.max-1}export function boxAround(n,t,i){const r=o(t),a=n.heightRange,s=Math.max(1,Math.trunc(i))
return{min:{x:r.x-s,y:e(r.y-s,a.min,a.max-1),z:r.z-s},max:{x:r.x+s,y:e(r.y+s,a.min,a.max-1),z:r.z+s}}}export function cleanZoneName(n){return String(n??"").trim().replace(/\s+/g,"_")}export function createZone(n,e,o,r,a=FRESH_RULES){const s=cleanZoneName(n)
if(!s)return{ok:!1,error:"Give the zone a name first — an empty name cannot be saved."}
if(i(s))return{ok:!1,error:`A zone called "${s}" already exists. Pick a different name.`}
const l=t(s,e,o,r)
return l.ok?(applyRules(s,a),{ok:!0,region:l.region,name:s,renamed:s!==String(n??"").trim()}):l}export function landingY(o,t,i,r){const a=o.heightRange
try{const n=o.getTopmostBlock({x:t,z:i})
if(n)return e(n.location.y+1,r.min.y,r.max.y)}catch(e){n("zones.teleport.topmost",e)}return e(r.max.y,a.min,a.max-1)}export function landingSpot(n,e){const o=Math.floor((e.min.x+e.max.x)/2),t=Math.floor((e.min.z+e.max.z)/2)
return{x:o+.5,y:landingY(n,o,t,e),z:t+.5}}export function resizeZone(n,e,o,t,i){const r=i?skyToVoid(e,o,t):{min:o,max:t}
return a(n,e,r.min,r.max)}