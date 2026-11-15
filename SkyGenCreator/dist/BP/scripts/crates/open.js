import{world as e}from"@minecraft/server"
import{describeReward as n,giveReward as t,rollReward as o}from"../core/rewards.js"
import{err as r,ok as a,PREFIX as i}from"../core/ui.js"
import{grantKeys as s}from"./keys.js"
import{actionBar as c,flashLine as d,playSpin as u,winEffects as f}from"./spin.js"
import{acceptsKeys as h,addPending as p,addVirtualKeys as l,claimPending as m,countOpened as $,displayName as w,flushPending as g,getCrate as y,plainName as M,takeAllPending as k,takeVirtualKeys as v}from"./store.js"
export const MULTI_MAX=10
const x=new Set
let b=Math.random
export function setCrateRandom(e){b="function"==typeof e?e:Math.random}export function isOpening(e){return x.has(e.id)}function P(e){return Math.max(0,e.weight??1)}export function chancePercent(e,n){const t=e.rewards.reduce((e,n)=>e+P(n),0)
return t>0?P(n)/t*100:0}function j(t,o,r){const a=chancePercent(o,r)
var s
o.broadcastBelow>0&&!(a>=o.broadcastBelow)&&e.sendMessage(`${i}§e${t.name} §7won ${n(r)}§r §7from the ${w(o)} §7crate! §8(${s=a,`${s<10?s.toFixed(1):Math.round(s)}%`})`)}function T(e,n,t,o){"code"===t?.kind?t.undo():"virtual"===t?l(e,n.id,o):s(e,n,o,!1)}function O(e){return"code"===e?.kind?"your code was not used up":"your key was returned"}export function openAnimated(e,i,s,c){const d=o(i.rewards,b)
if(!d)return T(e,i,s,1),void r(e,`This crate has no rewards yet - ${O(s)}.`)
const f=e.id,h=p(f,i.id,d)
"code"===s?.kind&&g(),x.add(f),u({player:e,crate:i,reward:d,at:c,done:()=>function(e,o,i,s,c,d){if(x.delete(o),!e.isValid)return!1
if(!m(o,c))return!1
const u=y(i.id)??i
return!!function(e,n,o,a){return!!t(e,o)||(T(e,n,a,1),r(e,`That reward could not be given, so ${O(a)}. Please tell an admin.`),!1)}(e,u,s,d)&&(a(e,`You won ${n(s)}§r§a from the ${w(u)}§a crate!`),j(e,u,s),$(u.id,1),!0)}(e,f,i,d,h,s)})}export function openMany(e,a,s,u,h){const p=[]
let l=0
for(let n=0;n<s;n++){const n=o(a.rewards,b)
n&&t(e,n)?(p.push(n),j(e,a,n)):l++}if(l&&(T(e,a,u,l),r(e,`${l} reward${1===l?"":"s"} could not be given, so ${1===l?"that key was":"those keys were"} returned.`)),!p.length)return
const m=new Map
for(const e of p){const t=n(e)
m.set(t,(m.get(t)??0)+1)}const g=[...m.entries()].map(([e,n])=>`§7- ${n>1?`§f${n}× `:""}${e}`)
e.sendMessage(`${i}§aYou opened ${p.length} ${w(a)}§a crate${1===p.length?"":"s"}:\n${g.join("\n")}`)
const y=`${p.length} ${M(a)} crate${1===p.length?"":"s"}`
c(e,`§6Opened ${y}`),d(h,`§e${e.name} §6opened ${y}!`),f(e,a,h),$(a.id,p.length)}export function keyOpenProblem(e){return e.comingSoon?`The ${M(e)} crate is coming soon - keep your keys for it!`:h(e)?e.rewards.length?void 0:"This crate has no rewards yet.":`The ${M(e)} crate opens with a code, not a key. Nothing was used.`}export function openVirtual(e,n,t,o){const a=y(n)
if(!a)return!1
const i=keyOpenProblem(a)
if(i)return r(e,i),!1
if(isOpening(e))return r(e,"Wait for your crate to finish opening."),!1
const s=Math.max(1,Math.min(10,Math.floor(t)))
return v(e,a.id,s)?(1===s?openAnimated(e,a,"virtual",o):openMany(e,a,s,"virtual",o),!0):(r(e,"You do not have enough virtual keys for that."),!1)}export function deliverPending(e){const o=k(e.id)
for(const i of o){const o=y(i.crate)
t(e,i.r)?(a(e,`You won ${n(i.r)}§r§a from the ${o?w(o):"crate"}§a while you were away!`),o&&$(o.id,1)):r(e,"A crate reward you won could not be given. Please tell an admin.")}return o.length}