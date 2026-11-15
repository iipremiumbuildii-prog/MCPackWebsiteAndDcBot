import{system as t,world as e}from"@minecraft/server"
import{every as o,onInteractBefore as n,onItemUseBefore as r,PRIORITY as i,warnThrottled as c}from"../core/events.js"
import{isAdmin as s}from"../core/perm.js"
import{flow as a}from"../core/ui.js"
import{currentScene as p,distance as f,lookVector as m,takeArmed as l}from"./data.js"
import{openCinemaFor as u}from"./editor.js"
import{isWatching as d}from"./play.js"
import{recordHere as y,setFocusHere as h}from"./record.js"
export const CAMERA_WAND_ID="sg:camera_wand"
const A=new Map
function _(e){const o=t.currentTick
if(o-(A.get(e.id)??-100)<8)return
A.set(e.id,o)
const n=e.isSneaking
t.run(()=>function(t,e){if(!t.isValid||d(t))return
if(e)return void a(t,t=>u(t))
const o=l(t)
o?h(t,o):y(t)}(e,n))}function g(t){try{const e=t.getComponent("minecraft:inventory")?.container
return e?.getItem(t.selectedSlotIndex)?.typeId===CAMERA_WAND_ID}catch{return!1}}const x=(t,e,o=1)=>({x:t.x+e.x*o,y:t.y+e.y*o,z:t.z+e.z*o})
function D(t,e){const o=f(t,e)||1
return{x:(e.x-t.x)/o,y:(e.y-t.y)/o,z:(e.z-t.z)/o}}export function pathParticles(t){const e=t.points,o="focus"===t.options.look?t.options.focus:void 0,n=e.map(t=>["minecraft:villager_happy",t.pos])
o&&n.push(["minecraft:heart_particle",o])
for(const t of e){const e=o?D(t.pos,o):m(t.rot)
for(const o of[.6,1.2,1.8])n.push(["minecraft:basic_flame_particle",x(t.pos,e,o)])}let r=0
for(let t=1;t<e.length;t++)r+=f(e[t-1].pos,e[t].pos)
const i=120-n.length
if(i>0&&r>0){const t=Math.max(1,r/i)
for(let o=1;o<e.length;o++){const r=e[o-1].pos,i=f(r,e[o].pos),c=D(r,e[o].pos)
for(let e=t;e<i;e+=t)n.push(["minecraft:endrod",x(r,c,e)])}}return n.slice(0,120)}function I(t,e){try{for(const[o,n]of pathParticles(e))t.spawnParticle(o,n)}catch(t){c("cinema.wand.particles",t)}}export function initCameraWand(){r(i.WAND,t=>{if(t.itemStack?.typeId!==CAMERA_WAND_ID)return!1
const e=t.source
return!!s(e)&&(_(e),!0)},"cinema.wand.itemUse"),n(i.WAND,t=>!(t.itemStack?.typeId!==CAMERA_WAND_ID||!t.isFirstEvent||!s(t.player)||(_(t.player),1)),"cinema.wand.interact"),o(10,"cinema.wand.path",()=>{for(const t of e.getAllPlayers()){if(!g(t)||!s(t)||d(t))continue
const e=p(t)
e&&e.dim===t.dimension.id&&e.points.length&&I(t,e)}}),e.afterEvents.playerLeave.subscribe(t=>A.delete(t.playerId))}