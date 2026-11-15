import{EquipmentSlot as e,ItemStack as r,system as t,world as n}from"@minecraft/server"
import{safe as o,warnThrottled as a}from"../core/events.js"
import{info as i,ok as s}from"../core/ui.js"
import{CLASSES as c,classById as f}from"./data.js"
import{gearPieces as u,pieceName as p,rungReached as m}from"./gear_pieces.js"
import{carries as l,giveStack as g,makeWeapon as d}from"./items.js"
import{addClassGear as y,classGear as h,getClassId as v,getClassState as k,onClassChange as w,onClassEvent as j}from"./state.js"
import{isTester as G}from"./testers.js"
const $=["Head","Chest","Legs","Feet"],b=new Map
let E
function q(e){if(!E){E=new Map
for(const e of c)for(const r of u(e))"armor"!==r.kind||E.has(r.id)||E.set(r.id,e.id)}return e?E.get(e):void 0}function x(e){try{return e.getComponent("minecraft:equippable")}catch{return}}function C(r,t){if(l(r,t))return!0
const n=x(r)
if(!n)return!1
for(const r of[...$,"Offhand"])if(n.getEquipment(e[r])?.typeId===t)return!0
return!1}function S(e,t,n){try{return g(e,function(e,t){if(t===e.weapon?.id)return d(e)
const n=new r(t,1)
return n.setLore([`${e.color}${e.name} only`]),n}(t,n)),!0}catch(e){return a("classes.gear.give",e),!1}}export function earnedGear(e){const r=k(e),t=f(r?.id)
return t?u(t).filter(e=>m(e.at,r)).map(e=>e.id):[]}export function grantGear(e){const r=f(v(e))
if(!r?.gear)return[]
const t=new Set(h(e)),n=[...new Set(earnedGear(e))].filter(e=>!t.has(e)).filter(t=>C(e,t)||S(e,r,t))
return n.length?(y(e,n),s(e,`${r.color}${r.name}§a gear earned: §f${n.map(p).join("§7, §f")}§a (the Class Armory in My Class gives lost pieces back).`),n):[]}export function regiveGear(e){const r=f(v(e))
if(!r?.gear)return{ok:!1,error:"Your class has no armory."}
const t=h(e)
if(!t.length)return{ok:!1,error:"You have not earned any gear yet."}
const n=t.filter(r=>!C(e,r))
if(!n.length)return{ok:!1,error:"You already have every piece you have earned."}
const o=n.filter(t=>S(e,r,t))
return o.length?{ok:!0,given:o}:{ok:!1,error:"That gear is not in this pack."}}export function checkArmor(r){const n=x(r)
if(!n)return 0
const o=v(r)
let s,c=0
for(const t of $){const i=e[t],f=n.getEquipment(i),u=q(f?.typeId)
if(u&&u!==o&&!G(r)){n.setEquipment(i,void 0)
try{g(r,f)}catch(e){a("classes.gear.armor",e),n.setEquipment(i,f)
continue}c++,s=u}}if(c){const e=t.currentTick
if(e-(b.get(r.id)??-200)>=200){b.set(r.id,e)
const t=f(s)
i(r,`§cOnly the ${t.color}${t.name}§c can wear that armour - it is in your inventory (or at your feet).`)}}return c}export function initGear(){j((e,r)=>{"unlock"!==r&&"level"!==r||grantGear(e)}),w((e,r,t)=>{t&&grantGear(e)}),n.afterEvents.playerSpawn.subscribe(o("classes.gear.spawn",e=>e.initialSpawn&&grantGear(e.player))),n.afterEvents.playerLeave.subscribe(e=>b.delete(e.playerId))}