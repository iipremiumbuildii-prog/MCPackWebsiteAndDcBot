import{world as e}from"@minecraft/server"
import{Store as r}from"./db.js"
import{warnThrottled as t}from"./events.js"
import{setMoney as a}from"./money.js"
import{settings as n}from"./settings.js"
import{dropBoardRow as o,resetStats as s}from"./stats.js"
const l=[]
export function addResetPart(e){if(!e?.id||"string"!=typeof e.label)throw new Error("addResetPart needs an id and a label")
if(l.some(r=>r.id===e.id))throw new Error(`reset part "${e.id}" is registered twice`)
l.push({on:!0,order:50,...e})}export function resetParts(){return[...l].sort((e,r)=>e.order-r.order||e.label.localeCompare(r.label)).map(e=>({id:e.id,label:e.label,on:!1!==e.on,order:e.order,hasWorld:!!e.world,hasPlayer:!!e.player}))}const d=new r("player_resets",()=>({}))
export function pendingReset(e){return d.data[e]}function i(e,r,a){try{return r(),!0}catch(r){return t(`reset.${e}`,r),a.failed.push({label:e,error:String(r?.message??r)}),!1}}function p(e){const r=new Set(e)
return l.filter(e=>r.has(e.id)).sort((e,r)=>e.order-r.order||e.label.localeCompare(r.label))}export function resetPlayer(r,t=resetParts().filter(e=>e.on).map(e=>e.id)){const a={done:[],failed:[],pendingParts:[]}
if(!r?.id)throw new Error("resetPlayer needs the player's id")
const n=r.player?.isValid?r.player:e.getAllPlayers().find(e=>e.id===r.id),o={id:r.id,name:r.name??n?.name??"?",player:n},s=[]
for(const e of p(t)){let r=!0
e.world&&(r=i(e.label,()=>e.world(o),a)&&r),e.player&&(n?r=i(e.label,()=>e.player(n),a)&&r:s.push(e)),r&&(e.world||n)&&a.done.push(e.label)}if(s.length){const e=d.data[o.id],r=new Set([...e?.parts??[],...s.map(e=>e.id)])
d.data[o.id]={n:o.name,parts:[...r],t:Date.now()},d.flush(),a.pendingParts=s.map(e=>e.label)}return a}export function runPendingReset(e){const r=d.data[e.id]
if(!r)return
delete d.data[e.id],d.flush()
const t={done:[],failed:[],pendingParts:[]}
for(const a of p(r.parts??[]))a.player&&i(a.label,()=>a.player(e),t)&&t.done.push(a.label)
return t}addResetPart({id:"stats",label:"Stats (mined, kills, playtime...)",order:89,world:e=>o(e.id),player:e=>s(e)}),addResetPart({id:"money",label:"Money (back to the starting balance)",order:90,player:e=>a(e,n().startingBalance,"reset")}),e.afterEvents.playerSpawn.subscribe(e=>{if(!e.initialSpawn)return
const r=runPendingReset(e.player)
r?.done.length&&e.player.sendMessage("§e[SkyGen] §7An admin reset your progress - you start again from the beginning.")})
