import{system as t,world as o}from"@minecraft/server"
import{command as e}from"../core/cmd.js"
import{every as r}from"../core/events.js"
import{registerModule as i}from"../core/modules.js"
import"./reset.js"
import{isAdmin as n}from"../core/perm.js"
import{flow as m}from"../core/ui.js"
import{CROWN as s,openKothHub as l}from"./admin.js"
import{openAfkAdmin as a}from"./afk_admin.js"
import{afkHud as p,tickAfk as f}from"./afk.js"
import{tickAfkSessions as h}from"./afk_cmd.js"
import{kothHud as u,startKothEvent as c,stopKothEvent as d,tickHills as k}from"./hills.js"
import{syncLabels as j}from"./labels.js"
import{afkPlayerMenu as v,kothPlayerMenu as y,openKothPlayer as g}from"./player.js"
import{ensurePulsePrice as K}from"./pulse.js"
export function kothStep(){const e=t.currentTick,r=o.getAllPlayers()
k(e,r),f(r),h(r),j(e)}i({id:"koth",init(){K(),r(20,"koth.tick",kothStep)},adminMenu:[{id:"koth",text:"King of the Hill\n§8hills, events, dust",icon:s,open:l},{id:"koth.afk",text:"AFK Zones\n§8zones, /afk, lucky roll",icon:"textures/ui/timer",open:a}],playerMenu:[y,v],hud:t=>({...u(),...p(t)})}),e({name:"koth",description:"King of the Hill: where the hills are and who holds them (admins: start / stop an event)",params:[{name:"action",type:"enum",values:["menu","start","stop","admin"],optional:!0},{name:"minutes",type:"int",optional:!0}]},(t,o,e)=>{const r=t.player
if(!o||"menu"===o)return m(r,t=>g(t,void 0))
if(!n(r))return t.fail(`/koth ${o} is for admins. Use /koth to see the hills.`)
if("admin"===o)return m(r,t=>l(t,void 0))
if("start"===o){const o=c(e,r.name)
return o.ok?t.reply(`King of the Hill is live for ${o.minutes} minutes.`):t.fail(o.error)}const i=d()
return i.ok?t.reply("King of the Hill event stopped."):t.fail(i.error)})
