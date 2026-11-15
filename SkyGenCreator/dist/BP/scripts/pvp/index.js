import{world as e}from"@minecraft/server"
import{command as a,usageOf as r}from"../core/cmd.js"
import{registerModule as n}from"../core/modules.js"
import"./reset.js"
import{flow as t}from"../core/ui.js"
import{pvpAdminMenu as o}from"./admin.js"
import{createArena as s,deleteArena as i,describeArena as p,getArena as l,listArenas as m,setArenaPoint as d}from"./arenas.js"
import{bountiesPlayerMenu as u,bountyHud as c,openBountiesMenu as y,placeBounty as f}from"./bounties.js"
import{duelsPlayerMenu as h,openDuelsMenu as $}from"./duelmenu.js"
import{acceptDuel as g,challenge as w,denyDuel as j}from"./duels.js"
a({name:"duel",description:"Challenge a player to a 1v1 duel, optionally for a wager",params:[{name:"player",type:"player"},{name:"wager",type:"string",optional:!0}]},(e,a,r)=>{const n=a?.[0]
return n?w(e.player,n,r):e.fail("That player is not online.")}),a({name:"duelaccept",description:"Accept the duel request you were sent"},e=>g(e.player)),a({name:"dueldeny",description:"Deny the duel request you were sent"},e=>j(e.player)),a({name:"duels",description:"Open the duels menu"},e=>t(e.player,e=>$(e,void 0)))
const v={create:"/duelarena create <name>",delete:"/duelarena delete <name>",list:"/duelarena list",pos1:"/duelarena pos1 <name>   (stand where fighter 1 should appear)",pos2:"/duelarena pos2 <name>   (stand where fighter 2 should appear)",tp:"/duelarena tp <name>"}
a({name:"duelarena",description:"Create and edit duel arenas",permission:"admin",params:[{name:"action",type:"enum",values:["create","delete","list","pos1","pos2","tp"]},{name:"name",type:"string",optional:!0}]},(a,n,t)=>function(a,n,t){const{player:o,reply:u,fail:c}=a,y=()=>c(`Usage: ${v[n]??r("duelarena")}`)
switch(n){case"list":{const e=m()
return u(e.length?e.map(e=>`§f${e.name} §8- §7${p(e)}`).join("\n"):"No duel arenas yet.")}case"create":{if(!t)return y()
const e=s(t,o.dimension.id)
return e.ok?u(`Arena "${t}" created. Now set both spawn points with /duelarena pos1 ${t}.`):c(e.error)}case"delete":return t?i(t)?u(`Arena "${t}" deleted.`):c(`No arena named "${t}".`):y()
case"pos1":case"pos2":{if(!t)return y()
const e=d(t,"pos1"===n?"a":"b",o)
return e.ok?u(`${n} set for "${e.arena.name}".`):c(e.error)}case"tp":{if(!t)return y()
const a=l(t)
return a?a.a?(o.teleport(a.a,{dimension:e.getDimension(a.dim)}),u(`Teleported to "${a.name}".`)):c(`Arena "${a.name}" has no spawn 1 yet.`):c(`No arena named "${t}".`)}default:return y()}}(a,n,t)),a({name:"bounty",description:"Put money on another player's head",params:[{name:"player",type:"player"},{name:"amount",type:"string"}]},(e,a,r)=>{const n=a?.[0]
return n?f(e.player,n,r):e.fail("That player is not online.")}),a({name:"bounties",description:"List every bounty"},e=>t(e.player,e=>y(e,void 0))),n({id:"pvp",init(){},adminMenu:o,playerMenu:[h,u],hud:c})
