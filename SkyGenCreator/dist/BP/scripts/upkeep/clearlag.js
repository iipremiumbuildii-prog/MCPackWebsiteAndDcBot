import{system as e,world as t}from"@minecraft/server"
import{command as r}from"../core/cmd.js"
import{every as n,warnThrottled as o}from"../core/events.js"
import{isGenItem as a}from"../core/genitem.js"
import{modal as i}from"../core/ui.js"
import{commas as s,DIM_IDS as c,duration as l}from"../core/util.js"
import{isBossGate as p}from"../bosses/gate_ids.js"
import{suspendHud as m}from"../hud/hud.js"
import{regionAt as u}from"../world/regions.js"
import{clearlagSettings as d,setClearlag as f}from"./store.js"
import{broadcast as g,HOSTILE_MOB_TYPES as v,now as y}from"./util.js"
const b=[60,30,10,3,2,1],k=()=>{const e=d(),t=["minecraft:item"]
return e.clearXp&&t.push("minecraft:xp_orb"),e.clearArrows&&t.push("minecraft:arrow"),t},h=new Set(["minecraft:item","minecraft:xp_orb","minecraft:arrow"]),w=new Map
t.afterEvents.entitySpawn.subscribe(t=>{try{const r=t.entity
r?.isValid&&h.has(r.typeId)&&w.set(r.id,e.currentTick)}catch(e){o("upkeep.clearlag.trackSpawn",e)}}),t.afterEvents.entityRemove.subscribe(e=>w.delete(e.removedEntityId))
export function removable(t,r,n){if(p(t))return!1
if(t.nameTag)return!1
if(n.respectZones)try{if(u(r,t.location))return!1}catch(e){o("upkeep.clearlag.zone",e)}const i=function(t){const r=w.get(t.id)
return void 0===r?void 0:(e.currentTick-r)/20}(t)
return!(void 0!==i&&i<n.keepAgeSeconds||"minecraft:item"===t.typeId&&function(e,t){if(!t.keepGenItems)return!1
try{const t=e.getComponent("minecraft:item")?.itemStack
return!!t&&a(t)}catch{return!1}}(t,n))}let M,S=!1
let A=new Set
function x(e){M=y()+1e3*e,A=new Set(b.filter(t=>t>e))}function j(){M=void 0,A=new Set}function I(e){const r=e>3?`§eClear Lag in §f${e}§e seconds.`:`§c${e}...`
g(r)
for(const e of t.getAllPlayers())try{m(e,25),e.onScreenDisplay.setActionBar(r)}catch(e){o("upkeep.clearlag.actionbar",e)}}n(20,"upkeep.clearlag.clock",()=>{const r=d()
if(void 0===M)return void(r.enabled&&r.intervalMinutes>0&&x(60*r.intervalMinutes))
const n=Math.ceil((M-y())/1e3)
for(const e of b)n<=e&&!A.has(e)&&(A.add(e),I(e))
n<=0&&(j(),function(){if(S)return
S=!0
const r=d(),n={removed:0,since:0,canceled:!1}
try{e.runJob(function*(){try{yield*function*(e,r){for(const n of c){let a
try{a=t.getDimension(n)}catch(e){o("upkeep.clearlag.dimension",e)
continue}const i=[...k(),...r.clearHostileMobs?v:[]]
for(const t of i){let n
try{n=a.getEntities({type:t})}catch(e){o("upkeep.clearlag.scan",e)
continue}for(const t of n){if(e.canceled)return
if(removable(t,a,r))try{t.remove(),e.removed++}catch(e){o("upkeep.clearlag.remove",e)}e.since++,e.since>=300&&(e.since=0,yield)}}}}(n,r)}finally{S=!1,g(`§7Removed §f${s(n.removed)}§7 items.`)}}())}catch(e){S=!1,o("upkeep.clearlag.run",e)}}(),r.enabled&&r.intervalMinutes>0&&x(60*r.intervalMinutes))})
export function triggerNow(){x(10)}r({name:"clearlag",description:"Remove loose items and entities now, after a 10 second warning",permission:"admin"},e=>{triggerNow(),e.reply("Clear Lag will run in 10 seconds.")})
export async function openClearlagSettings(e,t){const r=d(),n=await i(e,{title:"Clear Lag",fields:[{key:"enabled",type:"toggle",label:"Automatic sweeps enabled",value:r.enabled},{key:"intervalMinutes",type:"slider",label:"Interval (minutes, 0 = off)",min:0,max:60,step:5,value:r.intervalMinutes},{key:"keepAgeSeconds",type:"slider",label:"Keep items younger than (seconds)",min:0,max:300,step:10,value:r.keepAgeSeconds},{key:"keepGenItems",type:"toggle",label:"Keep generator items",value:r.keepGenItems},{key:"clearXp",type:"toggle",label:"Also clear XP orbs",value:r.clearXp},{key:"clearArrows",type:"toggle",label:"Also clear stuck arrows",value:r.clearArrows},{key:"clearHostileMobs",type:"toggle",label:"Also clear unnamed hostile mobs",value:r.clearHostileMobs},{key:"respectZones",type:"toggle",label:"Skip items inside a protected zone",value:r.respectZones}],submit:"Save"})
return n?(f({enabled:!!n.enabled,intervalMinutes:Math.max(0,Math.round(Number(n.intervalMinutes)||0)),keepAgeSeconds:Math.max(0,Math.round(Number(n.keepAgeSeconds)||0)),keepGenItems:!!n.keepGenItems,clearXp:!!n.clearXp,clearArrows:!!n.clearArrows,clearHostileMobs:!!n.clearHostileMobs,respectZones:!!n.respectZones}),j(),t?.()):t?.()}export function describeSchedule(){return void 0===M?"not scheduled":l(Math.max(0,Math.round((M-y())/1e3)))}