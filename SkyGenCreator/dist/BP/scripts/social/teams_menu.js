import{world as e}from"@minecraft/server"
import{isAdmin as t}from"../core/perm.js"
import{isVanished as n}from"../staff/config.js"
import{confirm as a,err as r,menu as o,modal as i,ok as m}from"../core/ui.js"
import{parseAmount as s}from"../core/util.js"
import{fmtMoney as u}from"../core/money.js"
import{teamBankBalance as c}from"./teambank.js"
import{openTeamBank as d,openTeamBankAdmin as l}from"./teambank_menu.js"
import{acceptInvite as b,allTeams as f,createTeam as p,denyInvite as y,disbandTeam as T,disbandTeamById as x,getPendingInvite as k,getTeam as g,inviteToTeam as $,kickMember as h,leaveTeam as v,promoteOwner as w,saveTeamSettings as j,sendTeamChat as C,teamInfoText as M,teamLeaderboardText as P,teamSettings as D}from"./teams.js"
export function openTeams(t,s){const l=g(t)
return l?function(t,s,l){const b=()=>openTeams(t,l),f=s.ownerId===t.id
return o(t,{title:`[${s.tag}] ${s.name}`,body:M(s),buttons:[{text:"Members",run:()=>S(t,b)},{text:`§6Team Bank\n§7${u(c(s.id))}`,run:()=>d(t,b)},F&&{text:"§6Team Plot\n§7Your team's shared plot",run:()=>F(t,b)},f&&{text:"Invite a Player",run:()=>function(t,a){const i=g(t),s=e.getAllPlayers().filter(e=>e.id!==t.id&&!n(e)&&!i.members.some(t=>t.id===e.id))
return o(t,{title:"Invite a Player",body:s.length?"§7Tap a player to invite them.":"§7No other players online.",buttons:s.map(e=>({text:e.name,run:()=>{const n=$(t,e.name)
return n.ok?m(t,`Invited ${n.target.name}.`):r(t,n.error),a()}})),back:a})}(t,b)},{text:"Team Chat",run:()=>async function(e,t){const n=await i(e,{title:"Team Chat",fields:[{key:"message",type:"text",label:"Message",placeholder:"Say something..."}]})
if(!n)return t()
const a=C(e,n.message)
return a.ok||r(e,a.error),t()}(t,b)},{text:"Leaderboard",run:()=>A(t,b)},f?{text:"§cDisband Team",run:()=>async function(e,t){const n=g(e),o=n?c(n.id):0,i=o>0?`\n\nThe ${u(o)} in the team bank is paid to you.`:""
if(!await a(e,"Disband Team",`Are you sure? This cannot be undone.${i}`))return t()
const s=T(e)
return s.ok?m(e,`${s.name} was disbanded.`):r(e,s.error),openTeams(e,void 0)}(t,b)}:{text:"§cLeave Team",run:()=>async function(e,t){const n=g(e),o=n?c(n.id):0,i=o>0?`\n\nThe ${u(o)} in the team bank stays with the team.`:""
if(!await a(e,"Leave Team",`Are you sure you want to leave your team?${i}`))return t()
const s=v(e)
return s.ok?m(e,s.disbanded?"You left the (now empty) team; it was disbanded.":"You left the team."):r(e,s.error),openTeams(e,void 0)}(t,b)}],back:l})}(t,l,s):I(t,s)}function I(e,t){const n=k(e)
return o(e,{title:"Teams",body:D().enabled?"§7You are not in a team.":"§cTeams are disabled on this server.",buttons:[D().enabled&&{text:"§aCreate a Team",run:()=>async function(e,t){const n=await i(e,{title:"Create Team",fields:[{key:"name",type:"text",label:"Team name",placeholder:"Sky Pirates"},{key:"tag",type:"text",label:"Tag (2-5 letters, optional)",placeholder:"SKY"}]})
if(!n)return I(e,t)
const a=p(e,n.name,n.tag)
return a.ok?m(e,`Team "${a.team.name}" created (tag ${a.team.tag}).`):r(e,a.error),openTeams(e,t)}(e,t)},n&&{text:`§ePending Invite: ${n.teamName}`,run:()=>function(e,t,n){return o(e,{title:"Team Invite",body:`§f${t.fromName}§7 invited you to join §f${t.teamName}§7.`,buttons:[{text:"§aAccept",run:()=>{const t=b(e)
return t.ok?m(e,`You joined ${t.team.name}.`):r(e,t.error),openTeams(e,n)}},{text:"§cDeny",run:()=>(y(e),openTeams(e,n))}],back:()=>openTeams(e,n)})}(e,n,t)},{text:"Browse Teams",run:()=>N(e,t)},{text:"Leaderboard",run:()=>A(e,t)}],back:t})}function N(e,t){const n=f()
return o(e,{title:"Browse Teams",body:n.length?"§7Tap a team for details.":"§7No teams exist yet.",buttons:n.map(n=>({text:`[${n.tag}] ${n.name}`,run:()=>o(e,{title:n.name,body:M(n),buttons:[],back:()=>N(e,t)})})),back:t})}function A(e,t){return o(e,{title:"Team Leaderboard",body:P(),buttons:[],back:t})}let F
export function setTeamPlotOpener(e){F="function"==typeof e?e:void 0}function S(e,t){const n=g(e)
if(!n)return t()
const a=n.ownerId===e.id
return o(e,{title:"Members",body:n.members.map(e=>`${e.id===n.ownerId?"§6* ":"§7- "}§f${e.name}`).join("\n"),buttons:a?n.members.filter(t=>t.id!==e.id).map(n=>({text:n.name,run:()=>function(e,t,n){return o(e,{title:t.name,buttons:[{text:"§cKick",run:()=>{const n=h(e,t.name)
return n.ok?m(e,`Kicked ${n.target.name}.`):r(e,n.error),openTeams(e,void 0)}},{text:"Promote to Owner",run:()=>{const n=w(e,t.name)
return n.ok?m(e,`${n.target.name} is now the team owner.`):r(e,n.error),openTeams(e,void 0)}}],back:n})}(e,n,()=>S(e,t))})):[],back:t})}export const teamsPlayerMenu={text:"Teams",icon:"textures/items/name_tag",group:"social",open:openTeams}
function Y(e,t){const n=f()
return o(e,{title:"Disband a Team",body:n.length?"§7Tap a team to disband it.":"§7No teams exist.",buttons:n.map(n=>({text:`[${n.tag}] ${n.name}`,run:()=>o(e,{title:`Disband ${n.name}?`,buttons:[{text:"§cConfirm Disband",run:()=>(x(n.id),m(e,"Disbanded."),Y(e,t))}],back:()=>Y(e,t)})})),back:t})}export const teamsAdminMenu={text:"Teams",icon:"textures/items/name_tag",open:function e(n,a){return t(n)?o(n,{title:"Teams",buttons:[{text:"Settings",run:()=>async function(e,t){const n=D(),a=await i(e,{title:"Team Settings",fields:[{key:"enabled",type:"toggle",label:"Teams enabled",value:n.enabled},{key:"maxMembers",type:"slider",label:"Max members per team",min:1,max:30,value:n.maxMembers},{key:"createCost",type:"text",label:"Cost to create a team",value:String(n.createCost)},{key:"friendlyFire",type:"toggle",label:"Friendly-fire protection (best effort - see report)",value:n.friendlyFire}]})
if(!a)return t()
const o=s(a.createCost)
return!Number.isFinite(o)||o<0?r(e,"Cost must be a number."):(n.enabled=a.enabled,n.maxMembers=a.maxMembers,n.createCost=o,n.friendlyFire=a.friendlyFire,j(),m(e,"Team settings saved."),t())}(n,a)},{text:"Disband a Team",run:()=>Y(n,a)},{text:"Team Bank",run:()=>l(n,()=>e(n,a))}],back:a}):r(n,"Admins only.")}}
