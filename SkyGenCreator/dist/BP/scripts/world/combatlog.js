import{EquipmentSlot as t,GameMode as e,system as o,world as n}from"@minecraft/server"
import{Store as r}from"../core/db.js"
import{safe as i,warnThrottled as s}from"../core/events.js"
import{isAdmin as a}from"../core/perm.js"
import{settings as c}from"../core/settings.js"
import{err as m}from"../core/ui.js"
import{applyDeathLoss as u,combatTagger as f,inCombat as l,isNight as p,ruleActive as d,scoreDeath as g,scoreKill as h}from"./combat.js"
import{inDuel as b}from"../pvp/duels.js"
import{payBounty as y}from"../pvp/bounties.js"
const v=[t.Head,t.Chest,t.Legs,t.Feet,t.Offhand]
function w(t){return"string"==typeof t&&t.startsWith("sg:")&&!t.startsWith("sg:gen_")}const q=new r("combatlog",()=>({}))
let j=!1
o.beforeEvents.shutdown.subscribe(()=>{j=!0})
export function pendingDrop(t){return q.data[t]}function k(t){return t.getComponent("minecraft:inventory")?.container}function I(t){return t.getComponent("minecraft:equippable")}n.beforeEvents.playerLeave.subscribe(i("combatlog.leave",t=>{const r=t.player
if(j)return
if(!d(c().antiClog))return
if(!l(r))return
if(b(r))return
if(a(r)&&r.getGameMode()===e.Creative)return
const i=function(t){const e=[],o=k(t)
if(o)for(let t=0;t<o.size;t++){const n=o.getItem(t)
n&&!w(n.typeId)&&e.push({slot:t,stack:n.clone(),id:n.typeId})}const n=I(t)
if(n)try{for(const t of v){const o=n.getEquipment(t)
o&&e.push({equip:t,stack:o.clone()})}}catch(t){s("combatlog.capture.equipment",t)}return e}(r)
if(!i.length)return
const m={id:r.id,name:r.name,dimension:r.dimension,location:{...r.location},tagger:f(r.id),night:p(),stacks:i}
o.run(()=>function(t){if(j)return
const e=[],o=[],r=[]
for(const n of t.stacks){try{t.dimension.spawnItem(n.stack,t.location)}catch(t){if(s("combatlog.spawnItem",t),!e.length&&!r.length)return
continue}n.equip?r.push(n.equip):(e.push(n.slot),o.push(n.id))}q.data[t.id]={name:t.name,slots:e,ids:o,equip:r,at:Date.now(),killerName:t.tagger?.name,night:t.night},q.flush()
const i=t.tagger?n.getAllPlayers().find(e=>e.id===t.tagger.id):void 0,a=!!i&&!b(i)
a&&h(i,t.id)
const c=t.tagger?.name?` §7Kill credited to §c${t.tagger.name}§7.`:""
n.sendMessage(`§c${t.name} §7combat logged and dropped their items.${c}`),a&&y(i,t.id,t.name)}(m))})),n.afterEvents.playerSpawn.subscribe(i("combatlog.rejoin",t=>{if(!t.initialSpawn)return
const e=t.player,o=q.data[e.id]
if(!o)return
!function(t,e){const o=k(t),n=e.slots??[],r=e.ids??[]
n.forEach((t,e)=>{try{const n=r[e]
if(void 0!==n&&o?.getItem(t)?.typeId!==n)return
o?.setItem(t,void 0)}catch(t){s("combatlog.clearSlot",t)}})
const i=I(t)
for(const t of e.equip??[])try{i?.setEquipment(t,void 0)}catch(t){s("combatlog.clearEquipment",t)}}(e,o),delete q.data[e.id],q.flush(),g(e)
const n=u(e),r=o.night?"during a fight at night":"during a fight",i=o.killerName?` §c${o.killerName}§7 was credited with the kill.`:""
m(e,`You left ${r} — your items were dropped where you stood.${i}${n>0?` §7You also lost §f${n}§7 from your balance.`:""}`)}))
