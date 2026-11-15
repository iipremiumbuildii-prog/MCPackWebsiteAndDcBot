import{GameMode as e,InputPermissionCategory as t,world as n}from"@minecraft/server"
import{acExempt as o}from"../anticheat/movement_exempt.js"
import{getPlayerData as a,setPlayerData as r,Store as s}from"../core/db.js"
import{warnThrottled as i}from"../core/events.js"
import{applyPrefix as c}from"../eco/ranks.js"
import{isStaff as f,onlineById as m,STAFF_PREFIX as d,VANISH_FLAG as p}from"./config.js"
import{addLog as l}from"./logs.js"
const y="sg:frz_lock",u="sg:vanish_tag",g="sg:god",v="spec",x=new s("staff_frozen",()=>({}))
function b(e,n){e.inputPermissions.setPermissionCategory(t.Movement,!n),e.inputPermissions.setPermissionCategory(t.Camera,!n),e.setDynamicProperty(y,!!n||void 0)}export function isFrozen(e){return!!x.data[e]}export function freezePlayer(e,t){const n=e.location
x.data[e.id]={n:e.name,by:t.id,byName:t.name,at:Date.now(),d:e.dimension.id,x:n.x,y:n.y,z:n.z},x.save(),b(e,!0),e.sendMessage(`${d}§b§lYou have been frozen§r§7 by §f${t.name}§7. Please wait for staff.`),l("mod",t.name,`froze ${e.name}`)}export function unfreezePlayer(e,t,n){const o=x.data[e]
if(!o)return!1
delete x.data[e],x.save()
const a=m(e)
return a&&(b(a,!1),a.sendMessage(`${d}§aYou are no longer frozen.${n?` §7(${n})`:""}`)),l("mod",t,`unfroze ${o.n}${n?` (${n})`:""}`),!0}function h(e,t){const a=e.location,r=e.dimension.id!==t.d||Math.abs(a.x-t.x)+Math.abs(a.y-t.y)+Math.abs(a.z-t.z)>1.5
r&&o(e,"move",20),r&&e.teleport({x:t.x,y:t.y,z:t.z},{dimension:n.getDimension(t.d)})}function z(e,t,n){const o=e.getEffect(t);(!o||o.duration<12e3)&&e.addEffect(t,2e7,{amplifier:n,showParticles:!1})}function P(e){z(e,"invisibility",0),""!==e.nameTag&&(e.nameTag="")}export function setVanish(e,t){const n=!0===e.getDynamicProperty(p)
if(t)n||e.setDynamicProperty(u,e.nameTag||e.name),e.setDynamicProperty(p,!0),P(e)
else{e.setDynamicProperty(p,void 0),e.removeEffect("invisibility"),e.nameTag=String(e.getDynamicProperty(u)??"")||e.name,e.setDynamicProperty(u,void 0)
try{c(e)}catch(e){i("staff.unvanishTag",e)}}n!==!!t&&l("mod",e.name,t?"vanished":"stopped vanish")}export function isGod(e){return!0===e.getDynamicProperty(g)}function $(e){z(e,"resistance",4),z(e,"fire_resistance",0)}export function setGod(e,t,n){e.setDynamicProperty(g,!!t||void 0),t?$(e):(e.removeEffect("resistance"),e.removeEffect("fire_resistance")),l("mod",n,`god mode ${t?"on":"off"} for ${e.name}`)}export function isSpectating(e){return!!a(e,v,void 0)}export function startSpectate(t,n){if(!isSpectating(t)){const e=t.location,n=t.getRotation()
r(t,v,{m:t.getGameMode(),d:t.dimension.id,x:e.x,y:e.y,z:e.z,rx:n.x,ry:n.y})}t.setGameMode(e.Spectator),t.teleport(n.location,{dimension:n.dimension}),l("mod",t.name,`spectated ${n.name}`)}export function endSpectate(t){const s=a(t,v,void 0)
if(!s)return!1
r(t,v,void 0)
const i=Object.values(e).includes(s.m)?s.m:e.Survival
return t.setGameMode(i),o(t,"move",40),t.teleport({x:s.x,y:s.y,z:s.z},{dimension:n.getDimension(s.d),rotation:{x:s.rx,y:s.ry}}),!0}const M=["poison","fatal_poison","wither","hunger","nausea","blindness","darkness","weakness","slowness","mining_fatigue","levitation"]
export function healPlayer(e){e.getComponent("minecraft:health")?.resetToMaxValue()
for(const t of M)try{e.removeEffect(t)}catch(e){i(`staff.heal.${t}`,e)}}export function feedPlayer(e){const t=e.getComponent("minecraft:player.hunger"),n=e.getComponent("minecraft:player.saturation")
t?.resetToMaxValue(),n?.resetToMaxValue(),t||e.addEffect("saturation",1,{amplifier:20,showParticles:!1})}export const MODES=[{mode:e.Survival,label:"Survival"},{mode:e.Creative,label:"Creative"},{mode:e.Adventure,label:"Adventure"},{mode:e.Spectator,label:"Spectator"}]
export function controlOnJoin(e){const t=x.data[e.id],n=t?m(t.by):void 0
t&&n&&f(n)?(b(e,!0),h(e,t),e.sendMessage(`${d}§bYou are still frozen§7 (by §f${t.byName}§7).`),n.sendMessage(`${d}§f${e.name}§7 rejoined and is still frozen.`)):t?unfreezePlayer(e.id,"system","the staff member who froze you is not online"):e.getDynamicProperty(y)&&(b(e,!1),e.sendMessage(`${d}§aYou are no longer frozen.`)),isSpectating(e)&&(endSpectate(e),e.sendMessage(`${d}§7You were spectating when you left - put back where you started.`))}export function reapplyStates(e){!0===e.getDynamicProperty(p)&&(f(e)?P(e):setVanish(e,!1)),isGod(e)&&$(e)}export function controlOnLeave(e,t){for(const[n,o]of Object.entries(x.data))o.by===e&&unfreezePlayer(n,"system",`${t} left`)}export function controlTick(){const e=n.getAllPlayers(),t=new Map(e.map(e=>[e.id,e]))
for(const[e,n]of Object.entries(x.data)){const o=t.get(n.by)
o?f(o)?t.has(e)&&h(t.get(e),n):unfreezePlayer(e,"system",`${n.byName} is no longer staff`):unfreezePlayer(e,"system",`${n.byName} is not online`)}for(const t of e)reapplyStates(t),isSpectating(t)&&!f(t)&&(endSpectate(t),t.sendMessage(`${d}§7You are no longer staff, so spectating has ended.`))}