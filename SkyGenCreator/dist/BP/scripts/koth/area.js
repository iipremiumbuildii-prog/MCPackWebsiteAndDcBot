import{world as n}from"@minecraft/server"
import{menu as e,modal as o}from"../core/ui.js"
import{deleteRegion as r,getRegion as t,setPriority as i}from"../world/regions.js"
import{boxAround as a,cleanZoneName as c,createZone as m,FRESH_RULES as s,landingSpot as u}from"../world/zones.js"
import{clearZoneSelection as d,getZoneSelection as p,giveZoneWandIfMissing as l,ZONE_WAND_HELP as x}from"../world/zonewand.js"
export const HEADROOM=3
export const ZONE_PRIORITY=10
export const HILL_RULES={...s,pvp:!0,invincible:!0}
export const SAFE_RULES={...s,pvp:!1,invincible:!1}
export function wandArea(n){const e=p(n)
if(!e)return
const o=e.dimension.heightRange.max-1
return{dimension:e.dimension,min:e.min,max:{...e.max,y:Math.min(o,e.max.y+3)},fromWand:!0}}export function aroundArea(n,e){const o=a(n.dimension,n.location,e)
return{dimension:n.dimension,min:o.min,max:o.max,fromWand:!1}}export function sizeText(n){return`${n.max.x-n.min.x+1} x ${n.max.z-n.min.z+1}`}export function pickArea(n,{what:r,radius:t,back:i,done:a}){const c=()=>pickArea(n,{what:r,radius:t,back:i,done:a}),m=wandArea(n)
return e(n,{title:`Where is the ${r}?`,body:"§7Pick how to mark it out. You never have to type coordinates.",buttons:[{text:m?`From my wand selection\n§r§8${sizeText(m)} blocks`:"From my wand selection\n§r§8two Zone Wand clicks",icon:"textures/ui/icon_recipe_construction",run:()=>{const o=wandArea(n)
return o?a(o):function(n,o,r){const t=l(n)
return e(n,{title:"No selection yet",body:`§7Hold the §cZone Wand§7. §fLeft-click§7 one corner of the ${o} and §fright-click§7 the opposite corner (click the floor blocks - the area covers them and 3 blocks of standing room above), then come back here.\n\n`+(t?"§aThe Zone Wand is in your inventory now.\n\n":"§7You already have the Zone Wand.\n\n")+`§8${x}`,buttons:[],back:r})}(n,r,c)}},{text:"Around me\n§r§8a square around you",icon:"textures/ui/op",run:async()=>{const e=await o(n,{title:`${r} around me`,fields:[{key:"radius",type:"slider",label:"How far out from you, in blocks",min:t[0],max:t[1],value:t[2]}]})
return e?a(aroundArea(n,e.radius)):c()}}],back:i})}export function protectArea(n,e,o,r){const a=function(n,e){const o=String(e??"").toLowerCase().replace(/§./g,"").replace(/[^a-z0-9]+/g,"_").replace(/^_+|_+$/g,"").slice(0,20),r=c(`${n}_${o||"area"}`)
if(!t(r))return r
for(let n=2;n<1e3;n++)if(!t(`${r}_${n}`))return`${r}_${n}`
return`${r}_${Date.now()%1e5}`}(n,e),s=m(a,o.dimension,o.min,o.max,r)
return s.ok?(i(s.name,10),{ok:!0,name:s.name}):{ok:!1,error:s.error}}export function useUpWand(n,e){e.fromWand&&d(n,e.dimension.id)}export function unprotect(n){n&&t(n)&&r(n)}export function cleanName(n,e=24){return String(n??"").replace(/[\r\n\t]+/g," ").replace(/§./g,"").trim().slice(0,e)}export function whereText(n){const e=Math.floor((n.min.x+n.max.x)/2),o=Math.floor((n.min.z+n.max.z)/2)
return`${e}, ${n.min.y}, ${o} in the ${String(n.dim).replace("minecraft:","").replace("_"," ")}`}export function destOf(e){const o=n.getDimension(e.dim)
return{dim:e.dim,pos:u(o,e),rot:{x:0,y:0}}}