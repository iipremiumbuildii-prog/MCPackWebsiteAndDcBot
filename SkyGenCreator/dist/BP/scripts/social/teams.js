import{system as e,world as t}from"@minecraft/server"
import{Store as n}from"../core/db.js"
import{fmtMoney as r,takeMoney as o}from"../core/money.js"
import{getStat as a,topOf as i}from"../core/stats.js"
import{confirm as m,err as s,flow as d,info as c}from"../core/ui.js"
import{inCombat as u}from"../world/combat.js"
import{applyPrefix as f}from"../eco/ranks.js"
const l=new n("social_teams",()=>({teams:{}})),g=new n("social_team_settings",()=>({enabled:!0,maxMembers:6,createCost:0,friendlyFire:!0}))
export function teamSettings(){return g.data}export function saveTeamSettings(){g.save()}let p
function b(){if(!p){p=new Map
for(const e of Object.values(l.data.teams))for(const t of e.members)p.set(t.id,e.id)}return p}function k(e){return e?l.data.teams[e]:void 0}export function findTeamByName(e){const t=String(e??"").toLowerCase()
return Object.values(l.data.teams).find(e=>e.name.toLowerCase()===t)}export function allTeams(){return Object.values(l.data.teams)}function y(e){const n=String(e??"").toLowerCase()
return t.getAllPlayers().find(e=>e.name.toLowerCase()===n)}function h(e,t){return String(e??"").replace(/§./g,"").replace(/\s+/g," ").trim().slice(0,t)}function T(e){const n=t.getAllPlayers().find(t=>t.id===e)
n&&f(n)}function v(e){for(const t of e.members)T(t.id)}function w(e,n,r){const o=t.getAllPlayers()
for(const t of e.members){if(t.id===r)continue
const e=o.find(e=>e.id===t.id)
e&&c(e,n)}}export function getTeam(e){const t=k(b().get(e.id))
return t?{...t}:void 0}export function sameTeam(e,t){if(!e||!t)return!1
const n=b().get(e.id),r=b().get(t.id)
return void 0!==n&&n===r}export function hud(e){return{team:getTeam(e)?.name??"none"}}export function getTeamById(e){const t=k(e)
return t?{...t,members:t.members.map(e=>({...e}))}:void 0}export function teamIdOf(e){return b().get(e)}const $=[]
export function onTeamChange(e){"function"==typeof e&&$.push(e)}function x(e,t,n){const r={type:e,team:{...t,members:t.members.map(e=>({...e}))}}
n&&(r.playerId=n.id,r.playerName=n.name)
for(const t of $)try{t(r)}catch(t){console.warn(`[SkyGen] social.teams.onTeamChange(${e}): ${t}\n${t?.stack??""}`)}}function I(e){return Object.values(l.data.teams).some(t=>t.tag===e)}export function createTeam(e,t,n){if(!teamSettings().enabled)return{ok:!1,error:"Teams are disabled."}
if(getTeam(e))return{ok:!1,error:"You are already in a team."}
if((t=h(t,24)).length<2)return{ok:!1,error:"Team name must be at least 2 plain letters or numbers."}
if(findTeamByName(t))return{ok:!1,error:"A team with that name already exists."}
const a=teamSettings().createCost
if(a>0&&!o(e,a))return{ok:!1,error:`You need ${r(a)} to create a team.`}
const i=function(e){if(!I(e))return e
for(let t=1;t<=9;t++){const n=(e.slice(0,4)+t).slice(0,5)
if(!I(n))return n}return e}(function(e){const t=String(e??"").replace(/[^A-Za-z0-9]/g,"").toUpperCase().slice(0,5)
return t.length>=2?t:void 0}(n)??function(e){let t=e.replace(/[^A-Za-z0-9]/g,"").toUpperCase().slice(0,5)
return t.length<2&&(t=(t+"XXXXX").slice(0,2)),t}(t)),m=`t_${Date.now()}_${Math.floor(1e3*Math.random())}`,s={id:m,name:t,tag:i,ownerId:e.id,members:[{id:e.id,name:e.name}],created:Date.now()}
return l.data.teams[m]=s,l.save(),b().set(e.id,m),v(s),x("create",s,e),{ok:!0,team:s}}const j=new Map
function S(t){const n=j.get(t)
var r
n&&(r=n,e.currentTick>r.deadline)&&j.delete(t)}export function getPendingInvite(e){return S(e.id),j.get(e.id)}export function inviteToTeam(t,n){const r=getTeam(t)
if(!r)return{ok:!1,error:"You are not in a team."}
if(r.ownerId!==t.id)return{ok:!1,error:"Only the team owner can invite."}
const o=k(r.id)
if(o.members.length>=teamSettings().maxMembers)return{ok:!1,error:`Your team is full (${teamSettings().maxMembers} max).`}
const a=y(n)
return a?a.id===t.id?{ok:!1,error:"You cannot invite yourself."}:getTeam(a)?{ok:!1,error:`${a.name} is already in a team.`}:(S(a.id),j.has(a.id)?{ok:!1,error:`${a.name} already has a pending invite.`}:(j.set(a.id,{teamId:o.id,teamName:o.name,fromName:t.name,deadline:e.currentTick+1200}),c(a,`${t.name} invited you to join team ${o.name}. Use /team accept or the Teams menu.`),function(e,t,n,r){d(e,async e=>{const o=await m(e,"Team Invite",`§f${r}§7 invited you to join §f${n}§7.`),a=j.get(e.id)
a&&a.teamId===t&&(o?acceptInvite(e):denyInvite(e))})}(a,o.id,o.name,t.name),{ok:!0,target:a})):{ok:!1,error:"That player is not online."}}export function acceptInvite(e){const t=getPendingInvite(e)
if(!t)return{ok:!1,error:"You have no pending invite."}
if(getTeam(e))return j.delete(e.id),{ok:!1,error:"You are already in a team."}
const n=k(t.teamId)
return n?n.members.length>=teamSettings().maxMembers?(j.delete(e.id),{ok:!1,error:"That team is now full."}):(n.members.push({id:e.id,name:e.name}),l.save(),b().set(e.id,n.id),j.delete(e.id),v(n),w(n,`${e.name} joined the team.`,e.id),x("join",n,e),{ok:!0,team:n}):(j.delete(e.id),{ok:!1,error:"That team no longer exists."})}export function denyInvite(e){const t=j.get(e.id)
return j.delete(e.id),t?{ok:!0}:{ok:!1,error:"You have no pending invite."}}export function leaveTeam(e){const t=getTeam(e)
if(!t)return{ok:!1,error:"You are not in a team."}
const n=k(t.id),r={...n,members:[...n.members]}
if(n.members=n.members.filter(t=>t.id!==e.id),b().delete(e.id),T(e.id),0===n.members.length)return delete l.data.teams[n.id],l.save(),x("disband",r,e),{ok:!0,disbanded:!0}
const o=n.ownerId===e.id
return o&&(n.ownerId=n.members[0].id,w(n,`${n.members[0].name} is now the team owner.`)),l.save(),w(n,`${e.name} left the team.`),x("leave",n,e),o&&x("owner",n),{ok:!0,disbanded:!1}}function C(e,t){const n=String(t??"").toLowerCase()
return e.members.find(e=>e.name.toLowerCase()===n)}export function kickMember(e,t){const n=getTeam(e)
if(!n)return{ok:!1,error:"You are not in a team."}
if(n.ownerId!==e.id)return{ok:!1,error:"Only the team owner can kick."}
const r=k(n.id),o=C(r,t)
if(!o)return{ok:!1,error:`${t} is not on your team.`}
if(o.id===e.id)return{ok:!1,error:"You cannot kick yourself - use leave or disband."}
r.members=r.members.filter(e=>e.id!==o.id),b().delete(o.id),l.save(),T(o.id)
const a=y(o.name)
return a&&s(a,`You were kicked from ${r.name}.`),w(r,`${o.name} was kicked from the team.`),x("kick",r,o),{ok:!0,target:o}}export function disbandTeamById(e){const t=k(e)
if(!t)return{ok:!1,error:"That team does not exist."}
for(const e of t.members)b().delete(e.id)
return delete l.data.teams[e],l.save(),w(t,`${t.name} has been disbanded.`),v(t),x("disband",t),{ok:!0,name:t.name}}export function disbandTeam(e){const t=getTeam(e)
return t?t.ownerId!==e.id?{ok:!1,error:"Only the team owner can disband."}:disbandTeamById(t.id):{ok:!1,error:"You are not in a team."}}export function promoteOwner(e,t){const n=getTeam(e)
if(!n)return{ok:!1,error:"You are not in a team."}
if(n.ownerId!==e.id)return{ok:!1,error:"Only the team owner can promote."}
const r=k(n.id),o=C(r,t)
return o?(r.ownerId=o.id,l.save(),w(r,`${o.name} is now the team owner.`),x("owner",r),{ok:!0,target:o}):{ok:!1,error:"That player is not on your team."}}export function sendTeamChat(e,n){const r=getTeam(e)
return r?(n=h(n,200))?(function(e,n){for(const r of t.getAllPlayers())e.members.some(e=>e.id===r.id)&&r.sendMessage(n)}(k(r.id),`§8[§bTeam§8] §f${e.name}§7: ${n}`),{ok:!0}):{ok:!1,error:"Message cannot be empty."}:{ok:!1,error:"You are not in a team."}}function M(e){const n=Object.fromEntries(i("kills",1e5).map(e=>[e.name,e.value])),r=t.getAllPlayers()
return e.members.reduce((e,t)=>{const o=r.find(e=>e.id===t.id)
return e+(o?a(o,"kills"):n[t.name]??0)},0)}export function teamInfoText(e){if(!e)return"§7No such team."
const t=e.members.find(t=>t.id===e.ownerId)
return`§f[${e.tag}] ${e.name}\n§7Owner: §f${t?.name??"?"}\n§7Members (${e.members.length}/${teamSettings().maxMembers}): §f${e.members.map(e=>e.name).join(", ")}\n§7Combined kills: §f${M(e)}`}export function listTeamsText(){const e=allTeams().sort((e,t)=>t.members.length-e.members.length)
return e.length?e.map(e=>`§f[${e.tag}] ${e.name} §8- §7${e.members.length}/${teamSettings().maxMembers} members`).join("\n"):"§7No teams exist yet."}export function teamLeaderboardText(){const e=allTeams().map(e=>({name:e.name,tag:e.tag,kills:M(e)})).sort((e,t)=>t.kills-e.kills).slice(0,10)
return e.length?e.map((e,t)=>`§7${t+1}. §f[${e.tag}] ${e.name} §8- §c${e.kills} kills`).join("\n"):"§7No teams yet."}t.afterEvents.entityHurt.subscribe(e=>{try{if(!teamSettings().friendlyFire)return
const t=e.hurtEntity,n=e.damageSource?.damagingEntity
if("minecraft:player"!==t?.typeId||"minecraft:player"!==n?.typeId)return
if(t.id===n.id||!sameTeam(t,n))return
if(!t.isValid)return
const r=t.getComponent("minecraft:health")
if(!r||r.currentValue<=0)return
r.setCurrentValue(Math.min(r.effectiveMax,r.currentValue+e.damage))}catch(e){console.warn(`[SkyGen] social.teams.friendlyFire: ${e}\n${e?.stack??""}`)}})
