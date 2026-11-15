import{GameMode as t,world as e}from"@minecraft/server"
import{warnThrottled as o}from"../core/events.js"
import{suspendHud as n}from"../hud/hud.js"
export const VANISH_FLAG="sg:vanish"
export const LOOK_DEGREES=5
const r=new Map
function i(t,e){const o=Math.abs(t-e)%360
return Math.min(o,360-o)}export function sampleLook(t,e){let n
try{n=t.getRotation()}catch(t){return void o("koth.activity.rotation",t)}const a=r.get(t.id);(!a||i(n.x,a.rx)>5||i(n.y,a.ry)>5)&&r.set(t.id,{rx:n.x,ry:n.y,at:e})}export function idleSecondsOf(t,e){const o=r.get(t.id)
return o?Math.floor((e-o.at)/20):0}export function isIdle(t,e,o){return o>0&&idleSecondsOf(t,e)>=o}export function isVanished(t){return!0===t.getDynamicProperty("sg:vanish")}export function inPlayMode(e){const o=e.getGameMode()
return o!==t.Creative&&o!==t.Spectator}export function canEarn(t){return t.isValid&&!isVanished(t)&&inPlayMode(t)}export function canPlayHill(t,e,o){return canEarn(t)&&!isIdle(t,e,o)}export function forgetLooks(t){r.delete(t)}e.afterEvents.playerLeave.subscribe(t=>forgetLooks(t.playerId))
export function actionBar(t,e){try{n(t,30),t.onScreenDisplay.setActionBar(e)}catch(t){o("koth.actionbar",t)}}