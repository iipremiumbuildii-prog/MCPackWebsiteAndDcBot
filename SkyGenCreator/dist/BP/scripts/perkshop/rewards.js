import{registerRewardType as e}from"../core/rewards.js"
import{err as r,info as t,modal as o,ok as a}from"../core/ui.js"
import{MAX_PASS_HOURS as n,PERKS as i,perkCfg as s,perkDef as u,roman as p}from"./catalog.js"
import{activePass as m,addPass as d,grantLevel as l,ownedLevel as f,topUpPass as c}from"./perks.js"
import{syncEffects as k}from"./effects.js"
function h(e,r){return Math.max(1,Math.min(e.max,Math.floor(Number(r.level))||1))}function $(e){const r=Math.floor(Number(e.hours))
return Number.isFinite(r)&&r>0?Math.min(n,r):0}function b(e,r){return e.max>1?`${e.name} ${p(r)}`:e.name}function w(e){return e>=48&&e%24==0?e/24+"-day":`${e}h`}export function givePerkReward(e,o){const i=u(o?.perk)
if(!i)return!1
const p=h(i,o),x=$(o),v=s(i.id)?.enabled?"":" §8(the server has it switched off right now)"
if(x>0){const t=o.topUp?c(e,i.id,p,x):d(e,i.id,p,x,!0)
if(!t.ok)return r(e,`Your ${b(i,p)} pass could not be added: ${t.reason}`),!1
if(t.cut){const r=m(e,i.id)?.l??p
a(e,`Your §f${b(i,r)}§a pass is topped up to the ${n/24}-day maximum!${v}`)}else a(e,`You got a ${w(x)} §f${b(i,p)}§a pass!${v}`)}else l(e,i.id,p)?a(e,`You got the §f${b(i,p)}§a perk!${v}`):t(e,`You already own §f${b(i,f(e,i.id))}§7 - that perk reward changed nothing.`)
return k(e),!0}export function describePerkReward(e){const r=u(e?.perk)
if(!r)return`§8(unknown perk "${e?.perk}")`
const t=$(e)
return`§d${b(r,h(r,e))} ${t?`${w(t)} pass`:"perk"}`}e("perk",{label:"Perk",give:givePerkReward,describe:describePerkReward,pick:async function(e){const t=await o(e,{title:"Add a perk",fields:[{key:"perk",type:"dropdown",label:"Perk",options:i.map(e=>`${e.name} (max ${p(e.max)})`)},{key:"level",type:"slider",label:"Level (capped at the perk's max)",min:1,max:3,value:1},{key:"hours",type:"text",label:`Hours for a timed pass (1-${n}), or empty for a permanent level`,placeholder:"24"}]})
if(!t)return
const a=i[t.perk]
if(!a)return
const s=Math.max(1,Math.min(a.max,Math.floor(t.level)))
if(!t.hours)return{perk:a.id,level:s}
const u=Number(t.hours)
if(!(!Number.isInteger(u)||u<1||u>n))return{perk:a.id,level:s,hours:u}
r(e,`Hours must be a whole number from 1 to ${n}.`)}})
