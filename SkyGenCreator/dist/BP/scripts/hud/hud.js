import{system as e,world as r}from"@minecraft/server"
import{command as t}from"../core/cmd.js"
import{getPlayerData as n,setPlayerData as i}from"../core/db.js"
import{every as d,warnThrottled as o}from"../core/events.js"
import{settings as a}from"../core/settings.js"
import{ok as s}from"../core/ui.js"
export const MARKER="sgsb:"
export const POSITIONS=[{id:"right",name:"Right, middle (default)",marker:MARKER},{id:"left",name:"Left, middle",marker:"sglm:"},{id:"topright",name:"Top right",marker:"sgtr:"},{id:"topleft",name:"Top left",marker:"sgtl:"}]
export function markerFor(e){return POSITIONS.find(r=>r.id===e)?.marker??MARKER}const c=new Map,l=new Map
export function suspendHud(r,t){l.set(r.id,e.currentTick+t)}const u=new Map
export function pauseBoard(r,t){u.set(r.id,e.currentTick+t),c.has(r.id)&&(c.delete(r.id),y(r))}export function resumeBoard(e){u.delete(e.id),c.delete(e.id)}const p=new Map
function f(e){let r=p.get(e.id)
return void 0===r&&(r=!1!==n(e,"hudOn",!0),p.set(e.id,r)),r}let m
export function setRenderer(e){m=e}export function renderLines(e,r=a().hudLines,t){return m?m(e,r,t):r.map(e=>String(e).replace(/^\{\?\}/,""))}function y(e){try{e.runCommand("title @s clear")}catch(e){o("hud.clearTitle",e)}}function h(r,t){if(function(r){const t=u.get(r.id)
return void 0!==t&&(e.currentTick<t||(u.delete(r.id),!1))}(r))return
const n=a(),i=n.hudEnabled&&f(r)?n.hudMode:"off",d=c.get(r.id)
if("title"!==i&&d&&(c.delete(r.id),y(r)),"off"===i)return
const o=renderLines(r,n.hudLines,t).join("\n")
if("title"===i){if(!o)return void(d&&(c.delete(r.id),y(r)))
const t=markerFor(n.hudPosition)+o,i=e.currentTick
if(d&&d.text===t&&i-d.tick<40)return
return r.onScreenDisplay.setTitle(t,{fadeInDuration:0,stayDuration:100,fadeOutDuration:0}),void c.set(r.id,{text:t,tick:i})}const s=l.get(r.id)
if(void 0!==s){if(e.currentTick<s)return
l.delete(r.id)}r.onScreenDisplay.setActionBar(o)}export function refreshHud(){c.clear()}export function initHud(){d(10,"hud.render",()=>{if(!a().hudEnabled&&0===c.size)return
const e=r.getAllPlayers()
for(const r of e)try{h(r,e)}catch(e){o("hud.render.player",e)}}),r.afterEvents.playerLeave.subscribe(e=>{c.delete(e.playerId),l.delete(e.playerId),u.delete(e.playerId),p.delete(e.playerId)}),r.afterEvents.playerSpawn.subscribe(e=>c.delete(e.player.id)),r.afterEvents.playerDimensionChange.subscribe(e=>c.delete(e.player.id))}t({name:"sidebar",description:"Toggle your on-screen scoreboard"},e=>{const r=!f(e.player)
i(e.player,"hudOn",r),p.set(e.player.id,r),!r&&c.has(e.player.id)&&(c.delete(e.player.id),y(e.player)),s(e.player,`Scoreboard ${r?"enabled":"disabled"}.`)})
