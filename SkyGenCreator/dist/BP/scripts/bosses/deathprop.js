import{system as t,world as e}from"@minecraft/server"
import{safe as o}from"../core/events.js"
export const SCRIPT_PROPS={"sg:boss_colossus":"sg:colossus_death"}
export const PROP_CHECK_TICKS=25
export const PROP_NEAR=3
export function onDeathPropDie(e){const s=e.deadEntity,n=SCRIPT_PROPS[s?.typeId]
if(!n)return
let r,i
try{r=s.dimension
const t=s.location
i={x:t.x,y:t.y,z:t.z}}catch{return}t.runTimeout(o("bosses.deathprop",()=>{try{if(r.getEntities({type:n,location:i,maxDistance:3}).length)return
r.spawnEntity(n,i)}catch{}}),25)}let s=!1
export function initDeathProps(){s||(s=!0,e.afterEvents.entityDie.subscribe(o("bosses.deathprop.die",onDeathPropDie),{entityTypes:Object.keys(SCRIPT_PROPS)}))}