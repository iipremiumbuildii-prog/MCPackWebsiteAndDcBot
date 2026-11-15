import{ItemStack as e,system as t,world as n}from"@minecraft/server"
import{onItemUseBefore as o,PRIORITY as r,safe as i,warnThrottled as s}from"../core/events.js"
import{err as a,info as c,ok as u}from"../core/ui.js"
import{CLASSES as p,classById as l}from"./data.js"
import{gearPieces as f,isGearWeapon as d}from"./gear_pieces.js"
import{getClassId as m,getClassState as g,onClassChange as k,onClassEvent as w}from"./state.js"
import{isTester as I}from"./testers.js"
export const SIGIL_ID="sg:class_sigil"
export const SHRINE_TOOL_ID="sg:class_shrine_tool"
let y
export function weaponClassOf(e){return e?function(){if(!y){y=new Map
for(const e of p){e.weapon?.id&&y.set(e.weapon.id,e.id)
for(const t of f(e))"weapon"!==t.kind||y.has(t.id)||y.set(t.id,e.id)}}return y}().get(e):void 0}function h(e){try{return e.getComponent("minecraft:inventory")?.container?.getItem(e.selectedSlotIndex)}catch{return}}export function carries(e,t){const n=e.getComponent("minecraft:inventory")?.container
if(!n)return!1
for(let e=0;e<n.size;e++)if(n.getItem(e)?.typeId===t)return!0
return!1}export function giveStack(e,t){const n=e.getComponent("minecraft:inventory")?.container,o=n?n.addItem(t):t
return o&&e.dimension.spawnItem(o,e.location),!o}function v(e,t="§7"){const n=[]
for(const o of e??[]){let e=""
for(const r of String(o).split(/\s+/).filter(Boolean)){const o=e?`${e} ${r}`:r
o.length+t.length>48&&e?(n.push(t+e),e=r.slice(0,48-t.length)):e=o.slice(0,48-t.length)}e&&n.push(t+e)}return n.slice(0,18)}export function makeWeapon(t){const n=new e(t.weapon.id,1)
return n.setLore([...v(t.weapon.lore),`${t.color}${t.name} only`]),n}export function giveWeapon(e){const t=g(e)
if(!t)return{ok:!1,error:"You are not in a class."}
const n=l(t.id)
if(!t.unlocked.weapon)return{ok:!1,error:"Your class weapon unlocks when Act II is done."}
if(!n.weapon?.id)return{ok:!1,error:"This class has no weapon."}
if(carries(e,n.weapon.id))return{ok:!1,error:`You already carry ${n.weapon.name}§r§c.`}
try{giveStack(e,makeWeapon(n))}catch(e){return s("classes.weapon",e),{ok:!1,error:"That weapon is not in this pack (run tools/gen_class_weapons.mjs)."}}return{ok:!0}}export function giveSigil(t){if(!m(t))return{ok:!1,error:"You are not in a class."}
if(carries(t,SIGIL_ID))return{ok:!1,error:"You already carry an Oath Sigil."}
const n=new e(SIGIL_ID,1)
return n.setLore(["§7Hold it and use it to cast","§7your class abilities."]),giveStack(t,n),{ok:!0}}export function giveShrineTool(t){const n=new e(SHRINE_TOOL_ID,1)
n.setLore(["§7Admins: tap a block to make it","§7a class's Ancient Shrine."]),giveStack(t,n)}const S=new Map
function _(e,t){const n=weaponClassOf(t)
return n&&n!==m(e)&&!I(e)?n:void 0}function x(e,n,o){const r=l(n),i=S.get(e.id),s=t.currentTick
if(i?.id===n&&s-i.tick<200)return
S.set(e.id,{id:n,tick:s})
const a=o&&o===r.weapon?.id?r.weapon.name:"this"
c(e,`§cOnly the ${r.color}${r.name}§c can wield ${a}§r§c - it does nothing in your hands.`)}export function checkHeld(e){const t=h(e)?.typeId,n=_(e,t)
n?x(e,n,t):S.get(e.id)?.id&&S.set(e.id,{id:void 0,tick:0})}function O(e){const n=e.damageSource?.damagingEntity
if("minecraft:player"!==n?.typeId)return
const o=h(n)?.typeId,r=_(n,o)
r&&(e.cancel=!0,t.run(()=>n.isValid&&x(n,r,o)))}export function initItems(){const e=n.beforeEvents
e.entityHurt&&e.entityHurt.subscribe(i("classes.weapon.hurt",O)),n.afterEvents.playerLeave.subscribe(e=>S.delete(e.playerId)),w((e,t,n)=>{if("unlock"!==t||"weapon"!==n?.what)return
const o=l(n.id)
if(d(o,o?.weapon?.id))return
const r=giveWeapon(e)
r.ok||a(e,r.error)}),k((e,t,n)=>{n&&n!==t&&giveSigil(e).ok&&u(e,"Your §eOath Sigil§a is in your inventory: use it to cast.")})}o(r.TOOLS,e=>{const n=_(e.source,e.itemStack?.typeId)
if(!n)return!1
e.cancel=!0
const o=e.source,r=e.itemStack?.typeId
return t.run(()=>o.isValid&&x(o,n,r)),!0},"classes.weapon.use")
