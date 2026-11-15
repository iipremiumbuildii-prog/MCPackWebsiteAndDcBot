import{menu as e,ok as r}from"../core/ui.js"
import{clearlagSettings as t,itemStackerSettings as n,mobStackerSettings as o}from"./store.js"
import{describeSchedule as a,openClearlagSettings as s,triggerNow as u}from"./clearlag.js"
import{openItemStackerSettings as i}from"./itemstacker.js"
import{openMobStackerSettings as p}from"./mobstacker.js"
function c(e){return e?"§aon":"§7off"}export async function openUpkeepMenu(m,k){const f=t(),l=n(),d=o()
await e(m,{title:"Server Upkeep",body:`§7Clear Lag, Item Stacker and Mob Stacker.\n§7Next Clear Lag: §f${a()}`,buttons:[{text:`Clear Lag\n§8${c(f.enabled)} §7- every §f${f.intervalMinutes}m`,icon:"textures/ui/trash",run:()=>s(m,()=>openUpkeepMenu(m,k))},{text:"Run Clear Lag now\n§8(10 second warning)",icon:"textures/ui/refresh",run:()=>{u(),r(m,"Clear Lag will run in 10 seconds.")}},{text:`Item Stacker\n§8${c(l.enabled)} §7- radius §f${l.radius}`,icon:"textures/items/bucket_powder_snow",run:()=>i(m,()=>openUpkeepMenu(m,k))},{text:`Mob Stacker\n§8${c(d.enabled)} §7- radius §f${d.radius}`,icon:"textures/items/spawn_egg",run:()=>p(m,()=>openUpkeepMenu(m,k))}],back:k})}export const upkeepAdminMenu={text:"Server Upkeep",icon:"textures/ui/refresh",open:openUpkeepMenu}
