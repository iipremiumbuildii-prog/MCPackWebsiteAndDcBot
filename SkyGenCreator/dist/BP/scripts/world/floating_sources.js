import{ScoreboardIdentityType as e,world as t}from"@minecraft/server"
import{Store as n}from"../core/db.js"
import{fmtMoney as o}from"../core/money.js"
import{commas as r,compact as i,duration as a,prettyId as l}from"../core/util.js"
import{stripCodes as s}from"../hud/render.js"
export const SOURCES=[{id:"money",label:"Money",fmt:"money"},{id:"networth",label:"Net Worth",fmt:"money"},{id:"kills",label:"Kills"},{id:"deaths",label:"Deaths"},{id:"mined",label:"Blocks Mined"},{id:"playtime",label:"Playtime",fmt:"time"},{id:"bestStreak",label:"Best Streak"},{id:"earned",label:"Money Earned",fmt:"money"},{id:"gens",label:"Gens Owned"},{id:"duelWins",label:"Duel Wins"},{id:"bounty",label:"Bounties",fmt:"money"}]
export const OBJ="obj:"
const c=new Map(SOURCES.map(e=>[e.id,e]))
export function isObjectiveSource(e){return"string"==typeof e&&e.startsWith(OBJ)&&e.length>4}export function validSource(e){return c.has(e)||isObjectiveSource(e)}export function sourceLabel(e){const n=c.get(e)
if(n)return n.label
if(!isObjectiveSource(e))return String(e)
const o=e.slice(4),r=t.scoreboard.getObjective(o)
return(r?.isValid?s(r.displayName||o):o)||o}export const FORMATS=[{id:"auto",name:"Auto (money as money, playtime as time)"},{id:"commas",name:"Full number: 1,234,567"},{id:"compact",name:"Short: 1.2M"},{id:"money",name:"Money: $1,234"}]
export function formatValue(e,t,n){const l=t&&"auto"!==t?t:c.get(n)?.fmt??"commas",s=Number(e)||0
return"money"===l?o(s):"time"===l?a(s):"compact"===l?i(s):r(s)}const m=new n("floating_names",()=>({})),u=/^commands\./
let d=-1/0
function f(e){try{return e.getEntity?.()}catch{return}}export function participantName(t){const n=t?.type
if(n===e.Player){const e=f(t)
if(e&&"string"==typeof e.name)return e.name
const n=m.data[`i${t.id}`]
if(n)return n
const o=String(t.displayName??"")
return!o||u.test(o)?"(offline player)":o}if(n===e.Entity){const e=f(t)
if(e)return e.nameTag||l(e.typeId)}return String(t?.displayName??"?")}export function objectiveRows(e,n,o,r){const i=t.scoreboard.getObjective(e)
if(!i||!i.isValid)return null
!function(e){if(e-d<100)return
d=e
const n=m.data
let o=!1
for(const e of t.getAllPlayers()){const t=e.scoreboardIdentity
if(!t)continue
const r=`i${t.id}`
n[r]!==e.name&&(delete n[r],n[r]=e.name,o=!0)}const r=Object.keys(n)
for(let e=0;e<r.length-500;e++)delete n[r[e]],o=!0
o&&m.save()}(o)
const a=i.getScores().map(e=>({who:e.participant,value:e.score}))
return a.sort(n?(e,t)=>e.value-t.value:(e,t)=>t.value-e.value),a.slice(0,r).map(e=>({name:participantName(e.who),value:e.value}))}