import{world as e}from"@minecraft/server"
import{Store as t,getPlayerData as n,setPlayerData as r}from"../core/db.js"
import{command as i}from"../core/cmd.js"
import{warnThrottled as a}from"../core/events.js"
import{isAdmin as o,requireAdmin as l}from"../core/perm.js"
import{fmtMoney as s,getMoney as p,takeMoney as u}from"../core/money.js"
import{confirm as c,err as m,flow as f,menu as d,modal as x,ok as k}from"../core/ui.js"
import{parseAmount as y}from"../core/util.js"
import{getTeam as b}from"../social/teams.js"
export const DEFAULT_RANKS=[{id:"rookie",name:"Rookie",prefix:"§7[Rookie]§r ",cost:0,sellMultiplier:1},{id:"miner",name:"Miner",prefix:"§a[Miner]§r ",cost:5e3,sellMultiplier:1.1},{id:"driller",name:"Driller",prefix:"§b[Driller]§r ",cost:5e4,sellMultiplier:1.25},{id:"tycoon",name:"Tycoon",prefix:"§e[Tycoon]§r ",cost:5e5,sellMultiplier:1.5},{id:"mogul",name:"Mogul",prefix:"§6[Mogul]§r ",cost:5e6,sellMultiplier:1.85},{id:"legend",name:"Legend",prefix:"§c§l[Legend]§r ",cost:5e7,sellMultiplier:2.25}]
const R=new t("eco_ranks",()=>({list:DEFAULT_RANKS.map(e=>({...e}))}))
function g(){return R.data.list}function h(e){R.data.list=e,R.save()}const M=new Map
function $(e,t){r(e,"rank",t),M.set(e.id,t)}export function forgetRankCache(e){M.delete(e)}function w(e){const t=g().findIndex(t=>t.id===function(e){let t=M.get(e.id)
return void 0===t&&(t=n(e,"rank",g()[0].id),M.set(e.id,t)),t}(e))
return t<0?0:t}export function getRank(e){const t=g()[w(e)]
return{id:t.id,name:t.name,prefix:t.prefix,sellMultiplier:t.sellMultiplier}}const v=[]
export function addNameTagPart(e,{first:t=!1}={}){"function"==typeof e&&(t?v.unshift(e):v.push(e))}function A(e){let t="",n=e.name
const r=[]
for(const i of v)try{const a=i(e)
a?.before&&(t+=a.before),a?.name&&(n=a.name),a?.below&&r.push(a.below)}catch(e){a("eco.nameTagPart",e)}return{before:t,name:n,below:r}}export function applyPrefix(e){const t=b(e),n=t?` §8[§b${t.tag}§8]§r`:"",r=A(e),i=[r.before+getRank(e).prefix+r.name+n,...r.below].join("\n")
e.nameTag!==i&&(e.nameTag=i)}export function chatNameParts(e){const t=A(e)
return{before:t.before,prefix:getRank(e).prefix,name:t.name,team:b(e)?.name}}export function listRanks(){return g().map(e=>({id:e.id,name:e.name,prefix:e.prefix}))}export function setPlayerRank(e,t){return!!g().some(e=>e.id===t)&&($(e,t),applyPrefix(e),!0)}export function initRanks(){e.afterEvents.playerSpawn.subscribe(e=>applyPrefix(e.player)),e.afterEvents.playerLeave.subscribe(e=>forgetRankCache(e.playerId))}function N(e){const t=w(e)
return g().map((e,n)=>`${n===t?"§a> ":"§7  "}${e.prefix}§r §8- cost ${0===n?"-":s(e.cost)}, §f${e.sellMultiplier}x§7 sell`).join("\n")}export function openRanks(e,t){return d(e,{title:"Ranks",body:N(e),buttons:[{text:"Rank Up...",run:()=>openRankup(e,t)}],back:t})}export async function openRankup(e,t){const n=g()[w(e)+1]
if(!n)return m(e,"You are already the highest rank."),t?.()
if(!(p(e)>=n.cost))return m(e,`You need ${s(n.cost)} to rank up to ${n.name}.`),t?.()
if(!await c(e,"Rank Up",`Become ${n.prefix}§r for ${s(n.cost)}?`))return t?.()
const r=g()[w(e)+1]
return r&&r.id===n.id&&r.cost===n.cost?u(e,r.cost)?($(e,r.id),applyPrefix(e),k(e,`You are now ${r.prefix}§r!`),t?.()):(m(e,"You can no longer afford that."),t?.()):(m(e,"The rank ladder changed - open Rank Up again."),t?.())}i({name:"ranks",description:"Show the rank ladder"},e=>f(e.player,e=>openRanks(e))),i({name:"rankup",description:"Spend money to rank up"},e=>f(e.player,e=>openRankup(e)))
export function openRankAdmin(t,n){return o(t)?d(t,{title:"Ranks",body:N(t),buttons:[...g().map((e,r)=>({text:`Edit ${e.name}`,run:()=>async function(e,t,n){const r=g(),i=r[t],a=await x(e,{title:`Edit ${i.name}`,fields:[{key:"name",type:"text",label:"Name",value:i.name},{key:"prefix",type:"text",label:"Nametag prefix (§ colour codes allowed)",value:i.prefix},{key:"cost",type:"text",label:"Cost to reach this rank",value:String(i.cost)},{key:"sellMultiplier",type:"text",label:"Sell multiplier",value:String(i.sellMultiplier)}]})
if(!a)return n()
if(!l(e))return
const o=y(a.cost),s=parseFloat(a.sellMultiplier)
return!Number.isFinite(o)||o<0?m(e,"Cost must be a number."):!Number.isFinite(s)||s<=0||s>1e3?m(e,"Sell multiplier must be between 0 and 1000."):(r[t]={...i,name:a.name,prefix:a.prefix,cost:o,sellMultiplier:s},h(r),k(e,"Rank saved."),n())}(t,r,()=>openRankAdmin(t,n))})),{text:"§a+ Add Rank",run:()=>async function(e,t){const n=await x(e,{title:"Add Rank",fields:[{key:"name",type:"text",label:"Name",placeholder:"Overlord"},{key:"prefix",type:"text",label:"Nametag prefix",placeholder:"§d[Overlord]§r "},{key:"cost",type:"text",label:"Cost",placeholder:"100m"},{key:"sellMultiplier",type:"text",label:"Sell multiplier",placeholder:"3"}]})
if(!n||!n.name)return t()
if(!l(e))return
const r=y(n.cost),i=parseFloat(n.sellMultiplier)
if(!Number.isFinite(r)||r<0||!Number.isFinite(i)||i<=0||i>1e3)return m(e,"Cost and sell multiplier must be numbers (multiplier up to 1000).")
const a=g()
return a.push({id:`rank_${Date.now()}`,name:n.name,prefix:n.prefix||`§7[${n.name}]§r `,cost:r,sellMultiplier:i}),h(a),k(e,"Rank added."),t()}(t,()=>openRankAdmin(t,n))},...g().map((e,r)=>({text:`§cDelete ${e.name}`,run:()=>function(e,t,n){if(!l(e))return
const r=g()
return r.length<=1?m(e,"At least one rank must exist."):(r.splice(t,1),h(r),k(e,"Rank removed."),n())}(t,r,()=>openRankAdmin(t,n))})),{text:"Set a Player's Rank",run:()=>function(t,n){const r=e.getAllPlayers()
return r.length?d(t,{title:"Set Player Rank",buttons:r.map(e=>({text:e.name,run:()=>function(e,t,n){return d(e,{title:`${t.name} -> Rank`,buttons:g().map(n=>({text:n.name,run:()=>{if(l(e)){if(!t.isValid)return m(e,"That player left.")
$(t,n.id),applyPrefix(t),k(e,`${t.name} is now ${n.name}.`)}}})),back:n})}(t,e,n)})),back:n}):m(t,"No players online.")}(t,()=>openRankAdmin(t,n))}],back:n}):m(t,"Admins only.")}