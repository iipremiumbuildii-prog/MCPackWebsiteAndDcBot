import{Store as e}from"../core/db.js"
import{command as t}from"../core/cmd.js"
import{ok as r}from"../core/ui.js"
import{duration as o}from"../core/util.js"
const i=new e("eco_boosters",()=>({}))
function n(e){const t=i.data[e.id]
if(t&&"number"==typeof t.expiresAt&&Number.isFinite(t.expiresAt))return t.expiresAt>Date.now()?t:void 0}export function getBoosterMultiplier(e){const t=n(e)
if(!t)return 1
const r=Number(t.multiplier)
return!Number.isFinite(r)||r<=0?1:Math.min(100,r)}export function getBoosterSeconds(e){const t=n(e)
return t?Math.max(0,Math.ceil((t.expiresAt-Date.now())/1e3)):0}export function setBooster(e,t,r){i.data[e.id]={multiplier:Math.min(100,Math.max(.01,t)),expiresAt:Date.now()+6e4*r},pruneExpired(),i.save()}export function pruneExpired(){const e=Date.now()
let t=0
for(const[r,o]of Object.entries(i.data))"number"==typeof o?.expiresAt&&o.expiresAt>e||(delete i.data[r],t++)
return t}t({name:"booster",description:"Give a player a temporary sell multiplier",permission:"admin",console:!0,params:[{name:"player",type:"player"},{name:"multiplier",type:"float"},{name:"minutes",type:"int"}]},(e,t,i,n)=>{const s=t[0]
return s?Number.isFinite(i)&&Number.isFinite(n)?i>0&&n>0?i>100?e.fail("The largest booster is 100x."):(setBooster(s,i,n),r(s,`You got a §e${i}x§r sell booster for ${o(60*n)}!`),void e.reply(`Gave ${s.name} a ${i}x booster for ${n}m.`)):e.fail("Multiplier and minutes must be positive."):e.fail("Multiplier and minutes must be numbers."):e.fail("Player not found (they must be online).")})
export function clearBooster(e){return!!Object.prototype.hasOwnProperty.call(i.data,e)&&(delete i.data[e],i.save(),!0)}