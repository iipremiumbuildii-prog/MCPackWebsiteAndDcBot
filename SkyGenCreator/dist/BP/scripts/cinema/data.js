import{EasingType as e,system as n}from"@minecraft/server"
import{getPlayerData as t,setPlayerData as o,Store as r}from"../core/db.js"
import{getStat as i}from"../core/stats.js"
import{clamp as a}from"../core/util.js"
export const FREE_CAMERA="minecraft:free"
export const EYE_HEIGHT=1.62
export const MAX_TRAVEL=60
export const MAX_HOLD=30
export const MAX_FADE=10
export const DEFAULT_TRAVEL=3
export const DEFAULT_EASE="Linear"
const s=["Linear","InOutSine","InSine","OutSine","InOutQuad","InQuad","OutQuad","InOutCubic","InCubic","OutCubic","InOutQuart","InQuart","OutQuart","InOutQuint","InQuint","OutQuint","InOutExpo","InExpo","OutExpo","InOutCirc","InCirc","OutCirc","InOutBack","InBack","OutBack","InOutBounce","InBounce","OutBounce","InOutElastic","InElastic","OutElastic","Spring"],d=Object.values(e).filter(e=>"string"==typeof e)
export const EASES=[...s.filter(e=>d.includes(e)),...d.filter(e=>!s.includes(e))]
const c={Sine:"gentle",Quad:"soft",Cubic:"medium",Quart:"strong",Quint:"stronger",Expo:"sharpest",Circ:"sharp"},u={Back:{In:"pulls back first",Out:"overshoots, then settles",InOut:"pulls back and overshoots"},Bounce:{In:"bounces at the start",Out:"bounces on arrival",InOut:"bounces at both ends"},Elastic:{In:"wobbles at the start",Out:"wobbles on arrival",InOut:"wobbles at both ends"}},l={In:"slow start",Out:"slow stop",InOut:"slow start and stop"}
export function easeName(e){const n=/^(InOut|In|Out)(\w+)$/.exec(e)
return n?`${"InOut"===n[1]?"In-out":n[1]} ${n[2].toLowerCase()}`:e}export function easeLabel(e){if("Linear"===e)return"Linear - steady speed"
if("Spring"===e)return"Spring - springs into place"
const n=/^(InOut|In|Out)(\w+)$/.exec(e)
if(!n)return e
const t=u[n[2]]?.[n[1]]??`${l[n[1]]} (${c[n[2]]??n[2].toLowerCase()})`
return`${easeName(e)} - ${t}`}export const COLORS=[{id:"black",name:"Black",rgb:{red:0,green:0,blue:0}},{id:"white",name:"White",rgb:{red:1,green:1,blue:1}},{id:"red",name:"Red",rgb:{red:.75,green:.1,blue:.1}},{id:"gold",name:"Gold",rgb:{red:1,green:.75,blue:.25}},{id:"sky",name:"Sky blue",rgb:{red:.45,green:.7,blue:1}},{id:"purple",name:"Purple",rgb:{red:.45,green:.2,blue:.65}},{id:"green",name:"Green",rgb:{red:.2,green:.65,blue:.3}}]
export function colorOf(e){return(COLORS.find(n=>n.id===e)??COLORS[0]).rgb}export const SOUNDS=[{id:"",name:"None"},{id:"random.levelup",name:"Level up"},{id:"note.pling",name:"Pling"},{id:"note.chime",name:"Chime"},{id:"block.bell.hit",name:"Bell"},{id:"beacon.activate",name:"Beacon"},{id:"random.totem",name:"Totem"},{id:"raid.horn",name:"Raid horn"},{id:"ambient.weather.thunder",name:"Thunder"},{id:"mob.enderdragon.growl",name:"Dragon growl"},{id:"block.end_portal.spawn",name:"End portal opening"},{id:"portal.travel",name:"Portal whoosh"}]
export const ENDS=[{id:"back",name:"Back where they stood"},{id:"spawn",name:"At the world spawn"},{id:"last",name:"At the last camera point"},{id:"stay",name:"Left where they are (no teleport)"}]
export const JOIN_MODES=[{id:"off",name:"Off"},{id:"first",name:"First join only (new players)"},{id:"every",name:"Every join"}]
export function dimName(e){return{"minecraft:overworld":"the Overworld","minecraft:nether":"the Nether","minecraft:the_end":"the End"}[e]??e}export function defaultOptions(){return{look:"recorded",focus:void 0,fadeStart:{on:!0,in:.5,hold:.5,out:1,color:"black"},fadeBetween:{on:!1,in:.3,hold:.2,out:.3,color:"black"},fadeEnd:{on:!0,in:1,hold:.5,out:1,color:"black"},freeze:!0,hideHud:!0,skip:!0,sound:"",end:"back"}}const f=new r("cinema",()=>({nextId:1,scenes:[],join:{id:0,mode:"off",delay:3}}))
let p=!1
function m(e,n,t,o){const r=Number(e)
return Number.isFinite(r)?a(r,n,t):o}function x(e,n){if(e&&n.every(n=>Number.isFinite(Number(e[n]))))return Object.fromEntries(n.map(n=>[n,Number(e[n])]))}function b(e,n){return{on:"boolean"==typeof e?.on?e.on:n.on,in:m(e?.in,0,10,n.in),hold:m(e?.hold,0,10,n.hold),out:m(e?.out,0,10,n.out),color:COLORS.some(n=>n.id===e?.color)?e.color:n.color}}export function normPoint(e){return{pos:x(e?.pos,["x","y","z"])??{x:0,y:0,z:0},rot:x(e?.rot,["x","y"])??{x:0,y:0},travel:m(e?.travel,0,60,3),ease:EASES.includes(e?.ease)?e.ease:"Linear",hold:m(e?.hold,0,30,0),text:"string"==typeof e?.text?e.text:"",subtitle:"string"==typeof e?.subtitle?e.subtitle:""}}function h(e){const n=defaultOptions(),t=e.options??{}
return e.points=Array.isArray(e.points)?e.points.map(normPoint):[],e.options={look:"focus"===t.look?"focus":"recorded",focus:x(t.focus,["x","y","z"]),fadeStart:b(t.fadeStart,n.fadeStart),fadeBetween:b(t.fadeBetween,n.fadeBetween),fadeEnd:b(t.fadeEnd,n.fadeEnd),freeze:"boolean"==typeof t.freeze?t.freeze:n.freeze,hideHud:"boolean"==typeof t.hideHud?t.hideHud:n.hideHud,skip:"boolean"==typeof t.skip?t.skip:n.skip,sound:SOUNDS.some(e=>e.id===t.sound)?t.sound:n.sound,end:ENDS.some(e=>e.id===t.end)?t.end:n.end},e}function y(){const e=f.data
return p||(p=!0,Array.isArray(e.scenes)||(e.scenes=[]),e.scenes=e.scenes.filter(e=>e&&Number.isFinite(e.id)).map(h),e.nextId=Math.max(Number(e.nextId)||1,...e.scenes.map(e=>e.id+1)),e.join={id:Number(e.join?.id)||0,mode:JOIN_MODES.some(n=>n.id===e.join?.mode)?e.join.mode:"off",delay:m(e.join?.delay,0,20,3)}),e}export function save(){f.save()}export function listScenes(){return y().scenes}export function getScene(e){return y().scenes.find(n=>n.id===e)}function g(e){return String(e??"").replace(/§./g,"").trim().toLowerCase()}export function findScene(e){const n=g(e),t=y().scenes.find(e=>g(e.name)===n)
if(t)return t
const o=Number(n.replace(/^#/,""))
return Number.isInteger(o)?getScene(o):void 0}export function cleanName(e){return String(e??"").replace(/["\n\r]/g,"").trim().slice(0,32)||void 0}export function uniqueName(e,n){const t=e=>y().scenes.some(t=>t.id!==n&&g(t.name)===g(e))
if(!t(e))return e
for(let n=2;;n++)if(!t(`${e} ${n}`))return`${e} ${n}`}export function nextSceneName(){return uniqueName(`Cutscene ${y().scenes.length+1}`)}export function createScene(e,n){const t=y(),o=h({id:t.nextId++,name:uniqueName(cleanName(e)??nextSceneName()),dim:n,points:[]})
return t.scenes.push(o),save(),o}export function duplicateScene(e){const n=y(),t=h(JSON.parse(JSON.stringify(e)))
return t.id=n.nextId++,t.name=uniqueName(cleanName(`${e.name} copy`)??"Copy"),n.scenes.push(t),save(),t}export function deleteScene(e){const n=y()
n.scenes=n.scenes.filter(n=>n.id!==e.id)
const t=n.join.id===e.id
return t&&(n.join={...n.join,id:0,mode:"off"}),save(),t}export function joinConfig(){return y().join}export function setJoinConfig({id:e,mode:n,delay:t}){y().join={id:Number(e)||0,mode:e?n:"off",delay:m(t,0,20,3)},save()}export function activeJoin(){const e=y().join,n="off"===e.mode?void 0:getScene(e.id)
return n?{scene:n,mode:e.mode,delay:e.delay}:void 0}export function setFirstJoinScene(e){const n=activeJoin()
return setJoinConfig({id:e.id,mode:"first",delay:y().join.delay}),n&&n.scene.id!==e.id?n.scene:void 0}export function clearJoinScene(e){const n=y().join
return n.id===e.id&&"off"!==n.mode&&(setJoinConfig({id:0,mode:"off",delay:n.delay}),!0)}const O="cine.first"
export function firstJoinOwed(e){const n=t(e,O,void 0)
return n&&"object"==typeof n?!n.done:i(e,"joins")<=1}export function markFirstJoin(e){void 0===t(e,O,void 0)&&i(e,"joins")<=1&&o(e,O,{tries:0})}export function countFirstJoinTry(e){const n=(Number(t(e,O,void 0)?.tries)||0)+1
o(e,O,n>=3?{done:!0}:{tries:n})}export function firstJoinDone(e){const n=t(e,O,void 0)
n&&!n.done&&o(e,O,{done:!0})}export function owedFirstJoinAgain(e){o(e,O,{tries:0})}export function sceneDuration(e){const n=e.options
let t=n.fadeStart.on?n.fadeStart.in:0
return e.points.forEach((e,o)=>{o>0&&n.fadeBetween.on&&(t+=n.fadeBetween.in),t+=e.travel+e.hold}),n.fadeEnd.on&&(t+=n.fadeEnd.in),Math.round(10*t)/10}const S=(e,n=2)=>Math.round(e*10**n)/10**n
export function pointFromPlayer(e,n=!1){const t=e.getHeadLocation(),o=e.getRotation()
return normPoint({pos:{x:S(t.x),y:S(t.y),z:S(t.z)},rot:{x:S(o.x,1),y:S(o.y,1)},travel:n?0:3,ease:"Linear",hold:0})}export function distance(e,n){return Math.hypot(e.x-n.x,e.y-n.y,e.z-n.z)}export function lookVector(e){const n=e.y*Math.PI/180,t=e.x*Math.PI/180
return{x:-Math.sin(n)*Math.cos(t),y:-Math.sin(t),z:Math.cos(n)*Math.cos(t)}}export function rotationTowards(e,n){const t=n.x-e.x,o=n.y-e.y,r=n.z-e.z
return{x:S(180*-Math.atan2(o,Math.hypot(t,r))/Math.PI,1),y:S(180*Math.atan2(-t,r)/Math.PI,1)}}export function focusFromView(e){let n
try{n=e.getBlockFromViewDirection({maxDistance:128})}catch{return}const t=n?.block?.location
return t?{x:t.x+.5,y:t.y+.5,z:t.z+.5}:void 0}const I=new Map,v=new Map
export function currentScene(e){let n=I.get(e.id)
return void 0===n&&(n=Number(t(e,"cine.edit",0))||0,I.set(e.id,n)),n?getScene(n):void 0}export function setCurrentScene(e,n){const t=n?.id??0
I.get(e.id)!==t&&(I.set(e.id,t),o(e,"cine.edit",t))}export function armFocus(e,t){v.set(e.id,{sceneId:t.id,until:n.currentTick+1200})}export function takeArmed(e){const t=v.get(e.id)
return v.delete(e.id),t&&t.until>=n.currentTick?getScene(t.sceneId):void 0}export function forgetPlayer(e){I.delete(e),v.delete(e)}