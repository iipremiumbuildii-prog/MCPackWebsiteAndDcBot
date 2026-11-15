import{system as e,world as t}from"@minecraft/server"
import{every as n,warnThrottled as i}from"../core/events.js"
import{settings as r}from"../core/settings.js"
const o=.05,c=new Map
let a
export function setIdleKeepAlive(e){a="function"==typeof e?e:void 0}function s(e){try{return!0===a?.(e)}catch(e){return i("antiidle.keepalive",e),!1}}function l(e,t){const n=Math.abs(e-t)%360
return Math.min(n,360-n)}export function idleSeconds(t){const n=c.get(t.id)
return n?Math.floor((e.currentTick-n.since)/20):0}function d(e,t,n,i){const r=e.location,a=e.getRotation(),s=c.get(e.id)
s&&!function(e,t,n){return Math.abs(t.x-e.x)>o||Math.abs(t.y-e.y)>o||Math.abs(t.z-e.z)>o||l(n.x,e.rx)>2||l(n.y,e.ry)>2}(s,r,a)?t-s.since<n||t-s.nudgedAt<i||e.isSleeping||(s.flip=!s.flip,s.nudgedAt=t,e.teleport(r,{dimension:e.dimension,rotation:{x:s.rx,y:s.ry+(s.flip?.5:0)},checkForBlocks:!1})):c.set(e.id,{x:r.x,y:r.y,z:r.z,rx:a.x,ry:a.y,since:t,nudgedAt:0,flip:!1})}export function initAntiIdle(){n(100,"antiidle.sweep",()=>{const n=r(),o=t.getAllPlayers(),a=n.antiIdleNudge?o:o.filter(s)
if(!a.length)return void(c.size&&c.clear())
const l=e.currentTick,f=20*Math.max(30,n.antiIdleAfterSeconds),u=20*Math.max(30,n.antiIdleEverySeconds)
for(const e of a)try{d(e,l,f,u)}catch(e){i("antiidle.player",e)}}),t.afterEvents.playerLeave.subscribe(e=>c.delete(e.playerId))}