import{system as e,world as a}from"@minecraft/server"
import{command as n,onCommandRun as r}from"../core/cmd.js"
import{every as t,safe as i}from"../core/events.js"
import{registerModule as o}from"../core/modules.js"
import{flow as s,ok as p}from"../core/ui.js"
import{fmtLeft as l,isStaff as m,isVanished as f,parseDuration as y,requireStaff as c,STAFF_PREFIX as d}from"./config.js"
import{banFlow as u,warnFlow as b}from"./card.js"
import{controlOnJoin as v,controlOnLeave as h,controlTick as g,endSpectate as $,freezePlayer as j,isFrozen as w,isSpectating as k,reapplyStates as S,setVanish as M,startSpectate as x,unfreezePlayer as N}from"./control.js"
import{openInventory as _}from"./inv.js"
import{initInvseeChest as z,openInvseeChest as Y}from"./invsee_chest.js"
import{addLog as E,initStatus as R,logCommand as T,serverStatus as K,statusLines as L}from"./logs.js"
import{openStaffMenu as O}from"./menu.js"
import{openRoles as B}from"./roles.js"
import"./reset.js"
import{protectionError as F,refreshOnline as G,resolveName as I,touchPlayer as P}from"./players.js"
import{banPlayer as V,expireBans as q,forgetKickTries as J,gateOnJoin as W,gateSweep as A,kickFor as C,maintenanceOn as D,REFUSED as H,setMaintenance as Q,unban as U,warnPlayer as X}from"./punish.js"
import{openReportCount as Z,openReportForm as ee}from"./reports.js"
import{openSpectatePicker as ae,sendStaffChat as ne,staffChatFlow as re,VANISH_NOTE as te}from"./tools.js"
function ie(a){const n=a.player
if(e.run(()=>{n.isValid&&S(n)}),!a.initialSpawn)return
if(P(n,"join"),W(n))return
if(v(n),!m(n))return
const r=Z()
r&&n.sendMessage(`${d}§e${r}§7 open report(s) - /staff > Reports.`),D()&&n.sendMessage(`${d}§eMaintenance mode is ON§7 - only staff can join.`),f(n)&&n.sendMessage(`${d}§7You are still vanished.`)}function oe(e){E("join",e.playerName,"left"),J(e.playerId),h(e.playerId,e.playerName)}function se(e){return e.player?.name??"Server"}function pe(e,a){const n=F(e.player,a)
return n&&e.fail(n),!!n}r(i("staff.cmdlog",T)),o({id:"staff",init:function(){R(),z(),a.afterEvents.playerJoin.subscribe(i("staff.join",e=>E("join",e.playerName,"joined"))),a.afterEvents.playerSpawn.subscribe(i("staff.spawn",ie)),a.beforeEvents.playerLeave.subscribe(i("staff.leaveSnapshot",e=>P(e.player,"leave"))),a.afterEvents.playerLeave.subscribe(i("staff.leave",oe)),t(100,"staff.gate",A),t(40,"staff.control",g),t(1200,"staff.expire",q),t(3600,"staff.register",G)},playerMenu:[{text:"Report a Player\n§8flag a problem to staff",icon:"textures/ui/book_edit_default",group:"server",open:e=>ee(e,void 0)},{text:"§c§lStaff§r §8(staff only)",icon:"textures/ui/permissions_op_crown",group:"server",visible:e=>m(e),open:(e,a)=>O(e,a)}],adminMenu:[{id:"staff",text:"Moderation\n§8bans, reports, logs",icon:"textures/ui/hammer_l",open:(e,a)=>O(e,a)},{id:"staff.roles",text:"Staff Roles\n§8admin, mod, builder",icon:"textures/ui/permissions_op_crown",open:(e,a)=>B(e,a)}]}),n({name:"staff",description:"Open the Staff Menu (staff only)"},e=>{c(e.player)&&s(e.player,e=>O(e,void 0))}),n({name:"report",description:"Report a player to the staff",params:[{name:"player",type:"player",optional:!0}]},(e,a)=>s(e.player,e=>ee(e,a?.[0]))),n({name:"sc",description:'Staff chat: /sc "message" (quote it), or /sc alone for a text box',params:[{name:"message",type:"string",optional:!0}]},(e,a)=>{c(e.player)&&(a?ne(e.player,a):s(e.player,e=>re(e,void 0)))}),n({name:"ban",description:"Ban by name, online or offline: /ban <name> [1h|1d|7d|30d|perm|3d12h] [reason]",permission:"admin",console:!0,params:[{name:"name",type:"string"},{name:"length",type:"string",optional:!0},{name:"reason",type:"string",optional:!0}]},(e,a,n,r)=>{const t=I(a)
if(pe(e,t))return
if(!n)return e.player?s(e.player,e=>u(e,t,()=>{})):e.fail("Give a length, e.g. /ban Steve 1d griefing")
const i=y(n)
if(!Number.isFinite(i))return e.fail(`"${n}" is not a length. Try 1h, 1d, 7d, 30d, perm or 3d12h.`)
const{rec:o,kicked:m}=V(t,{seconds:i,reason:r||"Banned by staff",byName:se(e)}),f=t.known?"":" (nobody with that name has joined yet - the ban waits for them)",c=!1===m?` ${H}`:""
e.player?p(e.player,`${t.name} is banned (${l(o.until)})${f}.${c}`):console.warn(`[SkyGen] /ban: ${t.name} banned by the console (${l(o.until)})${f}`)}),n({name:"unban",description:"Lift a ban: /unban <name>",permission:"admin",console:!0,params:[{name:"name",type:"string"}]},(e,a)=>{const n=U(a,se(e))
if(!n)return e.fail(`Nobody called "${a}" is banned.`)
e.player&&p(e.player,`${n.n} is no longer banned.`)}),n({name:"kickplayer",description:"Kick an online player with a reason",permission:"admin",console:!0,params:[{name:"player",type:"player"},{name:"reason",type:"string",optional:!0}]},(e,a,n)=>{for(const r of a??[])pe(e,r)||(C(r,n||"Kicked by staff",se(e))?e.reply(`Kicked ${r.name}.`):e.fail(`${r.name}: ${H}`))}),n({name:"warn",description:"Warn a player (no reason = open the warn form)",permission:"admin",params:[{name:"player",type:"player"},{name:"reason",type:"string",optional:!0}]},(e,a,n)=>{const r=a?.[0]
if(!r||pe(e,r))return
if(!n)return s(e.player,e=>b(e,{id:r.id,name:r.name},()=>{}))
const t=X({id:r.id,name:r.name},n,e.player.name)
e.reply(`${r.name} warned - ${t.count} warning(s).${t.ban?" That reached the limit: banned automatically.":""}`)}),n({name:"freeze",description:"Freeze or unfreeze a player",permission:"admin",params:[{name:"player",type:"player"}]},(e,a)=>{const n=a?.[0]
if(n)return w(n.id)?(N(n.id,e.player.name),e.reply(`${n.name} is unfrozen.`)):void(pe(e,n)||(j(n,e.player),e.reply(`${n.name} is frozen. They are released automatically if you leave.`)))}),n({name:"vanish",description:"Vanish or reappear",permission:"admin"},e=>{const a=!f(e.player)
M(e.player,a),p(e.player,a?`You are vanished. ${te}`:"You are visible again.")}),n({name:"invsee",description:"Open a player's inventory as a chest (take and put items); add list for the list view",permission:"admin",params:[{name:"player",type:"player"},{name:"view",type:"enum",values:["chest","list"],optional:!0}]},(e,a,n)=>{const r=a?.[0]
if(!r)return e.fail("No online player by that name.")
const t={id:r.id,name:r.name}
if("list"===n)return s(e.player,e=>_(e,t,void 0))
const i=Y(e.player,t)
return i?e.fail(i):void 0}),n({name:"spectate",description:"Spectate a player; /spectate alone puts you back",permission:"admin",params:[{name:"player",type:"player",optional:!0}]},(e,a)=>{const n=a?.[0]
return n?n.id===e.player.id?e.fail("You cannot spectate yourself."):(x(e.player,n),p(e.player,`Spectating ${n.name}. /spectate on its own puts you back.`)):k(e.player)?($(e.player),p(e.player,"You are back where you started.")):s(e.player,e=>ae(e,void 0))}),n({name:"maintenance",description:"Maintenance mode on/off (only staff can join)",permission:"admin",console:!0,params:[{name:"state",type:"enum",values:["on","off"]}]},(e,a)=>{const n="on"===a
if(n===D())return e.reply(`Maintenance is already ${a}.`)
const r=Q(n,se(e))
return e.reply(n?`Maintenance is on (${r} player(s) kicked).`:"Maintenance is off.")}),n({name:"tps",description:"Server status: TPS, players, entities, uptime",permission:"admin"},e=>{e.player.sendMessage(`${d}§lServer status§r\n${L(K()).join("\n")}`)})
