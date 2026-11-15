import{command as e}from"../core/cmd.js"
import{GROUP_ALIAS as t,PLAYER_GROUPS as n}from"../core/playermenu.js"
import{isAdmin as o,requireAdmin as r}from"../core/perm.js"
import{confirm as a,err as i,flow as u,menu as s,modal as l,ok as p}from"../core/ui.js"
import{listRanks as m}from"../eco/ranks.js"
import{listWarps as d}from"../world/warps.js"
import{availableScreens as c,bindHeldItem as y,BUTTON_TYPES as b,getCustomMenu as f,MAX_BUTTONS as h,menusData as g,openCustomMenu as x,rankName as $,saveMenus as v,SCREENS as w,unbindHeldItem as k}from"./cmenus.js"
import{ICONS as M,iconIndex as j,makeId as T,oneLine as B}from"./common.js"
const O=["Run commands (as the server)","Open another custom menu","Teleport to a warp","Open a built-in screen","Nothing (message only)"],A=n.filter(e=>"plot"!==e.id&&"class"!==e.id).map(e=>[e.id,e.text]),D=e=>t[e.group]??e.group
function I(e,t){return(...n)=>r(e)?t(...n):void 0}function N(e){const t=e.rank?` §8[${$(e.rank)}§r§8+]`:""
switch(e.type){case"command":return`${(e.commands??[]).filter(Boolean).length} command(s)${t}`
case"menu":return`opens menu "${e.target||"?"}"${t}`
case"warp":return`warp "${e.target||"?"}"${t}`
case"screen":return`screen: ${w.find(t=>t.id===e.target)?.name??"?"}${t}`
default:return`message only${t}`}}function C(e,t,n,o){return n.length?s(e,{title:t,buttons:n.map(t=>({text:t.text,run:I(e,()=>o(t.value))}))}):i(e,`There is nothing to pick for "${t}" yet.`)}async function E(e,t,n,o){const a=f(t)
if(!a)return o()
const u=n>=0?a.buttons[n]:{text:"",icon:"",type:"command",commands:[],target:"",msg:"",rank:""}
if(!u)return o()
const s=m(),y=await l(e,{title:n>=0?"Edit Button":"Add Button",fields:[{key:"text",type:"text",label:"Button text (colour codes; {player}; \\n for a second line; about 24 letters fit a line)",placeholder:"§aFree Diamond",value:u.text},{key:"icon",type:"dropdown",label:"Icon",options:M.map(e=>e.name),value:j(u.icon)},{key:"type",type:"dropdown",label:"When tapped",options:O,value:Math.max(0,b.indexOf(u.type))},{key:"rank",type:"dropdown",label:"Rank lock (that rank and higher)",options:["No lock",...s.map(e=>e.name)],value:Math.max(0,s.findIndex(e=>e.id===u.rank)+1)},{key:"msg",type:"text",label:"Message sent to the player on tap (optional)",value:u.msg??""}]})
if(!y)return o()
if(!r(e))return
const x=b[y.type]??"none"
if(x!==u.type&&(u.target=""),Object.assign(u,{text:B(y.text,120)||"Button",icon:M[y.icon]?.path??"",type:x,rank:y.rank>0?s[y.rank-1]?.id??"":"",msg:B(y.msg,256)}),n<0){if((a.buttons??[]).length>=h)return i(e,`A menu holds at most ${h} buttons.`)
a.buttons.push(u)}return await async function(e,t){return"command"===t.type?async function(e,t){const n=[]
for(let e=0;e<4;e++)n.push({key:`c${e}`,type:"text",label:0===e?"Commands run by the server, top to bottom ({player} = who tapped; empty = skipped)":`Command ${e+1}`,placeholder:0===e?"give {player} diamond 1":"",value:t.commands?.[e]??""})
const o=await l(e,{title:"Button Commands",fields:n})
if(!o||!r(e))return
const a=[]
for(let e=0;e<4;e++){const t=B(o[`c${e}`],256).replace(/^\//,"")
t&&a.push(t)}t.commands=a}(e,t):"menu"===t.type?C(e,"Open which menu?",Object.values(g()).map(e=>({text:`${e.title}\n§8${e.id}`,value:e.id})),e=>t.target=e):"warp"===t.type?C(e,"Teleport to which warp?",d().map(e=>({text:e,value:e})),e=>t.target=e):"screen"===t.type?C(e,"Open which screen?",c().map(e=>({text:e.name,value:e.id})),e=>t.target=e):void 0}(e,u),v(),p(e,`Button saved: ${N(u)}`),o()}function P(e,t,n){const o=t+n
o<0||o>=e.buttons.length||([e.buttons[t],e.buttons[o]]=[e.buttons[o],e.buttons[t]],v())}function S(e,t,n,o){const i=f(t),u=i?.buttons[n]
if(!u)return o()
const l=()=>S(e,t,n,o)
return s(e,{title:`Button ${n+1}`,body:`§f${u.text}\n§7${N(u)}${u.msg?`\n§7Message: §f${u.msg}`:""}${"command"===u.type?`\n§7${(u.commands??[]).map(e=>`/${e}`).join("\n")}`:""}`,buttons:[{text:"Edit",run:()=>E(e,t,n,l)},n>0&&{text:"Move up",run:I(e,()=>(P(i,n,-1),S(e,t,n-1,o)))},n<i.buttons.length-1&&{text:"Move down",run:I(e,()=>(P(i,n,1),S(e,t,n+1,o)))},{text:"§cDelete",run:async()=>await a(e,"Delete button",u.text,"Delete")?r(e)?(i.buttons.splice(n,1),v(),o()):void 0:l()}],back:o})}function R(e,t,n){const o=f(t)
if(!o)return n()
const r=()=>R(e,t,n)
return s(e,{title:`${o.title}: Buttons`,body:o.buttons.length?"§7Tap a button to edit, move or delete it.":"§7No buttons yet.",buttons:[{text:"§a+ Add button",run:()=>E(e,t,-1,r)},...o.buttons.map((n,o)=>({text:`${n.text}\n§8${N(n)}`,icon:n.icon||void 0,run:()=>S(e,t,o,r)}))],back:n})}export function openMenuEdit(e,t,n){const o=f(t)
if(!o)return n()
const u=()=>openMenuEdit(e,t,n)
return s(e,{title:`Menu: ${o.title}`,body:`§7Id: §f${o.id}§7 · buttons: §f${o.buttons.length}\n§7Player menu: ${o.player?`§aon §8(${A.find(e=>e[0]===D(o))?.[1]??"Warps & Info"})`:"§coff"}\n§7/cmenu ${o.id} for players: ${o.open?"§aallowed":"§coff"}§7 · also a bound item or §f/scriptevent sg:openmenu ${o.id}`,buttons:[{text:"Title, text & options",run:()=>async function(e,t,n){const o=f(t)
if(!o)return n()
const a=await l(e,{title:`Menu: ${o.id}`,fields:[{key:"title",type:"text",label:"Title",value:o.title},{key:"body",type:"text",label:"Text above the buttons (optional; {player}; \\n for a new line)",value:o.body??""},{key:"player",type:"toggle",label:"Show in the player menu",value:!!o.player},{key:"open",type:"toggle",label:"Anyone can use /cmenu <id> (off: only the menu, bound items, buttons, command blocks or NPCs)",value:!!o.open},{key:"group",type:"dropdown",label:"Player-menu category",options:A.map(e=>e[1]),value:Math.max(0,A.findIndex(e=>e[0]===D(o)))},{key:"icon",type:"dropdown",label:"Icon in the player menu",options:M.map(e=>e.name),value:j(o.icon)}]})
return a?r(e)?(Object.assign(o,{title:B(a.title,80)||o.id,body:B(a.body,1e3),player:!!a.player,open:!!a.open,group:A[a.group]?.[0]??"server",icon:M[a.icon]?.path??""}),v(),p(e,"Menu saved."),n()):void 0:n()}(e,t,u)},{text:`Buttons (${o.buttons.length})`,run:()=>R(e,t,u)},{text:"Preview",run:()=>x(e,t,u)},{text:"Bind to the held item",icon:"textures/items/name_tag",run:()=>(function(e,t){if(!r(e))return
const n=y(e,t)
n.ok?p(e,`The item in your hand now opens "${t}" when used.`):i(e,n.error)}(e,t),u())},{text:"§cDelete menu",run:async()=>await a(e,"Delete menu",`Delete "${o.title}" and its ${o.buttons.length} buttons? Items bound to it stop working.`,"Delete")?r(e)?(delete g()[t],v(),p(e,"Menu deleted."),n()):void 0:u()}],back:n})}export function openMenusAdmin(e,t){if(!o(e))return i(e,"Admins only.")
const n=()=>openMenusAdmin(e,t),a=Object.values(g())
return s(e,{title:"Custom Menus",body:"§7Build your own menus: buttons run commands as the server, open another menu, teleport to a warp or open a built-in screen. Show a menu in the player menu, bind it to an item, or open it with §f/cmenu <id>§7 or §f/scriptevent sg:openmenu <id>§7 (command blocks, NPCs).",buttons:[{text:"§a+ New menu",run:()=>async function(e,t){const n=await l(e,{title:"New Menu",fields:[{key:"title",type:"text",label:"Title",placeholder:"§l§bServer Info"},{key:"id",type:"text",label:"Short id for /cmenu <id> (optional - made from the title)",placeholder:"info"}]})
if(!n||!n.title)return t()
if(!r(e))return
const o=g()
if(Object.keys(o).length>=50)return i(e,"At most 50 menus.")
const a=T(n.id||n.title,o)
return o[a]={id:a,title:B(n.title,80),body:"",icon:"",player:!1,open:!1,group:"server",buttons:[]},v(),p(e,`Menu "${a}" created. Add some buttons.`),openMenuEdit(e,a,t)}(e,n)},...a.map(t=>({text:`${t.title}\n§8${t.id}${t.player?" · in player menu":""}`,icon:t.icon||void 0,run:()=>openMenuEdit(e,t.id,n)})),{text:"Unbind the held item",run:I(e,()=>(k(e)?p(e,"That item no longer opens a menu."):i(e,"The item in your hand is not bound to a menu."),n()))}],back:t})}e({name:"cmenu",description:"Open a custom menu by id (admins: no id opens the editor)",params:[{name:"id",type:"string",optional:!0}]},(e,t)=>{if(!t)return o(e.player)?u(e.player,e=>openMenusAdmin(e,void 0)):e.fail("Usage: /cmenu <id>")
const n=f(t)
return n?n.open||n.player||o(e.player)?u(e.player,e=>x(e,t,void 0)):e.fail("That menu cannot be opened with /cmenu."):e.fail(`There is no menu called "${t}".`)})
