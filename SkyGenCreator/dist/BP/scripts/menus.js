import{ItemStack as e,system as n,world as t}from"@minecraft/server"
import{command as o,listCommands as r,usageOf as i}from"./core/cmd.js"
import{onItemUseBefore as m,PRIORITY as a}from"./core/events.js"
import{getModules as s}from"./core/modules.js"
import{hasPermission as p,isAdmin as c,isBuilder as l,requireAdmin as u}from"./core/perm.js"
import{PLAYER_GROUPS as d,playerEntries as y}from"./core/playermenu.js"
import{DEFAULTS as f,setSetting as g,settings as x}from"./core/settings.js"
import{err as b,flow as v,info as h,menu as $,modal as j,ok as M}from"./core/ui.js"
import{parseCount as S}from"./core/util.js"
import{reportSale as k,sellContainer as P}from"./eco/sell.js"
import{offerWizardOnce as w,openWizard as C,panelWarning as A,setupDone as E}from"./wizard.js"
import{afterJoinCutscene as G}from"./cinema/play.js"
import{openAdminRoot as O}from"./menus_admin.js"
export function giveStackTo(e,n){const t=e.getComponent("minecraft:inventory")?.container,o=t?t.addItem(n):n
o&&e.dimension.spawnItem(o,e.location)}export function giveTool(n,t,o=1){try{return function(n,t,o=1){giveStackTo(n,new e(t,o))}(n,t,o),!0}catch(e){return console.warn(`[SkyGen] could not give "${t}": ${e}`),b(n,`That item ("${t}") is not in this pack.`),!1}}const T=["menus",{text:"Commands",icon:"textures/ui/chat_send",open:(e,n)=>_(e,n)}]
export function playerMenuEntries(e){return y(e,[T])}function W(e,n,t){const o=()=>W(e,n,t),r=playerMenuEntries(e).filter(e=>e.group===n.id)
return $(e,{title:n.text,buttons:r.map(n=>({text:n.text,icon:n.icon,run:()=>n.open(e,o)})),back:t})}export function openPlayerMenu(e){const n=()=>openPlayerMenu(e),t=x(),o=playerMenuEntries(e)
return $(e,{title:t.serverName,body:`§7Welcome, §f${e.name}§7.`,buttons:[{text:"§a§lSell All§r\n§8sell all your gen items",icon:"textures/items/emerald",run:()=>function(e){const n=e.getComponent("minecraft:inventory")?.container
return n?k(e,P(e,n),n=>b(e,n)):b(e,"Your inventory could not be read.")}(e)},...d.map(e=>({g:e,list:o.filter(n=>n.group===e.id)})).filter(({list:e})=>e.length).map(({g:t,list:o})=>({text:`§l${t.text}§r\n§8${t.about}`,icon:t.icon,run:()=>1===o.length?o[0].open(e,n):W(e,t,n)})),l(e)&&{text:"§lWorldEdit",icon:"textures/ui/icon_recipe_construction",run:()=>s().find(e=>"we"===e.id)?.adminMenu?.open(e,n)},c(e)&&{text:"§lAdmin Panel",icon:"textures/ui/op",run:()=>openAdminPanel(e)}]})}export function openAdminPanel(e){return O(e,_)}export function visibleCommands(e){return r().filter(n=>p(e,n.permission??"any")&&(n.visible?.(e)??!0)).sort((e,n)=>e.name.localeCompare(n.name))}function _(e,n){const t={any:[],builder:[],admin:[]}
for(const n of visibleCommands(e))t[n.permission??"any"].push(n)
const o=(e,n)=>n.length?`§l§b${e}§r\n${n.map(e=>`§f${i(e.name)}\n  §7${e.description}`).join("\n")}\n\n`:"",r=o("Player",t.any)+o("WorldEdit / Builder",t.builder)+o("Admin",t.admin)
return $(e,{title:"Commands",body:r||"§7No commands available.",buttons:[],back:n})}o({name:"menu",description:"Open the SkyGen player menu"},e=>v(e.player,openPlayerMenu)),o({name:"admin",description:"Open the SkyGen admin panel",permission:"admin"},e=>v(e.player,openAdminPanel)),o({name:"setup",description:"Run the SkyGen Setup Wizard",permission:"admin"},e=>v(e.player,e=>C(e,void 0))),o({name:"commands",description:"List SkyGen commands",params:[{name:"page",type:"int",optional:!0}]},(e,n=1)=>{const t=visibleCommands(e.player),o=Math.max(1,Math.ceil(t.length/8)),r=Math.min(Math.max(1,n),o),m=t.slice(8*(r-1),8*r).map(e=>`§f${i(e.name)} §8- §7${e.description}`)
e.player.sendMessage(`§8--- §bSkyGen commands §7(${r}/${o}) §8---\n${m.join("\n")}`)}),m(a.TOOLS,e=>{const t=e.itemStack?.typeId
if("sg:menu"!==t&&"sg:admin_panel"!==t)return!1
e.cancel=!0
const o=e.source
return n.run(()=>v(o,"sg:menu"===t?openPlayerMenu:openAdminPanel)),!0},"menus.itemUse"),t.afterEvents.playerSpawn.subscribe(e=>{if(!e.initialSpawn)return
const n=e.player,t=x()
t.giveMenuItemOnJoin&&!n.getDynamicProperty("sg:gotmenu")&&(n.setDynamicProperty("sg:gotmenu",!0),giveTool(n,"sg:menu")),c(n)?w(n,e=>G(e,e=>v(e,e=>C(e,void 0)))):h(n,`Welcome to ${t.serverName}§r§7! Open the menu with §f/menu§7 or double-tap sneak.`)})
export{f as DEFAULTS}
