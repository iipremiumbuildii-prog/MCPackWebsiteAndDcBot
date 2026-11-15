import{StructureSaveMode as e,world as t}from"@minecraft/server"
import{Store as r}from"../core/db.js"
import{warnThrottled as o}from"../core/events.js"
import{safeDelete as n}from"../we/struct.js"
import{captureSlabsSteps as a,placeTilesSteps as s}from"./blockops.js"
import{areaBox as l,cellBox as c,isCellSlot as f,sizeOfBox as i,tilesIn as p,validArea as u}from"./cells.js"
import{presetOf as d}from"./presets.js"
import{baseArea as m,listPlots as g,sizeKey as h,sizeOfSlot as x}from"./plots.js"
export const TEMPLATE_PREFIX="sgplot:tpl_"
export const FREE_PREFIX="sgplotfree:"
export const STATE_KINDS=["cell","area"]
const S=new r("plottpl",()=>({})),E={cell:new r("plotfree",()=>({})),area:new r("plotfreearea",()=>({}))}
export function freeTileId(e,t,r,o="cell"){return`${FREE_PREFIX}${e}${"area"===o?"a":""}_g${t}_${r}`}function T(e,t,r){const o=[]
for(let n=0;n<Math.max(1,t?.tiles?.length??0);n++)o.push(freeTileId(e,t.gen,n,r))
return o}export function freeStateOf(e,t="cell"){const r=E[t]?.data[e?.id]
if(r?.gen&&f(e)&&r.groundY===e.groundY&&r.cell?.x===e.cell.x&&r.cell?.z===e.cell.z)return r}export function hasFreeState(e,t="cell"){return!!freeStateOf(e,t)}export function stateBox(e,t,r){return"area"!==r?c(e):l(e,u(t?.area)??m(e))}export function*captureFreeState(e,t,r="cell"){if(!f(e))return{ok:!1,error:"that space is closer than 64 blocks to another one (legacy)"}
const s=E[r]
if(!s)return{ok:!1,error:`unknown state "${r}"`}
const p=s.data[e.id],u=(p?.gen??0)+1,d="area"===r?m(e):void 0,g="area"===r?l(e,d):c(e),h=[]
try{yield*a(t,g,t=>freeTileId(e.id,u,t,r),!1,h)}catch(e){for(const e of h)n(e.id)
return o("plots.captureFreeState",e),{ok:!1,error:`${e}`}}if(s.data[e.id]={gen:u,tiles:h.map(e=>({off:e.off,size:e.size})),size:i(g),groundY:e.groundY,cell:{...e.cell},area:d,savedAt:Date.now()},s.flush(),p?.gen)for(const t of T(e.id,p,r))n(t)
return{ok:!0,slabs:h.length}}export function deleteFreeState(e,t){let r=!1
for(const o of t?[t]:STATE_KINDS){const t=E[o],a=t?.data[e]
if(a){if(a.gen)for(const t of T(e,a,o))n(t)
delete t.data[e],t.flush(),r=!0}}return r}export function spacesWithoutState(){return g().filter(e=>f(e)&&!freeStateOf(e)&&!d(e))}function F(){return S.data}export function templateFor(e){return F()[h(e)]}function k(e,t){return`sgplot:tpl_${e}_${t}`}export function captureTemplate(r,o,a=r){const s=x(a),l=h(s),c=p(a,o)
if(!c.length)return{ok:!1,error:"that box is outside the world's height"}
const f=[]
try{for(let r=0;r<c.length;r++){const a=k(l,r)
n(a),t.structureManager.createFromWorld(a,o,c[r].from,c[r].to,{saveMode:e.World,includeEntities:!1}),f.push(a)}}catch(e){for(const e of f)n(e)
return{ok:!1,error:`${e}`}}return F()[l]={size:s,tiles:c.map(e=>({off:e.off,size:e.size})),savedAt:Date.now()},S.save(),{ok:!0,size:s}}export function deleteTemplate(e){const t=h(e),r=F()[t]
if(!r)return!1
for(let e=0;e<r.tiles.length;e++)n(k(t,e))
return delete F()[t],S.save(),!0}export function*placeTemplateAt(e,t,r){const o=h(e),n=F()[o]
return n?yield*s(r,t,n.tiles,e=>k(o,e),!1):{ok:!0,placed:0}}export function*placeTemplate(e,t){return yield*placeTemplateAt(x(e),e.min,t)}export function templateCount(){return Object.keys(F()).length}export function templateIds(){const e=new Set
for(const[t,r]of Object.entries(F()))for(let o=0;o<r.tiles.length;o++)e.add(k(t,o))
return e}export function initStates(e){const t=new Set(g().map(e=>String(e.id))),r=new Set
for(const e of STATE_KINDS){for(const r of Object.keys(E[e].data))t.has(String(r))||deleteFreeState(r,e)
for(const[t,o]of Object.entries(E[e].data))if(o.gen)for(const n of T(t,o,e))r.add(n)}let o=0
for(const t of e)t.startsWith(FREE_PREFIX)&&!r.has(t)&&(n(t),o++)
return o}