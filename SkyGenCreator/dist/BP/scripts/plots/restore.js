import{GROUND_DEPTH as e,isCellSlot as r,areaBox as o,bottomOf as n,cellBox as i,centredArea as s,reachBox as t,topOf as l,validArea as a}from"./cells.js"
import{airSteps as m,clearSlabSteps as u,dimensionOf as c,evacuate as f,removeEntities as d,slotLoaded as x,stampSteps as y,tilesFit as z,tilesTop as p}from"./blockops.js"
import{presetOf as g,presetTileId as k}from"./presets.js"
import{genTileId as v,isAreaSave as h,isCellSave as b,placeGeneration as j}from"./saves.js"
import{dropGensIn as w,restoreGens as O}from"./saves_gens.js"
import{freeStateOf as Y,freeTileId as A,placeTemplate as I,placeTemplateAt as M,stateBox as F}from"./states.js"
import{layDenyRing as S}from"./upgrade_build.js"
import{baseArea as $,cfg as B,plotName as D,plotSize as _,setBuildArea as C,touch as N}from"./plots.js"
export function saveArea(e){return a(e?.area)??s(e?.size?.x??1,e?.size?.z??1)}export function saveFloor(r){return Number.isInteger(r?.y0)?r.y0:-(e-1)}export function saveDepth(r){return Math.max(0,-saveFloor(r)-(e-1))}export function saveOrigin(e,r){if(b(e))return i(r).min
const o=saveArea(e)
return{x:r.cell.x+o.x0,y:r.groundY+saveFloor(e),z:r.cell.z+o.z0}}export function boxOriginIn(e,r){const o=Math.max(0,Math.floor(B().layersBelowClick??0)),i=s(r.x,r.z)
return{x:e.cell.x+i.x0,y:Math.max(n(e.groundY),e.groundY-o),z:e.cell.z+i.z0}}export function*restoreSteps(e,o){const s=c(e)
if(!s)return{ok:!1,reason:"dimension"}
if(!x(e))return{ok:!1,reason:"unloaded"}
const l=t(e)
let a
if(f(e,o??`§e${D(e)}§7 is being cleared, so you were sent to spawn.`,l),d(e,l),w(e),yield,r(e))if(g(e)){const r=g(e),o=yield*y(s,i(e),r.tiles,e=>k(r.id,r.gen,e),!1)
if(!o.ok)return{ok:!1,reason:"error",error:o.error}
a={ok:!0,state:!0,preset:r.name}}else{const r=Y(e,"cell"),o=Y(e,"area")
if(r){const o=yield*y(s,i(e),r.tiles,o=>A(e.id,r.gen,o,"cell"),!1)
if(!o.ok)return{ok:!1,reason:"error",error:o.error}}else yield*u(s,{min:{...e.min},max:{...e.max}})
if(o){const r=F(e,o,"area"),n=yield*y(s,r,o.tiles,r=>A(e.id,o.gen,r,"area"),!1)
if(!n.ok)return{ok:!1,reason:"error",error:n.error}}a=r||o?{ok:!0,state:!0,cell:!!r,area:!!o}:{ok:!0,template:(yield*M(_(),boxOriginIn(e,_()),s)).placed>0}}else yield*m(s,e),a={ok:!0,template:(yield*I(e,s)).placed>0}
return r(e)&&l.min.y<n(e.groundY)&&(yield*u(s,{min:l.min,max:{...l.max,y:n(e.groundY)-1}})),e.clean=!0,!e.ownerId&&r(e)&&C(e,$(e),0),N(),a}export function homeFor(e,o,n){if(!e?.home)return
if(!r(o)||"cell"===e.homeAt)return{...e.home}
const s=i(o).min
return{x:n.x+e.home.x-s.x,y:n.y+e.home.y-s.y,z:n.z+e.home.z-s.z}}export function saveMismatch(e,n){if(!e?.gen)return
if(h(e)||b(e)){if(!r(n))return"cell"
const s=h(e)?o(n,saveArea(e),e.level):i(n)
return z(s,e.tiles)?p(saveOrigin(e,n),e.tiles)>l(n.dim)?"height":void 0:"size"}if(r(n))return e.size&&boxOriginIn(n,e.size).y+e.size.y-1>l(n.dim)?"height":void 0
const s=n.max.x-n.min.x+1,t=n.max.y-n.min.y+1,a=n.max.z-n.min.z+1
return e.size&&e.size.x===s&&e.size.y===t&&e.size.z===a?void 0:"size"}export function*placeSaveSteps(e,n){const t=c(e)
if(!t)return{ok:!1,reason:"dimension"}
if(!x(e))return{ok:!1,reason:"unloaded"}
const l=saveMismatch(n,e)
if(l)return{ok:!1,reason:l,size:n?.size}
let u=e.min
if(n?.gen&&h(n)){if(!e.clean){const r=yield*restoreSteps(e)
if(!r.ok)return r}const r=saveArea(n),s=o(e,r,n.level)
f(e,`§e${D(e)}§7 is being loaded, so you were sent to spawn.`,s),d(e,s),w(e),yield
const l=yield*y(t,s,n.tiles,e=>v(n,e),!0,saveOrigin(n,e))
if(!l.ok)return{ok:!1,reason:"error",error:l.error}
u=i(e).min,C(e,r,n.level??0),S(t,s,e.groundY,saveDepth(n))}else if(n?.gen&&b(n)){const r=i(e)
f(e,`§e${D(e)}§7 is being loaded, so you were sent to spawn.`),d(e),w(e),yield
const o=yield*y(t,r,n.tiles,e=>v(n,e),!0)
if(!o.ok)return{ok:!1,reason:"error",error:o.error}
u=r.min,C(e,a(n.area)??$(e),n.level??0)}else{if(!e.clean){const r=yield*restoreSteps(e)
if(!r.ok)return r}if(n?.gen&&r(e)){u=boxOriginIn(e,n.size)
const r={min:u,max:{x:u.x+n.size.x-1,y:u.y+n.size.y-1,z:u.z+n.size.z-1}}
yield*m(t,r)
const o=yield*j(n,u,t)
if(!o.ok)return{ok:!1,reason:"error",error:o.error}
C(e,s(n.size.x,n.size.z),0),S(t,e,e.groundY)}else if(n?.gen){const r=yield*j(n,e.min,t)
if(!r.ok)return{ok:!1,reason:"error",error:r.error}}else r(e)&&C(e,$(e),0)}return n?.gen&&O(n,e,"cell"===n.gensAt&&r(e)?i(e).min:u),{ok:!0,home:homeFor(n,e,u)}}export function buildBoxOf(e,r,n=e.level){return o(e,r,n)}