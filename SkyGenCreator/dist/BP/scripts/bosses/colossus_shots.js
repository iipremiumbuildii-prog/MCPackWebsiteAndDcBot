import{GameMode as t,MolangVariableMap as e,world as o}from"@minecraft/server"
import{safe as r,warnThrottled as n}from"../core/events.js"
export const BOSS="sg:boss_colossus"
export const SHARD="sg:colossus_shard"
export const SHOT_PROP="sg:shot"
export const SHOT_WRAP=8
export const MUZZLE={right:0,up:2.719,forward:1.295}
export const SHARD_BOX=.45
export const CONE="sg:colossus_blast_cone"
export const SHOT={speed:1.4,gravity:.025,inertia:.99,uncertaintyBase:6,uncertaintyMultiplier:1}
const s={Peaceful:0,Easy:1,Normal:2,Hard:3},c=t=>t*Math.PI/180,i=t=>{try{return t?.typeId}catch{return}}
export function muzzleAt(t,e,o=MUZZLE){const r=-Math.sin(c(e)),n=Math.cos(c(e)),s=-Math.cos(c(e)),i=-Math.sin(c(e))
return{x:t.x+r*o.forward+s*o.right,y:t.y+o.up,z:t.z+n*o.forward+i*o.right}}export function muzzleClear(t,e,o,r=MUZZLE){const n=muzzleAt(e,o,{...r,forward:0}),s={x:-Math.sin(c(o)),y:0,z:Math.cos(c(o))},i=r.forward+.225+.1
for(const e of[.05,.4]){const o={x:n.x,y:n.y+e,z:n.z}
if(t.getBlockFromRay(o,s,{maxDistance:i,includeLiquidBlocks:!1,includePassableBlocks:!1}))return!1}return!0}export function heightAt(t,e,o=SHOT.speed,r=SHOT.gravity,n=SHOT.inertia){let s=o*Math.cos(c(e)),i=o*Math.sin(c(e)),a=0,u=0
for(let e=0;e<200;e++){const e=a+s,o=u+i
if(e>=t)return u+(o-u)*(t-a)/(e-a)
if(a=e,u=o,s*=n,i=i*n-r,s<1e-4)break}return-1/0}export function aimVelocity(t,e,o=SHOT.speed,r=SHOT.gravity,n=SHOT.inertia){const s=e.x-t.x,i=e.z-t.z,a=e.y-t.y,u=Math.hypot(s,i)
if(u<.5){const t=Math.hypot(s,a,i)||1
return{x:s/t*o,y:a/t*o,z:i/t*o}}let y=35,l=-1/0
for(let t=-85;t<=70;t+=1){const e=heightAt(u,t,o,r,n)
e>l&&([y,l]=[t,e])}let h=y
if(l>=a){let[t,e]=[-85,y]
for(let s=0;s<40;s++){const s=(t+e)/2
heightAt(u,s,o,r,n)<a?t=s:e=s}h=(t+e)/2}const p=o*Math.cos(c(h))
return{x:s/u*p,y:o*Math.sin(c(h)),z:i/u*p}}export function aimPoint(t){const e=t.location
let o=1
try{o=Math.min(1.1,Math.max(.3,.62*(t.getHeadLocation().y-e.y)))}catch{}return{x:e.x,y:e.y+o,z:e.z}}export function shotUncertainty(){let t=s.Normal
try{t=s[o.getDifficulty()]??t}catch{}return Math.max(0,SHOT.uncertaintyBase-t*SHOT.uncertaintyMultiplier)}export function bumpShot(t){try{const e=Number(t.getProperty("sg:shot")??0)
t.setProperty("sg:shot",(e+1)%8)}catch(t){n("bosses.colossus.shot_prop",t)}}export function launchFromChest(o,r,s){let i,u
try{u=o.getRotation().y,i=muzzleAt(o.location,u)}catch(t){return void n("bosses.colossus.muzzle",t)}let y=!1
try{y=muzzleClear(o.dimension,o.location,u)}catch(t){n("bosses.colossus.muzzle_ray",t)}if(!y)return
const l=function(e){try{const t=e.target
if(t?.isValid)return t}catch{}try{return e.dimension.getPlayers({location:e.location,maxDistance:32,closest:1,excludeGameModes:[t.Creative,t.Spectator]})[0]}catch{return}}(o)
let h
if(l){const{gravity:t,inertia:e}=function(t){try{return{gravity:a(t.gravity,SHOT.gravity),inertia:a(t.airInertia,SHOT.inertia)}}catch{return{gravity:SHOT.gravity,inertia:SHOT.inertia}}}(s)
h=aimVelocity(i,aimPoint(l),SHOT.speed,t,e)}else{const t=function(t,e){try{const e=t.getVelocity(),o=Math.hypot(e.x,e.y,e.z)
if(o>.001)return{x:e.x/o,y:e.y/o,z:e.z/o}}catch{}return{x:-Math.sin(c(e)),y:0,z:Math.cos(c(e))}}(r,u)
h={x:t.x*SHOT.speed,y:t.y*SHOT.speed,z:t.z*SHOT.speed}}try{r.teleport(i)}catch(t){return void n("bosses.colossus.teleport",t)}const p=shotUncertainty()
try{s.shoot(h,{uncertainty:p})}catch(t){n("bosses.colossus.shoot",t)
try{r.clearVelocity(),r.applyImpulse(h)}catch(t){n("bosses.colossus.impulse",t)}}return function(t,o,r){try{const n=Math.hypot(r.x,r.y,r.z)||1,s=new e
s.setVector3("variable.aim",{x:r.x/n,y:r.y/n,z:r.z/n}),t.spawnParticle(CONE,{x:o.x,y:o.y+.225,z:o.z},s)}catch(t){n("bosses.colossus.cone",t)}}(o.dimension,i,h),{from:i,velocity:h,uncertainty:p}}const a=(t,e)=>"number"==typeof t&&Number.isFinite(t)?t:e
export function onShardSpawn(t){const e=t.entity
if(i(e)!==SHARD)return
let o
try{o=e.getComponent("minecraft:projectile")}catch{return}if(!o)return
const r=function(t,e){let o
try{o=e.owner}catch{o=void 0}if(o)return i(o)===BOSS?o:void 0
try{const o=t.dimension.getEntities({type:BOSS,location:t.location,maxDistance:5}).find(t=>"throw"===t.getProperty("sg:state"))
return o&&(e.owner=o),o}catch{return}}(e,o)
r&&(launchFromChest(r,e,o),bumpShot(r))}let u=!1
export function initColossusShots(){u||(u=!0,o.afterEvents.entitySpawn.subscribe(r("bosses.colossus.shot",onShardSpawn)))}