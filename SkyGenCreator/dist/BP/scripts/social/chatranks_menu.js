import{world as n}from"@minecraft/server"
import{command as e}from"../core/cmd.js"
import{isAdmin as t,requireAdmin as a}from"../core/perm.js"
import{platformIconsOn as i}from"../core/platform.js"
import{confirm as r,err as o,flow as s,menu as l,modal as c,ok as h}from"../core/ui.js"
import{ago as u}from"../staff/config.js"
import{searchKnown as d}from"../staff/players.js"
import{cancelPending as m,COLORS as f,createChatRank as p,deleteChatRank as k,findChatRank as y,giveChatRank as g,listChatRanks as $,noSuchRank as b,pendingFor as v,playerChatRanks as x,PRIORITY_MAX as w,queueChatRank as j,rankDisplay as T,rankTagOf as C,takeChatRank as P,unknownRankTags as R,updateChatRank as A}from"./chatranks.js"
import{setPlatformIcons as D}from"./chat.js"
function M(e){return n.getAllPlayers().filter(n=>x(n).some(n=>n.id===e.id))}function N(n){return n.length?n.map(T).join(" "):"§7none"}export function openChatRanksAdmin(n,e){if(!t(n))return o(n,"Admins only.")
const r=()=>openChatRanksAdmin(n,e),s=$()
return l(n,{title:"Chat Ranks",body:"§7Display ranks shown first in chat and above the head: §d[Media]§r §a[Miner]§r §fSteve§7. Only the highest priority one a player holds is shown.\n§7Each rank is a player tag, so §f/chatrank give Steve Media§7 and vanilla §f/tag Steve add rank:Media§7 do the same.\n§7Ranks marked §anick§7 may use §f/nick§7 (admins always may).\n§7Device icons: a controller, monitor or phone before the name in chat and under it above the head.",buttons:[{text:`Device Icons: ${i()?"§aON":"§cOFF"}\n§8chat and name tags`,icon:"textures/ui/settings_glyph_color_2x",run:()=>{if(a(n))return h(n,`Device icons are now ${D(!i())?"§aon":"§coff"}§r.`),r()}},{text:"Players\n§8give or take ranks",icon:"textures/items/name_tag",run:()=>O(n,r)},{text:"§a+ New rank",icon:"textures/ui/color_plus",run:()=>S(n,void 0,r)},...s.map(e=>({text:`${T(e)}\n§8priority ${e.priority}${e.nick?" · nick":""}`,run:()=>_(n,e.id,r)}))],back:e})}function _(n,e,t){const i=$().find(n=>n.id===e)
if(!i)return o(n,"That rank no longer exists."),t()
const s=()=>_(n,e,t),c=M(i)
return l(n,{title:`Rank: ${i.name}`,body:[`§7Shows as: ${T(i)}`,`§7Tag: §f${C(i)}§7 (stays the same if you rename the rank)`,`§7Priority: §f${i.priority}§7 (the highest one a player holds is shown)`,"§7May use /nick: "+(i.nick?"§ayes":"§cno"),`§7Online with it: §f${c.length?c.map(n=>n.name).join(", "):"nobody"}`].join("\n"),buttons:[{text:"Edit",icon:"textures/ui/editIcon",run:()=>S(n,e,s)},{text:"§cDelete",icon:"textures/ui/trash_default",run:()=>async function(n,e,t,i){const s=M(e).length
if(!await r(n,"Delete Rank",`Delete ${T(e)}§r? ${s?`The ${s} online player(s) with it lose it now. `:""}Offline players keep the ${C(e)} tag, but it shows nothing unless a rank with that tag is made again.`,"Delete","Keep"))return i()
if(!a(n))return
const l=k(e.id,n)
return l.ok?h(n,`Deleted ${e.name}.`):o(n,l.error),t()}(n,i,t,s)}],back:t})}async function S(n,e,t){const i=e?$().find(n=>n.id===e):void 0
if(e&&!i)return o(n,"That rank no longer exists."),t()
const r=Math.max(0,f.findIndex(n=>n.code===(i?.color??"b"))),s=await c(n,{title:i?`Edit ${i.name}`:"New Chat Rank",fields:[{key:"name",type:"text",label:"Name in the brackets (up to 16: letters, numbers, spaces, _ + ! -)"+(i?`\n§7Tag stays §f${C(i)}`:""),placeholder:"Builder",value:i?.name??""},{key:"color",type:"dropdown",label:"Colour",options:f.map(n=>`§${n.code}${n.name}`),value:r},{key:"bold",type:"toggle",label:"Bold",value:i?.bold??!1},{key:"priority",type:"slider",label:"Priority (the highest rank a player holds is the one shown)",min:0,max:w,value:i?.priority??20},{key:"nick",type:"toggle",label:"May use /nick (a random or chosen nickname)",value:i?.nick??!1}]})
if(!s)return t()
if(!a(n))return
const l={name:s.name,color:f[s.color]?.code,bold:s.bold,priority:s.priority,nick:s.nick},u=i?A(i.id,l,n):p(l,n)
return u.ok?(h(n,`${i?"Saved":"Created"} ${T(u.rank)}§a${i?"":` - tag ${C(u.rank)}`}.`),t()):(o(n,u.error),t())}function O(e,t){const i=()=>O(e,t),r=n.getAllPlayers().sort((n,e)=>n.name.localeCompare(e.name))
return l(e,{title:"Pick a Player",body:"§7Online players below. Someone who is offline: §fFind by name§7 - the change is made when they next join.",buttons:[{text:"Find by name\n§8offline players too",icon:"textures/ui/magnifyingGlass",run:()=>async function(n,e){const t=await c(n,{title:"Find a Player",fields:[{key:"q",type:"text",label:"Name, or part of it. Works for players who are offline.",placeholder:"Steve"}]})
if(!t)return e()
if(!a(n))return
const i=d(t.q)
return i.length?1===i.length?W(n,i[0],e):q(n,i,e):(o(n,t.q?`Nobody matching "${t.q}" has ever joined.`:"Type a name to search for."),e())}(e,i)},...r.map(n=>{const t=x(n)[0]
return{text:`${n.name}\n${t?T(t):"§8no chat rank"}`,run:()=>F(e,n,i)}})],back:t})}function F(n,e,t){if(!e.isValid)return o(n,"That player left."),t()
const i=x(e),r=R(e)
return l(n,{title:e.name,body:`§7Chat ranks: ${N(i)}\n§7Tap a rank to give (§a+§7) or take (§c-§7) it.`+(r.length?`\n§7Tags that match no rank: §f${r.join(", ")}`:""),buttons:$().map(r=>{const s=i.some(n=>n.id===r.id)
return{text:`${s?"§c- ":"§a+ "}§r${T(r)}`,run:()=>((i,r)=>{if(!a(n))return
if(!e.isValid)return o(n,"That player left.")
const s=r?P(e,i.id,n):g(e,i.id,n)
return s.ok?h(n,`${e.name}: ${r?"took":"gave"} ${T(s.rank)}§a.`):o(n,s.error),F(n,e,t)})(r,s)}}),back:t})}function q(e,t,a){const i=()=>q(e,t,a),r=new Set(n.getAllPlayers().map(n=>n.id))
return l(e,{title:"Players Found",buttons:t.map(n=>({text:`${n.n}\n${r.has(n.id)?"§aonline":`§8seen ${u(n.last)}`}`,run:()=>W(e,n,i)})),back:a})}function W(e,t,a){const i=n.getAllPlayers().find(n=>n.id===t.id)
return i?F(e,i,a):E(e,t,a)}function E(n,e,t){const i=()=>E(n,e,t),r=v(e.id),s=n=>n.map(n=>$().find(e=>e.id===n)?.name??n).join(", "),c=[`§7${e.n} is offline. Their tags cannot be read or changed until they join again, so changes wait until then.`,"§7Waiting: "+(r&&(r.add.length||r.del.length)?`§a+ ${s(r.add)||"-"}§7, §c- ${s(r.del)||"-"}`:"§fnothing")],u=t=>function(n,e,t,i){return l(n,{title:e,buttons:$().map(e=>({text:T(e),run:()=>a(n)?t(e):void 0})),back:i})}(n,t?"Give When They Join":"Take When They Join",a=>{const r=j(e.id,e.n,a.id,t,n)
return r.ok?h(n,`${e.n} ${t?"gets":"loses"} ${T(r.rank)}§a when they next join.`):o(n,r.error),i()},i)
return l(n,{title:e.n,body:c.join("\n"),buttons:[{text:"§aGive when they join",run:()=>u(!0)},{text:"§cTake when they join",run:()=>u(!1)},r&&{text:"Cancel waiting changes",run:()=>{if(a(n))return m(e.id,n),h(n,`Nothing waits for ${e.n} now.`),i()}}],back:t})}export const chatRanksAdminMenu={text:"Chat Ranks",icon:"textures/ui/text_color_paintbrush",open:openChatRanksAdmin}
function G(n){const e=R(n)
return`§f${n.name}§7: ${N(x(n))}${e.length?` §7(tags matching no rank: §f${e.join(", ")}§7)`:""}`}e({name:"chatrank",description:"Chat ranks (admins only): give, take or list them - no action opens the menu",permission:"admin",params:[{name:"action",type:"enum",values:["give","take","list","menu"],optional:!0},{name:"player",type:"player",optional:!0},{name:"rank",type:"string",optional:!0}]},(n,e,a,i)=>{const r=n.player
if(!t(r))return n.fail("Only admins can use /chatrank.")
if(!e||"menu"===e)return s(r,n=>openChatRanksAdmin(n,void 0))
if(void 0!==a&&!a.length)return n.fail("No online player matched that.")
if("list"!==e){if(!a||!i)return n.fail(`Usage: /chatrank ${e} <player> <rank> - ranks: ${$().map(n=>n.name).join(", ")}`)
if(!y(i))return n.fail(b(i))
for(const t of a){const a="give"===e?g(t,i,r):P(t,i,r)
a.ok?h(r,`${t.name}: ${"give"===e?"gave":"took"} ${T(a.rank)}§a.`):n.fail(a.error)}}else r.sendMessage(a?a.map(G).join("\n"):`§8--- §bChat ranks §8(highest first) ---\n${$().map(n=>{const e=M(n).map(n=>n.name)
return`${T(n)} §7tag §f${C(n)}§7 · priority ${n.priority}${n.nick?" · §a/nick§7":""} · online: §f${e.join(", ")||"-"}`}).join("\n")||"§7No chat ranks. /chatrank opens the menu to make one."}`)})
