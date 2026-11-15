import{world as e}from"@minecraft/server"
import{isAdmin as o,requireAdmin as t}from"../core/perm.js"
import{confirm as n,err as r,info as s,menu as i,ok as a}from"../core/ui.js"
import{floorVec as c,prettyId as m}from"../core/util.js"
import{getSelection as l}from"../we/selection.js"
import{listRegions as u}from"../world/regions.js"
import{getSpawn as p}from"../world/warps.js"
import{isFullHeight as f,isPlotRegion as d,skyToVoid as h}from"../world/zones.js"
import{clearZoneSelection as x,getZoneSelection as b,giveZoneWandIfMissing as y}from"../world/zonewand.js"
import{CLASSES as $,classById as k}from"./data.js"
import{getClassId as w}from"./state.js"
import{isTester as z}from"./testers.js"
import{classZoneOf as v,clearClassZone as Z,holds as g,setZoneBox as j,setZoneTeleport as T,standable as W,teleportToClassZone as C}from"./zones.js"
const S="textures/ui/icon_recipe_construction",A="textures/ui/worldsIcon"
function Y(e){const o=b(e)
if(o)return{...o,zoneWand:!0}
const t=l(e)
return t&&{...t,zoneWand:!1}}function M(e){return`${e.max.x-e.min.x+1} x ${e.max.y-e.min.y+1} x ${e.max.z-e.min.z+1}`}const E=e=>m(e)
export function zoneStatus(e){const o=v(e)
return o?.box&&o?.tp?"box + teleport":o?.box?"box, no teleport":o?.tp?"teleport, no box":"not set"}function O(e){return u(e.dim).filter(o=>d(o)&&o.min.x<=e.max.x&&o.max.x>=e.min.x&&o.min.y<=e.max.y&&o.max.y>=e.min.y&&o.min.z<=e.max.z&&o.max.z>=e.min.z).length}function B(e){const o=[]
return e?.box&&function(e){const o=p()
return!!o&&o.dim===e.dim&&g(e,c(o.pos))}(e.box)&&o.push("Spawn is inside this box: players of other classes arriving at spawn are moved out."),e?.box&&O(e.box)&&o.push(`This box overlaps ${O(e.box)} plot space(s): their owners may be moved out of them.`),!e?.box||!e?.tp||e.tp.dim===e.box.dim&&g(e.box,c(e.tp.pos))||o.push("The teleport point is outside the box - members arrive outside it."),o}export function openClassZonesAdmin(e,n){if(!o(e))return r(e,"Admins only.")
const c=()=>openClassZonesAdmin(e,n),m=Y(e)
return i(e,{title:"Class Zones",body:"§7Each class can have a zone. Only its members can teleport there, and players of other classes who walk in are put back outside. Testers (Owner and Admin ranks) pass freely.\n§7Mark the box with the §fZone Wand§7 (left-click one corner, right-click the opposite one) or the WorldEdit wand, then pick the class.\n"+(m?`§7Your selection: §f${M(m)}§7 blocks.`:"§7You have no selection yet."),buttons:[...$.map(o=>({text:`${o.color}${o.name}\n§7${zoneStatus(o.id)}`,run:()=>R(e,o.id,c)})),{text:"Get Zone Wand",icon:S,run:()=>{if(t(e))return y(e)?a(e,"Here is your §cZone Wand§a."):s(e,"You already have a Zone Wand."),c()}}],back:n})}function H(o,t,n){const r=[],s=n?.box
r.push(s?`§7Box: §f${M(s)}§7 blocks${function(o){try{return f(e.getDimension(o.dim),o)}catch{return!1}}(s)?", sky to void":""}, ${E(s.dim)}`:"§7Box: §fnot set")
const i=n?.tp
r.push(i?`§7Teleport: §f${Math.floor(i.pos.x)} ${Math.floor(i.pos.y)} ${Math.floor(i.pos.z)}§7, ${E(i.dim)}`:"§7Teleport: §fnot set")
for(const e of B(n))r.push(`§e${e}`)
const a=Y(o)
return r.push(a?`\n§7Your selection: §f${M(a)}§7 blocks.`:"\n§7Mark the box with the Zone Wand first, then set it here."),r.push(`§7Only ${t.name} members (and testers) may teleport to or stand in this zone.`),r.join("\n")}function R(e,o,c){const m=k(o),l=()=>R(e,o,c),u=v(o)
return i(e,{title:`${m.name} Zone`,body:H(e,m,u),buttons:[{text:"Set box from selection",icon:S,run:()=>async function(e,o,n){if(!t(e))return
const c=k(o),m=Y(e)
if(!m)return r(e,"Mark the box first: left-click one corner with the Zone Wand, right-click the opposite corner, then come back here."),y(e)&&s(e,"You were given a §cZone Wand§7. A WorldEdit wand selection works too."),n()
let l={min:m.min,max:m.max}
if(!f(m.dimension,l)){const o=await i(e,{title:"Zone Height",body:`§7Your selection: §f${M(m)}§7 blocks.\n§fSky to void§7 keeps players of other classes out above and below it too - the usual choice, since two clicks on the ground mark a box only one block tall.`,buttons:[{text:"Sky to void",icon:A,full:!0},{text:"Exactly as marked",icon:S,full:!1}],back:n})
if(void 0===o?.full)return
if(!t(e))return
o.full&&(l=h(m.dimension,m.min,m.max))}const u=j(o,m.dimension.id,l.min,l.max)
if(!u.ok)return r(e,u.error),n()
m.zoneWand&&x(e,m.dimension.id),a(e,`The ${c.name} zone box is set: ${M(l)} blocks.`)
for(const t of B(v(o)))s(e,`§e${t}`)
return v(o)?.tp||s(e,`Now stand where ${c.name} members should arrive and tap "Set teleport here".`),n()}(e,o,l)},{text:"Set teleport here",icon:A,run:()=>function(e,o,n){if(!t(e))return
const i=k(o),c=T(o,e.dimension.id,e.location,e.getRotation())
if(!c.ok)return r(e,c.error),n()
a(e,`${i.name} members now arrive here, facing the way you face.`),W(e.dimension,e.location)||s(e,"§eThere is no solid ground right under this spot - members may fall.")
for(const t of B(v(o)))s(e,`§e${t}`)
return n()}(e,o,l)},u?.tp&&{text:"Teleport there",run:()=>t(e)&&C(e,o)},u&&{text:"§cClear zone",run:()=>async function(e,o,r){const s=k(o)
return await n(e,`Clear ${s.name} Zone`,`Remove the ${s.name} zone's box and teleport point? Players of every class can walk in again.`,"Clear","Cancel")?t(e)?(Z(o),a(e,`The ${s.name} zone was cleared.`),r()):void 0:r()}(e,o,l)}],back:c})}export function openClassZone(e,o){if(z(e))return function(e,o){return i(e,{title:"Class Zones",body:"§7As a tester you may visit every class's zone.",buttons:$.map(o=>({text:`${o.color}${o.name}\n§7${v(o.id)?.tp?"teleport":"not set up"}`,run:()=>C(e,o.id)})),back:o})}(e,o)
const t=w(e)
if(!t)return r(e,"You have no class yet. A class zone is only for that class's members - choose a class first."),o?.()
const n=k(t)
return v(t)?.tp?i(e,{title:`${n.name} Zone`,body:`§7The ${n.color}${n.name}§7 zone is for ${n.name} members only - anyone else who walks in is put back outside.`,buttons:[{text:"Teleport to the zone",icon:A,run:()=>C(e,t)}],back:o}):(r(e,`The ${n.name} zone has not been set up yet.`),o?.())}