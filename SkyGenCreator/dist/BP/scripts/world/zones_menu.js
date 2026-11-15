import{system as e,world as n}from"@minecraft/server"
import{every as o,warnThrottled as t}from"../core/events.js"
import{BUTTON_LINE_MAX as i,confirm as r,err as a,info as s,menu as l,modal as c,ok as u,visibleLength as d}from"../core/ui.js"
import{vecStr as m}from"../core/util.js"
import{getSelection as f,outlinePoints as y}from"../we/selection.js"
import{addOwner as p,deleteRegion as h,getGlobalBuild as w,getRegion as x,removeOwner as b,setFlag as v,setGlobalBuild as g}from"./regions.js"
import{applyRules as k,blockedSummary as z,boxAround as $,countPlotRegions as Z,createZone as W,FRESH_RULES as M,isFullHeight as P,landingSpot as T,listZones as A,resizeZone as N,ruleOn as j,skyToVoid as _,ZONE_RULES as I}from"./zones.js"
import{clearZoneSelection as S,getZoneSelection as R,giveZoneWandIfMissing as D,rememberFullHeight as E,setZoneWandMenus as L,wantsFullHeight as B,ZONE_WAND_HELP as H}from"./zonewand.js"
const O=new Map
function Y(e,n){try{for(const o of y(n.min,n.max))e.spawnParticle("minecraft:endrod",o)}catch{O.delete(e.id)}}function q(e){try{return n.getDimension(e.dim)}catch(e){return void t("zones.dimension",e)}}function F(e){const n=R(e)
if(n)return{...n,zoneWand:!0}
const o=f(e)
return o&&{...o,zoneWand:!1}}o(10,"zones.outline",()=>{if(!O.size)return
const o=e.currentTick
for(const e of n.getAllPlayers()){const n=O.get(e.id)
n&&(n.until<o||n.dimId!==e.dimension.id?O.delete(e.id):Y(e,n))}}),n.afterEvents.playerLeave.subscribe(e=>O.delete(e.playerId))
export function blockedLine(e){const n=z(e)
return d(n)<=i?n:`${n.split(" · ").length} things blocked`}export function openZones(e,n){const o=A(),t=Z(),i=R(e),r=`§7${o.length} protected zone(s).\n§7Outside every zone, building is currently §f${w()?"allowed":"blocked"}§7.`+(t?`\n§8${t} plot space(s) are hidden here — those belong to the Plots section.`:"")+(i?`\n§7Your Zone Wand selection: §f${a=i,`${a.max.x-a.min.x+1} x ${a.max.y-a.min.y+1} x ${a.max.z-a.min.z+1}`}§7.`:"")
var a
return l(e,{title:"Protected Zones",body:r,buttons:[i&&{text:"New zone from selection",icon:"textures/ui/color_plus",run:()=>G(e,i,n,{zoneWand:!0,retreat:()=>openZones(e,n)})},{text:"§aNew zone",icon:"textures/ui/color_plus",run:()=>C(e,n)},...o.map(o=>({text:`${o.name}\n§r§8${blockedLine(o)}`,run:()=>J(e,o.name,n)}))],back:n})}function C(e,n){return l(e,{title:"New Zone",body:"§7Pick how to mark out the area. You never have to type coordinates.",buttons:[{text:"From my wand selection\n§r§8two Zone Wand clicks",icon:"textures/ui/icon_recipe_construction",run:()=>function(e,n){const o=F(e)
return o?G(e,o,n,{zoneWand:o.zoneWand}):function(e,n){const o=D(e)
return l(e,{title:"No selection yet",body:`§7Hold the §cZone Wand§7. ${H}\n\n`+(o?"§aThe Zone Wand is in your inventory now.\n\n":"§7You already have the Zone Wand.\n\n")+"§8Both clicks can be on the ground: leave §7Protect from sky to void§8 on and the zone still covers the air above and the ground below. A WorldEdit wand selection works here too.",buttons:[],back:()=>C(e,n)})}(e,n)}(e,n)},{text:"Around me\n§r§8a square around you",icon:"textures/ui/op",run:()=>async function(e,n){const o=await c(e,{title:"Zone Around Me",fields:[{key:"radius",type:"slider",label:"How far out from you, in blocks",min:5,max:250,value:30}]})
if(!o)return C(e,n)
const t=$(e.dimension,e.location,o.radius)
return G(e,{dimension:e.dimension,min:t.min,max:t.max},n)}(e,n)},{text:"Whole world\n§r§8outside plots and zones",icon:"textures/ui/worldsIcon",run:()=>async function(e,n){const o=await c(e,{title:"Whole World",fields:[{key:"allow",type:"toggle",label:"Players can build anywhere outside a zone\n§7Off: nobody can build except in their own plot or a zone they are allowed in.",value:w()}]})
return o?(g(o.allow),u(e,o.allow?"Building outside zones is allowed again.":"Building outside plots and zones is now blocked everywhere."),openZones(e,n)):C(e,n)}(e,n)}],back:()=>openZones(e,n)})}async function G(e,n,o,t={}){const{dimension:i,min:r,max:l}=n,d=t.retreat??(()=>C(e,o)),f=`${l.x-r.x+1} x ${l.z-r.z+1}`,y=await c(e,{title:"New Zone",fields:[{key:"name",type:"text",label:`Zone name §7(${f} blocks around ${m(r)})`,placeholder:"spawn"},{key:"full",type:"toggle",label:"Protect from sky to void\n§7Leave this on unless you only want the layer you marked.",value:B(e)},...I.map(e=>{return{key:e.flag,type:"toggle",label:e.label,value:(n=e,!1!==M[n.flag])}
var n})]})
if(!y)return d()
E(e,y.full)
const p=y.full?_(i,r,l):{min:r,max:l},h=W(y.name,i,p.min,p.max,y)
return h.ok?(t.zoneWand&&S(e,i.id),h.renamed&&s(e,`Spaces are not allowed in a zone name, so it was saved as §f${h.name}§7.`),u(e,`Zone "${h.name}" is live: §f${z(h.region)}§a.`),t.stay?void 0:J(e,h.name,o)):(a(e,h.error),d())}function J(n,o,t){const i=x(o)
if(!i)return a(n,"That zone no longer exists."),openZones(n,t)
const d=q(i),m=!!d&&P(d,i),f=`§7Stops: §f${z(i)}\n§7Size: §f${i.max.x-i.min.x+1} x ${i.max.z-i.min.z+1}§7 in §f${i.dim.replace("minecraft:","")}\n§7Height: §f${m?"sky to void":`${i.min.y} to ${i.max.y}`}\n§7Allowed to build: §f${i.ownerNames.join(", ")||"nobody except admins in creative"}\n§8PvP and damage rules are kept up with effects twice a second, not a hard block — see Rules.`,y=()=>J(n,o,t)
return l(n,{title:i.name,body:f,buttons:[{text:"Rules",icon:"textures/ui/gear",run:()=>async function(e,n,o){const t=x(n)
if(!t)return o()
const i=await c(e,{title:`${t.name}: Rules`,fields:[...I.map(e=>({key:e.flag,type:"toggle",label:e.label,value:j(t,e)})),{key:"enterMessage",type:"text",label:"Message when entering §7(blank = none)",value:t.flags.enterMessage??""},{key:"leaveMessage",type:"text",label:"Message when leaving §7(blank = none)",value:t.flags.leaveMessage??""}]})
return i?(k(n,i),v(n,"enterMessage",i.enterMessage||void 0),v(n,"leaveMessage",i.leaveMessage||void 0),u(e,`Saved. This zone now stops: §f${z(x(n))}§a.`),o()):o()}(n,o,y)},{text:"Who can build here",icon:"textures/ui/permissions_op_crown",run:()=>K(n,o,y)},{text:"Show outline",icon:"textures/ui/icon_recipe_construction",run:()=>function(n,o,t){if(o.dim!==n.dimension.id)return a(n,"That zone is in another dimension — teleport there first."),t()
const i={min:o.min,max:o.max,dimId:o.dim,until:e.currentTick+300}
return O.set(n.id,i),Y(n,i),s(n,"Showing this zone's edges for about 15 seconds. Only you can see them."),t()}(n,i,y)},{text:"Teleport there",icon:"textures/ui/worldsIcon",run:()=>function(e,n){const o=q(n)
return o?(e.teleport(T(o,n),{dimension:o}),void u(e,`Teleported to "${n.name}".`)):a(e,"That zone's dimension is not available.")}(n,i)},{text:"Resize to my selection",run:()=>async function(e,n,o){const t=x(n)
if(!t)return o()
const i=F(e)
if(!i){const n=D(e)
return a(e,"Mark the new area first: left-click one corner with the Zone Wand, right-click the opposite corner."+(n?" The wand is in your inventory now.":"")),o()}const r=q(t),s=!!r&&P(r,t),l=N(n,i.dimension,i.min,i.max,s)
return l.ok?(i.zoneWand&&S(e,i.dimension.id),u(e,s?"Zone moved onto your selection, still sky to void.":"Zone moved onto your selection.")):a(e,l.error),o()}(n,o,y)},{text:"§cDelete this zone",run:()=>async function(e,n,o){return await r(e,"Delete Zone",`§7Delete "${n}"? Everything it protects can be built on again straight away.`)?(h(n),u(e,`Zone "${n}" deleted.`),openZones(e,o)):J(e,n,o)}(n,o,t)}],back:()=>openZones(n,t)})}function K(e,o,t){const i=x(o)
if(!i)return a(e,"That zone no longer exists."),t()
const r=n.getAllPlayers().filter(e=>!i.owners.includes(e.id)),s=()=>K(e,o,t)
return l(e,{title:`${i.name}: Who can build`,body:(i.ownerNames.length?`§7Allowed: §f${i.ownerNames.join(", ")}`:"§7Nobody is allowed to build here yet.")+"\n§8Admins in creative can always build. Everyone else obeys the rules above.",buttons:[...i.owners.map((e,n)=>({text:`§cRemove ${i.ownerNames[n]}`,run:()=>(b(o,e),s())})),...r.map(e=>({text:`§aAllow ${e.name}`,run:()=>(p(o,e.id,e.name),s())}))],back:t})}export const zonesAdminMenu={text:"Protected Zones",icon:"textures/ui/worldsIcon",open:openZones}
L({main:e=>openZones(e,void 0),zone:(e,n)=>J(e,n,void 0),create:(e,n)=>G(e,n,void 0,{zoneWand:!0,stay:!0,retreat:()=>{}})})
