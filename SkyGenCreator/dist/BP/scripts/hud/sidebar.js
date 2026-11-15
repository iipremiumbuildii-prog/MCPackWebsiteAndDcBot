import{DisplaySlotId as e,ObjectiveSortOrder as t,world as o}from"@minecraft/server"
import{every as i}from"../core/events.js"
import{settings as r}from"../core/settings.js"
import{getStat as s}from"../core/stats.js"
const n="sg_kills",c="sg_mined",d=["money","kills","mined"]
function a(e,t){const i=o.scoreboard
return i.getObjective(e)??i.addObjective(e,`${r().serverName} §f${t}`)}const f=new Map
function l(e,t,o){const i=`${e.id}:${t.id}`
f.get(i)!==o&&(f.set(i,o),e.setScore(t,o))}let b
function m(i){const s=o.scoreboard
if("off"===i)return void("off"!==b&&(s.clearObjectiveAtDisplaySlot(e.Sidebar),b="off"))
if(i===b)return
const d=function(e){return"money"===e?o.scoreboard.getObjective(r().moneyObjective):"kills"===e?a(n,"Kills"):"mined"===e?a(c,"Mined"):void 0}(i)
d&&(s.setObjectiveAtDisplaySlot(e.Sidebar,{objective:d,sortOrder:t.Descending}),b=i)}let v=0,u=0
export function initSidebar(){o.afterEvents.playerLeave.subscribe(e=>{for(const t of[...f.keys()])t.endsWith(`:${e.playerId}`)&&f.delete(t)}),i(20,"hud.sidebar",()=>{!function(){const e=a(n,"Kills"),t=a(c,"Mined"),i=a("sg_deaths","Deaths")
for(const r of o.getAllPlayers())l(e,r,s(r,"kills")),l(t,r,s(r,"mined")),l(i,r,s(r,"deaths"))}()
const e=r().sidebarMode
if("rotate"!==e)return u=0,void m(e)
u++,u>=Math.max(1,r().sidebarRotateSeconds)&&(u=0,v=(v+1)%d.length),m(d[v])})}