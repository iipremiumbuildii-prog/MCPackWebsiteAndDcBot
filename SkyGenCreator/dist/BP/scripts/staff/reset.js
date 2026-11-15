import{world as e}from"@minecraft/server"
import{command as n}from"../core/cmd.js"
import{pendingReset as t,resetParts as a,resetPlayer as r}from"../core/reset.js"
import{confirm as i,err as l,flow as o,info as s,modal as m,ok as f}from"../core/ui.js"
import{holdsAdminRank as p}from"../social/chatranks.js"
import{addLog as d}from"./logs.js"
import{resolveName as c}from"./players.js"
export const canReset=p
export async function openReset(e,n){const t=a(),o=await m(e,{title:`Reset ${n.name}`,submit:"Next",fields:t.map(e=>({key:e.id,type:"toggle",label:e.label,value:e.on}))})
if(!o)return
const c=t.filter(e=>o[e.id]).map(e=>e.id)
if(!c.length)return s(e,"Nothing was ticked - nothing was reset.")
const h=t.filter(e=>c.includes(e.id)).map(e=>e.label.replace(/ \(.*\)$/,"")),y=`§cThis wipes §f${n.name}§c for good:§r\n§7${h.join(", ")}.\n\n`+(n.online?"":"§7They are offline: what lives on the player is wiped when they next join.\n\n")+"§7It cannot be undone."
if(!await i(e,`Reset ${n.name}?`,y,"Reset","Cancel"))return s(e,"Reset cancelled.")
if(!p(e))return l(e,"You no longer have the rank for that.")
const u=r({id:n.id,name:n.name},c)
d("mod",e.name,`reset ${n.name}: ${c.join(", ")}${u.failed.length?` (failed: ${u.failed.map(e=>e.label).join(", ")})`:""}`)
let g=`Reset §f${n.name}§a: ${u.done.length} part${1===u.done.length?"":"s"} done.`
return u.pendingParts.length&&(g+=` §7${u.pendingParts.length} more when they next join.`),f(e,g),u.failed.length&&l(e,`Could not reset: ${u.failed.map(e=>`${e.label} (${e.error})`).join("; ")}`),u}function h(e,n){t(n.id)&&s(e.player,`§f${n.name}§7 already has a reset waiting for their next join.`),o(e.player,e=>openReset(e,n))}n({name:"reset",description:"Owner / Admin rank: reset an online player to a new player (stats, money, rank, plots, team...)",visible:canReset,params:[{name:"player",type:"player"}]},(e,n)=>{if(!canReset(e.player))return e.fail("Only players with the Owner or Admin rank can use /reset.")
if(!n?.length)return e.fail("That player is not online.")
if(1!==n.length)return e.fail("Pick one player.")
const t=n[0]
if(!t.isValid)return e.fail("That player just left.")
h(e,{id:t.id,name:t.name,online:!0})}),n({name:"resetoffline",description:"Owner / Admin rank: reset a player by name, even while they are offline",visible:canReset,params:[{name:"name",type:"string"}]},(n,t)=>{if(!canReset(n.player))return n.fail("Only players with the Owner or Admin rank can use /resetoffline.")
const a=c(String(t??"").replace(/^@/,"").trim())
if(!a.id)return n.fail(`Nobody called "${a.name}" has played on this server.`)
const r=e.getAllPlayers().some(e=>e.id===a.id)
h(n,{id:a.id,name:a.name,online:r})})
