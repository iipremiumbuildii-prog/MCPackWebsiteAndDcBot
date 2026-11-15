import{ButtonState as e,HudElement as t,HudVisibility as n,InputButton as i,InputPermissionCategory as r,system as o,world as s}from"@minecraft/server"
import{getPlayerData as a,setPlayerData as c}from"../core/db.js"
import{safe as d,warnThrottled as u}from"../core/events.js"
import{err as p,info as f,sound as l}from"../core/ui.js"
import{pauseBoard as m,resumeBoard as h,suspendHud as y}from"../hud/hud.js"
import{getSpawn as k}from"../world/warps.js"
import{acExempt as g}from"../anticheat/movement_exempt.js"
import{colorOf as b,countFirstJoinTry as v,dimName as x,EYE_HEIGHT as T,firstJoinDone as S,firstJoinOwed as w,forgetPlayer as C,FREE_CAMERA as E,getScene as I,joinConfig as j,markFirstJoin as D,rotationTowards as $}from"./data.js"
const M="cine.active",O=Object.values(r).filter(e=>"number"==typeof e),P=Object.values(t).filter(e=>"number"==typeof e),R=P.filter(e=>e!==t.TouchControls),H=new Map,V=new Set,A=[]
export const ticks=e=>Math.max(0,Math.round(20*(Number(e)||0)))
export function isWatching(e){return H.has(e.id)}export function watchingCount(){return H.size}export function onCutsceneEnd(e){A.push(e)}export function buildTimeline(e,t=0){const n=e.options,i=[]
let r=0
n.sound&&i.push({at:0,kind:"sound"}),n.fadeStart.on&&(i.push({at:0,kind:"fade",fade:n.fadeStart}),r=ticks(n.fadeStart.in))
let o=t
return e.points.forEach((e,t)=>{t>0&&n.fadeBetween.on&&(i.push({at:r,kind:"fade",fade:n.fadeBetween}),r+=ticks(n.fadeBetween.in)),o=function(e,t){let n=e
for(;n-t>180;)n-=360
for(;n-t<-180;)n+=360
return n}(e.rot.y,o),0===t&&e.travel>0&&(i.push({at:r,kind:"prime"}),r+=1),i.push({at:r,kind:"camera",index:t,rot:{x:e.rot.x,y:o}}),r+=ticks(e.travel),(e.text||e.subtitle)&&i.push({at:r,kind:"title",index:t}),r+=ticks(e.hold)}),n.fadeEnd.on&&(i.push({at:r,kind:"fade",fade:n.fadeEnd}),r+=ticks(n.fadeEnd.in)),i.push({at:r,kind:"finish"}),i}function J(e){return"focus"===e.options.look?e.options.focus:void 0}export function cameraOptions(e,t){const n=e.points[t.index],i={location:{...n.pos}},r=J(e)
return r?i.facingLocation={...r}:i.rotation={...t.rot},n.travel>0&&(i.easeOptions={easeTime:n.travel,easeType:n.ease}),i}function B(e){return{fadeTime:{fadeInTime:e.in,holdTime:e.hold,fadeOutTime:e.out},fadeColor:b(e.color)}}export function playCutscene(e,t,{reason:i="preview"}={}){if(!e?.isValid)return{ok:!1,error:"That player is not online."}
if(H.has(e.id))return{ok:!1,error:`${e.name} is already watching a cutscene.`}
if(!t?.points?.length)return{ok:!1,error:`"${t?.name}" has no points yet - record some with the Camera Wand.`}
if(e.dimension.id!==t.dim)return{ok:!1,error:`"${t.name}" was recorded in ${x(t.dim)}, but ${e.name} is in ${x(e.dimension.id)}.`}
const s=JSON.parse(JSON.stringify(t)),a=e.getRotation(),d={id:e.id,name:e.name,player:e,scene:s,steps:buildTimeline(s,a.y),index:0,timer:void 0,start:o.currentTick,graceUntil:o.currentTick+20,ending:!1,endReason:"done",titled:!1,reason:i,origin:{dimId:e.dimension.id,location:{...e.location},rotation:{...a}},plan:{perms:[],hud:[]}}
H.set(d.id,d)
try{!function(e){const t=e.player,i=e.scene.options,s=(i.freeze?i.skip?[r.Camera,r.LateralMovement]:[r.Camera,r.Movement]:[]).filter(e=>t.inputPermissions.isPermissionCategoryEnabled(e))
let a=[]
if(i.hideHud){const e=t.onScreenDisplay.getHiddenHudElements()
a=R.filter(t=>!e.includes(t))}e.plan={perms:s,hud:a},c(t,M,{perms:s,hud:a,tick:o.currentTick})
const d=e.steps[e.steps.length-1].at
m(t,d+ticks(e.scene.options.fadeEnd.hold+e.scene.options.fadeEnd.out)+200)
for(const e of s)t.inputPermissions.setPermissionCategory(e,!1)
a.length&&t.onScreenDisplay.setHudVisibility(n.Hide,a),i.skip&&(y(t,80),t.onScreenDisplay.setActionBar("§7Sneak or jump to skip"))}(d)}catch(e){return Y(d,"error",e),{ok:!1,error:`The cutscene could not start: ${e?.message??e}`}}return z(d),{ok:!0}}function L(e){return o.currentTick-e.start}function z(e){if(e.index>=e.steps.length)return
const t=Math.max(0,e.steps[e.index].at-L(e))
e.timer=o.runTimeout(()=>function(e){if(e.timer=void 0,H.get(e.id)===e)try{if(!e.player.isValid)return void Y(e,"left")
for(;e.index<e.steps.length&&e.steps[e.index].at<=L(e);){const t=e.steps[e.index++]
if(N(e,t),H.get(e.id)!==e)return}z(e)}catch(t){Y(e,"error",t)}}(e),t)}function N(e,t){const n=e.player,i=e.scene.options
"sound"===t.kind?l(n,i.sound):"fade"===t.kind?n.camera.fade(B(t.fade)):"prime"===t.kind?n.camera.setCamera(E,{location:n.getHeadLocation(),rotation:n.getRotation()}):"camera"===t.kind?n.camera.setCamera(E,cameraOptions(e.scene,t)):"title"===t.kind?function(e,t){const n=e.scene.points[t],i={fadeInDuration:10,stayDuration:Math.max(ticks(n.hold),40),fadeOutDuration:10}
n.subtitle&&(i.subtitle=n.subtitle),e.player.onScreenDisplay.setTitle(n.text||" ",i),e.titled=!0}(e,t.index):"finish"===t.kind&&Y(e,e.endReason)}export function skipCutscene(e){const t=H.get(e.id)
return t?t.scene.options.skip?(U(t,"skipped"),{ok:!0}):{ok:!1,error:"This cutscene cannot be skipped."}:{ok:!1,error:"You are not watching a cutscene."}}function U(e,t){if(e.ending)return
e.ending=!0,e.endReason=t,void 0!==e.timer&&o.clearRun(e.timer),e.timer=void 0
const n=e.scene.options.fadeEnd
if(n.on){try{e.player.camera.fade(B(n))}catch(t){return void Y(e,"error",t)}e.steps=[{at:L(e)+Math.max(1,ticks(n.in)),kind:"finish"}],e.index=0,z(e)}else Y(e,t)}export function stopCutscene(e){const t=H.get(e.id)
return!!t&&Y(t,"stopped")}function Y(e,t,n){if(H.get(e.id)!==e)return!1
H.delete(e.id),void 0!==e.timer&&o.clearRun(e.timer),e.timer=void 0,n&&u(`cinema.play (${e.scene.name}, ended: ${t})`,n)
const i=e.player
if(i.isValid){if(G(i,e.plan,e.titled),"done"!==t&&"skipped"!==t||(function(e,t){const n=t.scene.options.end
try{if(g(e,"move",40),"back"===n||"spawn"===n&&!k())e.teleport(t.origin.location,{dimension:s.getDimension(t.origin.dimId),rotation:t.origin.rotation})
else if("spawn"===n){const t=k()
e.teleport(t.pos,{dimension:s.getDimension(t.dim),rotation:t.rot})}else if("last"===n){const n=t.scene.points[t.scene.points.length-1],i=J(t.scene),r=i?$(n.pos,i):{...n.rot}
e.teleport({x:n.pos.x,y:n.pos.y-T,z:n.pos.z},{dimension:e.dimension,rotation:r})}}catch(e){u("cinema.placeAfter",e)}}(i,e),function(e,t){const n=t.scene.options.fadeEnd
if(n.on)try{e.camera.fade({fadeTime:{fadeInTime:0,holdTime:n.hold,fadeOutTime:n.out},fadeColor:b(n.color)})}catch(e){u("cinema.endFade",e)}}(i,e)),"error"===t&&p(i,"The cutscene stopped early because of an error. Your camera and controls are back to normal."),"stopped"===t&&f(i,"Your cutscene was stopped."),"join"===e.reason)try{S(i)}catch(e){u("cinema.firstJoin",e)}}else h({id:e.id})
for(const n of A)try{n({playerId:e.id,name:e.name,sceneId:e.scene.id,reason:t})}catch(e){u("cinema.endListener",e)}return!0}function G(e,t,i){let r=!0
const o=(e,t)=>{try{t()}catch(t){r=!1,u(`cinema.restore.${e}`,t)}}
o("camera",()=>e.camera.clear())
for(const n of t.perms)o("input",()=>e.inputPermissions.setPermissionCategory(n,!0))
return t.hud.length&&o("hud",()=>e.onScreenDisplay.setHudVisibility(n.Reset,t.hud)),i&&o("title",()=>e.onScreenDisplay.setTitle("")),o("board",()=>h(e)),r&&o("flag",()=>c(e,M,void 0)),r}export function restoreIfStuck(e){if(H.has(e.id))return!1
const t=a(e,M,void 0)
return!!t&&(G(e,{perms:Array.isArray(t.perms)?t.perms.filter(e=>O.includes(e)):[r.Camera,r.Movement,r.LateralMovement],hud:Array.isArray(t.hud)?t.hud.filter(e=>P.includes(e)):R},!1),console.warn(`[SkyGen] ${e.name} came back from an interrupted cutscene - camera, controls and HUD put back.`),!0)}export function afterJoinCutscene(e,t,n=180){const i=e.id,r=j()
if(!("off"!==r.mode&&I(r.id)&&("first"!==r.mode||w(e))||V.has(i)||H.has(i)))return void t(e)
let s=0
const a=o.runInterval(d("cinema.afterJoin",()=>{if(s+=10,!e.isValid)return o.clearRun(a);(V.has(i)||H.has(i))&&s<20*n||(o.clearRun(a),t(e))}),10)}export function initPlayback(){s.afterEvents.playerButtonInput.subscribe(d("cinema.skip",t=>{if(t.newButtonState!==e.Pressed)return
if(t.button!==i.Sneak&&t.button!==i.Jump)return
const n=H.get(t.player.id)
!n||!n.scene.options.skip||o.currentTick<n.graceUntil||U(n,"skipped")}),{buttons:[i.Jump,i.Sneak],state:e.Pressed}),s.afterEvents.playerLeave.subscribe(d("cinema.leave",e=>{const t=H.get(e.playerId)
t&&Y(t,"left"),V.delete(e.playerId),C(e.playerId)})),s.afterEvents.entityDie.subscribe(d("cinema.die",e=>{const t=e.deadEntity
if("minecraft:player"!==t?.typeId)return
const n=H.get(t.id)
n&&Y(n,"died")}),{entityTypes:["minecraft:player"]}),s.afterEvents.playerDimensionChange.subscribe(d("cinema.dimension",e=>{const t=H.get(e.player.id)
t&&Y(t,"dimension")})),s.afterEvents.playerSpawn.subscribe(d("cinema.spawn",e=>{restoreIfStuck(e.player),e.initialSpawn&&function(e){const t=j()
if("off"===t.mode||!I(t.id))return
const n=e.id
V.add(n),"first"===t.mode&&o.run(d("cinema.join.mark",()=>e.isValid&&D(e))),o.runTimeout(d("cinema.join",()=>{if(V.delete(n),!e.isValid||H.has(n))return
const t=j(),i=I(t.id)
if("off"===t.mode||!i)return
const r="first"===t.mode
if(r){if(!w(e))return
v(e)}const o=playCutscene(e,i,{reason:"join"})
o.ok||(r&&S(e),console.warn(`[SkyGen] join cutscene not played for ${e.name}: ${o.error}`))}),ticks(t.delay))}(e.player)}))
for(const e of s.getAllPlayers())try{restoreIfStuck(e)}catch(e){u("cinema.init.restore",e)}}