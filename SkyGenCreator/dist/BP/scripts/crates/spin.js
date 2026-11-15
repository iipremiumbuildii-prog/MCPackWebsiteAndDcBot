import{system as t}from"@minecraft/server"
import{warnThrottled as r}from"../core/events.js"
import{describeReward as n}from"../core/rewards.js"
import{sound as o}from"../core/ui.js"
import{addSpinLine as e,removeSpinLine as i,setSpinLine as c}from"./labels.js"
import{DEFAULT_SOUND as a}from"./store.js"
export const ROLL_STEPS=[2,2,2,2,2,3,3,3,4,4,5,6,7]
export const HOLD_TICKS=50
const s="note.hat"
export function actionBar(t,r){try{t.onScreenDisplay.setActionBar(r)}catch{}}function l(t){return String(t).replace(/\n/g," ").slice(0,120)}export function rollLine(t,r){return l(`§e${t} §8» §r${r} §8«`)}export function landLine(t,r){return l(`§e${t} §6won §r${n(r)}§r§6!`)}function f(t){const r=t.location
return{x:Math.floor(r.x)+.5,y:Math.floor(r.y)+.5,z:Math.floor(r.z)+.5}}function u(t,n,o){try{t.dimension.playSound(n,f(t),{pitch:o,volume:.8})}catch(t){r("crates.sound",t)}}export function winEffects(t,n,e){const i=n.openSound||a
if(e){u(e,i,1)
try{const t=f(e)
e.dimension.spawnParticle("minecraft:totem_particle",{x:t.x,y:t.y+.7,z:t.z})}catch(t){r("crates.particle",t)}}else o(t,i)}export function flashLine(r,n){if(!r)return
const o=e(r,l(n))
o&&t.runTimeout(()=>i(o),50)}export function playSpin({player:a,crate:l,reward:f,at:p,done:m}){const h=a.name,d=function(t){let r=-1
return()=>{let n=Math.floor(Math.random()*t.length)
return t.length>1&&n===r&&(n=(n+1)%t.length),r=n,t[n]}}(l.rewards.length?l.rewards:[f]),y=p?e(p,rollLine(h,"§7...")):void 0,L=y?p:void 0
let x=0,S=!1
const w=()=>{if(S)return
S=!0
let o=!1
try{o=!0===m()}catch(t){r("crates.finish",t)}o?(actionBar(a,`§6» §r${n(f)} §6«`),winEffects(a,l,L),y&&(c(y,landLine(h,f)),t.runTimeout(()=>i(y),50))):i(y)},g=()=>{try{if(!a.isValid||x>=ROLL_STEPS.length)return void w()
const r=n(d())
actionBar(a,`§8» §r${r} §8«`),y&&c(y,rollLine(h,r))
const e=.6+.1*x
L?u(L,s,e):o(a,s,e),t.runTimeout(g,ROLL_STEPS[x++])}catch(t){r("crates.roll",t),w()}}
g()}