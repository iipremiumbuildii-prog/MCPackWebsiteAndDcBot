import{StructureSaveMode as e,world as t}from"@minecraft/server"
import{Store as n}from"../core/db.js"
import{warnThrottled as r}from"../core/events.js"
import{safeDelete as o}from"../we/struct.js"
import{captureSlabsSteps as s,placeTilesSteps as i}from"./blockops.js"
import{areaOf as a,isCellSlot as l,saveBoxOf as f,sizeOfBox as u,tilesIn as c}from"./cells.js"
import{cfg as d}from"./plots.js"
import{initPresets as p,PRESET_PREFIX as g}from"./presets.js"
import{initStates as m,templateCount as h,templateIds as v}from"./states.js"
export const SAVE_PREFIX="sgplot:"
const x=new n("plotsaves",()=>({}))
let S
function M(){return x.data}export function flushSaves(){S=void 0,x.flush()}export function manifestOf(e){return M()[e]}export function hasSave(e){const t=manifestOf(e)
return!!t&&!!t.gen}export function allManifests(){return Object.values(M())}export function isCellSave(e){return"cell"===e?.fmt}export function isAreaSave(e){return"area"===e?.fmt}function w(e){const t=String(e).toLowerCase().replace(/[^a-z0-9_]/g,"_").slice(0,24)||"p",n=new Set(allManifests().map(e=>e.sid))
if(!n.has(t))return t
for(let e=2;e<1e3;e++)if(!n.has(`${t}_${e}`))return`${t}_${e}`
return`${t}_${Date.now().toString(36)}`}export function ensureManifest(e,t){let n=M()[e]
return n||(n={id:e,sid:w(e),name:t,gen:0,size:void 0,tiles:[],trusted:[],home:void 0,gens:[],created:Date.now(),savedAt:0,slot:void 0,rules:{visitors:!1!==d().defaultVisitors}},M()[e]=n,flushSaves()),t&&n.name!==t&&(n.name=t),n}export function genTileId(e,t,n=e.gen){return`sgplot:${e.sid}_g${n}_${t}`}function y(e,t){const n=Math.max(1,e.tiles?.length??1),r=[]
for(let o=0;o<n;o++)r.push(genTileId(e,o,t))
return r}export function*writeGeneration(n,i,{includeEntities:d=!0}={}){const p=ensureManifest(n.ownerId,n.ownerName),g=l(n),m=f(n),h=(p.gen??0)+1,v=[]
try{if(g)yield*s(i,m,e=>genTileId(p,e,h),d,v)
else for(const n of c(m,i)){const r=genTileId(p,v.length,h)
o(r),t.structureManager.createFromWorld(r,i,n.from,n.to,{saveMode:e.World,includeEntities:d}),v.push({id:r,off:n.off,size:n.size}),yield}}catch(e){for(const e of v)o(e.id)
return r("plots.writeGeneration",e),{ok:!1,error:`${e}`}}const x=p.gen?y(p,p.gen):[]
p.gen=h,p.tiles=v.map(e=>({off:e.off,size:e.size})),p.size=u(m),g?(p.fmt="area",p.area=a(n),p.level=n.level??0,p.y0=m.min.y-n.groundY,p.homeAt="cell"):(delete p.fmt,delete p.area,delete p.y0,delete p.homeAt),p.trusted=(n.trusted??[]).map(e=>({id:e.id,name:e.name})),p.home=n.home?{...n.home}:void 0,p.savedAt=Date.now(),p.name=n.ownerName??p.name,flushSaves(),yield
for(const e of x)o(e)
return{ok:!0,gen:h}}export function*placeGeneration(e,t,n){return e?.gen?yield*i(n,t,e.tiles,t=>genTileId(e,t),!0):{ok:!0,placed:0}}export function moveManifest(e,t){const n=M()[e]
if(!n)return
const r=M()[t]
return r?.paid&&(n.paid=!0),delete M()[e],n.id=t,M()[t]=n,flushSaves(),n}export function swapManifests(e,t){const n=M()[e],r=M()[t]
delete M()[e],delete M()[t],n&&(n.id=t,M()[t]=n),r&&(r.id=e,M()[e]=r),flushSaves()}export function takeParkedGens(e){const t=M()[e]
if(!t)return[]
const n=t.gensLive?[]:(t.gens??[]).map(e=>e.r)
return t.gens=[],t.gensLive=!1,flushSaves(),n}export function deleteSave(e){const t=M()[e]
if(!t)return 0
let n=0
const r=Math.max(8,t.tiles?.length??1)
for(let e=1;e<=(t.gen??0);e++)for(let s=0;s<r;s++)o(genTileId(t,s,e)),e===t.gen&&s<Math.max(1,t.tiles?.length??1)&&n++
return delete M()[e],flushSaves(),n}export function parkedGensOf(e){if(!S){S=new Map
for(const e of allManifests())if(!e.gensLive)for(const t of e.gens??[]){const e=t.r?.o
e&&S.set(e,(S.get(e)??0)+1)}}return S.get(e)??0}export function initSaves(){M(),S=void 0
let e=[]
try{e=t.structureManager.getWorldStructureIds()}catch(e){return r("plots.initSaves",e),0}const n=function(){const e=v()
for(const t of allManifests())if(t.gen)for(const n of y(t,t.gen))e.add(n)
return e}()
let s=0
for(const t of e)t.startsWith("sgplot:")&&!n.has(t)&&(o(t),s++)
return s+=m(e),s+=p(e),s&&console.warn(`[SkyGen] plots: removed ${s} orphaned plot structure(s).`),s}export function storageOverview(){let e=0
try{e=t.structureManager.getWorldStructureIds().filter(e=>e.startsWith("sgplot:")||e.startsWith("sgplotfree:")||e.startsWith(g)).length}catch{e=-1}const n=allManifests(),r=n.filter(e=>e.gen),o=r.reduce((e,t)=>e+(t.tiles??[]).reduce((e,t)=>e+t.size.x*t.size.y*t.size.z,0),0)
return{players:n.length,saved:r.length,structures:e,templates:h(),blocks:o,parked:n.reduce((e,t)=>e+(t.gensLive?0:t.gens?.length??0),0),oldFormat:r.filter(e=>!isAreaSave(e)).length}}