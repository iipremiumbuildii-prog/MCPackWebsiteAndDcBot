import{ItemStack as t,system as e,world as o}from"@minecraft/server"
import{every as n,warnThrottled as i}from"../core/events.js"
import{F as r}from"./data.js"
import{levelOf as c}from"./active.js"
const a=new Map,s=[{id:"minecraft:cod",weight:60},{id:"minecraft:salmon",weight:25},{id:"minecraft:pufferfish",weight:13},{id:"minecraft:tropical_fish",weight:2}]
let f=Math.random
export function setFishRandom(t){f="function"==typeof t?t:Math.random}export function pickFish(){let t=100*f()
for(const e of s)if(t-=e.weight,t<0)return e.id
return s[0].id}export function onHookSpawn(t){if("minecraft:fishing_hook"!==t?.typeId)return!1
let o,n=1/0
try{for(const e of t.dimension.getPlayers({location:t.location,maxDistance:4})){const i=(e.location.x-t.location.x)**2+(e.location.y-t.location.y)**2+(e.location.z-t.location.z)**2
i<n&&(n=i,o=e)}}catch{return!1}const i=o?c(o,"lure"):0
return!!i&&(a.set(t.id,{hook:t,player:o,wet:0,need:r.lureTicks(i),born:e.currentTick}),!0)}export function reelIn(e){const{hook:o,player:n}=e,i={...o.location},r=o.dimension.spawnItem(new t(pickFish(),1),i),c=n.location,a={x:c.x-i.x,y:c.y-i.y,z:c.z-i.z},s=Math.hypot(a.x,a.y,a.z)
try{r.applyImpulse({x:.1*a.x,y:.1*a.y+.08*Math.sqrt(s),z:.1*a.z})}catch{}o.remove()
try{n.addExperience(1+Math.floor(6*f()))}catch{}return r}export function checkHooks(t=5){const o=e.currentTick
for(const[e,n]of a){if(!n.hook.isValid||!n.player.isValid||o-n.born>1200){a.delete(e)
continue}let r=!1
try{r=!0===n.hook.isInWater}catch{r=!1}if(r&&(n.wet+=t,!(n.wet<n.need))){a.delete(e)
try{reelIn(n)}catch(t){i("sgenchant.lure",t)}}}}let l=!1
export function wireFishing(){l||(l=!0,o.afterEvents.entitySpawn.subscribe(t=>{try{onHookSpawn(t.entity)}catch(t){i("sgenchant.lure.spawn",t)}}),n(5,"sgenchant.lure",()=>{a.size&&checkHooks(5)}))}