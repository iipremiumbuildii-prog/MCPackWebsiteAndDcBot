import{world as r}from"@minecraft/server"
import{Store as t}from"../core/db.js"
import{every as e,safe as o,warnThrottled as n}from"../core/events.js"
import{info as i}from"../core/ui.js"
import{buildItem as a}from"./kits.js"
const c="sg:bp"
export function takeBackpack(r){const t=r.getDynamicProperty(c)
if("number"!=typeof t)return[]
let e,o=""
for(let e=0;e<t;e++){const t=r.getDynamicProperty(`${c}#${e}`)
"string"==typeof t&&(o+=t)}try{const r=JSON.parse(o)
e=Array.isArray(r?.items)?r.items:[]}catch(t){return n("perks.retired.backpack",`${r.name}'s old backpack could not be read, left untouched: ${t}`),[]}for(let e=0;e<t;e++)r.setDynamicProperty(`${c}#${e}`,void 0)
return r.setDynamicProperty(c,void 0),e}function s(r,t){const e=r.getComponent("minecraft:inventory")?.container,o=e?e.addItem(t):t
o&&r.dimension.spawnItem(o,r.location)}export function returnBackpack(r){let t=0
for(const e of takeBackpack(r)){const o=a(e)
if(o)try{s(r,o),t+=o.amount}catch(r){n("perks.retired.backpack.give",r)}}return t&&i(r,`Backpacks were removed from this server. The §f${t}§7 item(s) in yours are back in your inventory.`),t}r.afterEvents.playerSpawn.subscribe(o("perks.retired.spawn",r=>{r.initialSpawn&&returnBackpack(r.player)}))
const p=new t("graves",()=>({list:[]}))
export function oldGraveList(){return p.data.list}function f(r,t){try{return!!r.getBlock(t)}catch{return!1}}export function dropOldGraves(){const t=p.data.list
if(!Array.isArray(t)||!t.length)return 0
let e=0
for(const o of[...t]){let i
try{i=r.getDimension(o.dim)}catch{continue}if(o.pos&&f(i,o.pos)){t.splice(t.indexOf(o),1),p.flush()
try{for(const r of i.getEntities({type:"sg:hologram",tags:[`sggrave:${o.id}`]}))r.remove()}catch(r){n("perks.retired.grave.label",r)}for(const r of o.items??[]){const t=a(r)
if(t)try{i.spawnItem(t,o.pos)}catch(r){n("perks.retired.grave.drop",r)}}e++}}return e}export function initRetired(){for(const t of r.getAllPlayers())try{returnBackpack(t)}catch(r){n("perks.retired.init",r)}e(100,"perks.retired.graves",dropOldGraves)}