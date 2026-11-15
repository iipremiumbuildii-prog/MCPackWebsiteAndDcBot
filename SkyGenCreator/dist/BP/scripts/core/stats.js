import{system as t,world as e}from"@minecraft/server"
import{getPlayerData as n,setPlayerData as r,Store as o}from"./db.js"
import{every as a}from"./events.js"
const s=new Map,d=new Set,i=new o("board",()=>({})),l=["kills","deaths","mined","bestStreak","earned","playtime","bosskills"],c=[...l,"money"]
function f(t){let e=s.get(t.id)
return e||(e=n(t,"stats",{}),s.set(t.id,e)),e}export function getStat(t,e){return f(t)[e]??0}export function setStat(t,e,n){f(t)[e]=n,d.add(t.id)}export function addStat(t,e,n=1){const r=f(t)
return r[e]=(r[e]??0)+n,d.add(t.id),r[e]}export function allStats(t){return{...f(t)}}export function resetStats(t){s.set(t.id,{}),d.add(t.id)}export function setBoardValue(t,e,n){const r=i.data[t.id]??={n:t.name}
r.n=t.name,r[e]!==n&&(r[e]=n,i.save())}export function topOf(t,e=10){return Object.values(i.data).filter(e=>"number"==typeof e[t]&&0!==e[t]).sort((e,n)=>n[t]-e[t]).slice(0,e).map(e=>({name:e.n,value:e[t]}))}export function dropBoardRow(t){return!!i.data[t]&&(delete i.data[t],i.save(),!0)}export function boardSize(){return Object.keys(i.data).length}export function pruneBoard(t=[]){const e=i.data
if(Object.keys(e).length<=400)return 0
const n=new Set(t)
for(const t of c){const r=Object.entries(e).filter(([,e])=>"number"==typeof e[t]&&0!==e[t]).sort((e,n)=>n[1][t]-e[1][t]).slice(0,25)
for(const[t]of r)n.add(t)}let r=0
for(const t of Object.keys(e))n.has(t)||(delete e[t],r++)
return r&&i.save(),r}function u(t){const e=s.get(t.id)
if(e){r(t,"stats",e)
for(const n of l)e[n]&&setBoardValue(t,n,e[n])}}function p(){if(d.size){for(const t of e.getAllPlayers())d.has(t.id)&&u(t)
d.clear()}}export function initStats(){a(100,"stats.flush",p),t.beforeEvents.shutdown.subscribe(()=>{try{p()}catch(t){console.warn(`[SkyGen] stats shutdown flush failed: ${t}`)}}),a(6e3,"stats.prune",()=>{const t=pruneBoard(e.getAllPlayers().map(t=>t.id))
t&&console.warn(`[SkyGen] leaderboard pruned: dropped ${t} old rows`)}),a(20,"stats.playtime",()=>{for(const t of e.getAllPlayers())addStat(t,"playtime",1)}),e.afterEvents.playerSpawn.subscribe(t=>{t.initialSpawn&&addStat(t.player,"joins",1)}),e.beforeEvents.playerLeave.subscribe(t=>{try{u(t.player)}catch{}s.delete(t.player.id),d.delete(t.player.id)})}