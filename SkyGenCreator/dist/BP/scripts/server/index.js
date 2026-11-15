import{command as e}from"../core/cmd.js"
import{registerModule as t}from"../core/modules.js"
import"./reset.js"
import{isAdmin as r}from"../core/perm.js"
import{err as n,flow as o,menu as s}from"../core/ui.js"
import{auditCfg as i,initAudit as m,openAuditAdmin as a}from"./audit.js"
import{bcData as d,initBroadcasts as u,openBroadcastAdmin as p}from"./broadcasts.js"
import{activeEvents as c,boostHud as l,describeEvent as f,initBoosts as v}from"./boosts.js"
import{openEventsAdmin as b}from"./boosts_menu.js"
import{getBorder as g,initBorder as j,openBorderAdmin as x}from"./border.js"
import{customPlayerEntries as h,initMenus as $,menusData as _}from"./cmenus.js"
import{openMenusAdmin as y}from"./cmenus_edit.js"
import{initJoinLeave as k,joinCfg as S,openJoinAdmin as M}from"./joinleave.js"
import{listNicks as A,nickCfg as E,nickPlayerMenu as H,openNickAdmin as B}from"./nick.js"
import{initPrestige as L,openPrestigeAdmin as O,prestigeCfg as w,prestigeLevel as C,prestigePlayerMenu as D}from"./prestige.js"
function J(e){return e?"§aon":"§8off"}function N(){const e=c(),t=["minecraft:overworld","minecraft:nether","minecraft:the_end"].filter(e=>g(e)).length
return[{id:"server.broadcasts",text:`Auto Broadcasts\n${J(d().enabled)} §8· ${d().messages.length} messages`,icon:"textures/ui/chat_send",open:p},{id:"server.join",text:`Join & Leave\n${J(S().enabled)} §8· MOTD, commands`,icon:"textures/items/bed_red",open:M},{id:"server.border",text:"World Border\n§8"+(t?`${t} dimension(s)`:"not set"),icon:"textures/items/ender_pearl",open:x},{id:"server.events",text:"Server Events\n§8"+(e.length?`${e.length} running`:"boosts and schedule"),icon:"textures/items/nether_star",open:b},{id:"server.prestige",text:`Prestige\n${J(w().enabled)}`,icon:"textures/items/apple_golden",open:O},{id:"server.nicks",text:`Nicknames\n${J(E().enabled)} §8· ${A().length} in use`,icon:"textures/items/name_tag",open:B},{id:"server.menus",text:`Custom Menus\n§8${Object.keys(_()).length} menus`,icon:"textures/items/book_enchanted",open:y},{id:"server.audit",text:`Economy Log\n${J(i().enabled)}`,icon:"textures/items/paper",open:a}]}export function openServerHub(e,t){if(!r(e))return n(e,"Admins only.")
const o=()=>openServerHub(e,t),i=c()
return s(e,{title:"Server Automation",body:`§7Events running: §f${i.length?i.map(e=>f(e.type,e.value)).join(", "):"none"}`,buttons:N().map(t=>({text:t.text,icon:t.icon,run:()=>t.open(e,o)})),back:t})}t({id:"server",init(){m(),u(),k(),j(),v(),L(),$()},get adminMenu(){return N()},get playerMenu(){return[D,H,...h()]},hud:e=>({...l(),prestige:C(e)})}),e({name:"automation",description:"Server automation: broadcasts, join messages, border, events, menus",permission:"admin"},e=>o(e.player,e=>openServerHub(e,void 0)))
