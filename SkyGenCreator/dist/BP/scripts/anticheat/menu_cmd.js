import{command as e}from"../core/cmd.js"
import{acCfg as n,alertsOn as r,setAlertsOn as a,resetVl as t}from"./core.js"
import{openFromCommand as o}from"./menu.js"
import{findTarget as i,toggleBypass as s,totalVl as l,vlLines as m}from"./menu_players.js"
export const AC_ACTIONS=["menu","alerts","vl","reset","bypass"]
e({name:"ac",description:"Anti-Cheat: menu, alerts, vl/reset/bypass <player>",permission:"admin",params:[{name:"action",type:"enum",values:AC_ACTIONS,optional:!0},{name:"player",type:"string",optional:!0}]},(e,p,c)=>{const f=e.player
if(!p||"menu"===p)return o(f)
if("alerts"===p){const t=!r(f)
return a(f,t),e.reply(`Anti-Cheat alerts ${t?"§aON":"§coff"}§7 for you.${t&&!n().alerts?" §e(Alerts are off for everyone in the Anti-Cheat settings.)":""}`)}if(!c)return e.fail(`Usage: /ac ${p} <player>`)
const y=i(c)
if(!y)return e.fail(`No online player or flag record named "${c}".`)
if("vl"===p){const n=m(y.id)
return n.length?e.reply(`${y.name}: total VL §c${Math.round(10*l(y.id))/10}§7\n${n.join("\n")}`):e.reply(`${y.name} has no violation level right now.`)}if("reset"===p)return t(y.id),e.reply(`${y.name}'s violation levels are reset.`)
if("bypass"===p){const n=s(y)
return void 0===n?e.fail(`${y.name} is not online - the bypass tag needs them online.`):e.reply(`${y.name} ${n?"§eis no longer checked§7 (ac:bypass tag)":"§ais checked again"}§7.`)}return e.fail(`Unknown action "${p}".`)})
