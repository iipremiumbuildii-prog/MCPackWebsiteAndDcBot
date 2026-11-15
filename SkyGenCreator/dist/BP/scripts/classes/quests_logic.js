import{system as e,world as t}from"@minecraft/server"
import{warnThrottled as o}from"../core/events.js"
import{addMoney as n,withMoneyReason as s}from"../core/money.js"
import{sound as r}from"../core/ui.js"
import{duration as i,roundMoney as a,withNamespace as c}from"../core/util.js"
import{pauseBoard as u,resumeBoard as f}from"../hud/hud.js"
import{nextReset as l,now as d,periodKey as p}from"../quests/clock.js"
import{questSettings as y}from"../quests/defs.js"
import{classById as m}from"./data.js"
import{addClassXp as b,getClassId as g,getClassState as h,saveProgress as $,unlock as q}from"./state.js"
import{OBJECTIVE_TYPES as x,actLabel as v,flavourLine as M,goalText as j,needOf as w,perkOf as A,perkText as D,rewardText as N,unlocksFor as k}from"./quests_text.js"
export const BOUNTY_SLOTS=3
const I=new Map,B=e=>Number.isFinite(e)&&e>0?Math.floor(e):0,S=e=>Array.isArray(e?.acts)?e.acts:[],Y=e=>Array.isArray(e?.quests)?e.quests.filter(e=>e&&"object"==typeof e):[]
export function context(e){const t=g(e),o=t?m(t):void 0,n=o?h(e):void 0
if(n&&n.progress&&"object"==typeof n.progress)return{player:e,id:t,def:o,bag:n.progress}}function _(e){I.set(e.player.id,e.id)}function P(e){I.delete(e.player.id)
try{$(e.player,e.bag)}catch(e){o("classes.quests.save",e)}}export function flushPlayer(e){const t=I.get(e.id)
if(void 0===t)return
if(I.delete(e.id),g(e)!==t)return
const o=context(e)
o&&P(o)}export function flushDirty(e){if(I.size)for(const t of e)I.has(t.id)&&flushPlayer(t)}export function forgetPlayer(e){I.delete(e)}export function position(e,t){const o=S(e)
let n=B(t.a),s=B(t.q)
const r=t.i?function(e,t){for(let o=0;o<e.length;o++){const n=Y(e[o]).findIndex(e=>e.id===t)
if(n>=0)return{a:o,q:n}}}(o,t.i):void 0
for(r&&({a:n,q:s}=r);n<o.length&&s>=Y(o[n]).length;)n++,s=0
if(n>=o.length)return{done:!0,a:o.length,q:0}
const i=o[n],a=Y(i)[s],c=a.id??`${n}_${s}`
return t.i===c&&t.a===n&&t.q===s||(t.i&&t.i!==c&&(t.p=0),t.i=c,t.a=n,t.q=s),{a:n,q:s,act:i,quest:a,last:s===Y(i).length-1}}export function completedQuests(e,t){const o=[],n=S(e)
for(let e=0;e<Math.min(t.a+1,n.length);e++){const s=Y(n[e]),r=e<t.a?s.length:t.q
for(let t=0;t<r;t++)o.push({a:e,q:t,act:n[e],quest:s[t]})}return o}export function matches(e,t,o,n){if(!e||e.type!==t||!x.includes(t))return!1
const s=e.target
switch(t){case"kill":return"hostile"===s?!!o?.hostile:"player"===s?"minecraft:player"===o?.id:"minecraft:player"!==o?.id&&(!s||c(s)===o?.id)
case"mine":return"gen"===s?"gen"===o:"gen"!==o&&(!s||c(s)===o)
case"visit_shrine":return(s??n)===o
default:return!0}}function Q(e,t,o){const n=(Number(t)||0)+o
return"earn"===e?a(n):n}export function count(e,n,s,i=1){if(!(i>0))return
const a=context(e)
if(!a)return
const{def:c,bag:u}=a
let f,l=!1
const d=position(c,u)
!d.done&&matches(d.quest.objective,n,s,a.id)&&(u.p=Q(n,u.p,i),l=!0,u.p>=w(d.quest.objective)&&(f=d))
const p=[]
if("bounty"!==n){rollIfDue(a)&&(l=!0)
for(const e of u.b){if(e.c)continue
const t=bountyDef(c,e.i)
t&&matches(t.objective,n,s,a.id)&&(e.p=Q(n,e.p,i),l=!0,e.p>=w(t.objective)&&p.push([e,t]))}}l&&_(a),f&&function(e,n){const{player:s,def:i,bag:a}=e,{a:c,q:u,act:f,quest:l}=n
if(a.i!==(l.id??`${c}_${u}`)||(Number(a.p)||0)<w(l.objective))return
const d=k(l,c,n.last)
a.a=n.last?c+1:c,a.q=n.last?0:u+1,a.p=0,delete a.i
const p=position(i,a)
P(e),T(s,l.reward,"classquest"),s.sendMessage(`${R(i)}§aQuest complete: §f${l.name??"?"}§a!`),s.sendMessage(`§7§o${M(i,c,u)}`),s.sendMessage(`§7Reward: ${N(l.reward,d)}`),r(s,"random.orb")
for(const e of d)try{q(s,e)}catch(e){o("classes.quests.unlock",e)}if(p.done){O(s,`${i.color??"§6"}§l${i.name}`,`§f${i.title??""} §7- questline complete`),s.sendMessage(`${R(i)}§6§lYou finished the whole ${i.name} questline!§r §7Your bounties keep coming every day.`)
try{t.sendMessage(`${R(i)}§e${s.name} §7has finished the §f${i.name}§7 questline!`)}catch(e){o("classes.quests.broadcast",e)}}else n.last&&O(s,`§6§l${v(c)} Complete`,`§f${f.name??""}`)
!function(e,t,o,n){o.done||(n&&(e.sendMessage(`${R(t)}§6§l${o.act.name??v(o.a)}`),o.act.story&&e.sendMessage(`§7§o${o.act.story}`)),e.sendMessage(`§7Next: §f${o.quest.name??"?"} §8- §e${j(o.quest.objective)}`))}(s,i,p,n.last)}(a,f)
for(const[e,t]of p)K(a,e,t)}function R(e){return`${e.color??"§6"}[${e.name}]§r `}function T(e,t,o){const r=a(Number(t?.money)||0)
r>0&&s(o,()=>n(e,r,!1))
const i=Math.floor(Number(t?.xp)||0)
i>0&&b(e,i)}function O(t,n,s){try{u(t,90),t.onScreenDisplay.setTitle(n,{fadeInDuration:10,stayDuration:60,fadeOutDuration:20,subtitle:s}),e.runTimeout(()=>f(t),90)}catch(e){o("classes.quests.title",e)}r(t,"random.levelup",.8)}const C=e=>e&&"string"==typeof e.id&&x.includes(e.objective?.type)&&"bounty"!==e.objective.type
export function bountyDef(e,t){return(Array.isArray(e?.bounties)?e.bounties:[]).find(e=>e?.id===t&&C(e))}export function dayKey(e=d()){return p("daily",e,y())}export function nextRoll(e=d()){return l("daily",e,y())}function E(e){const t=[...e]
for(let e=t.length-1;e>0;e--){const o=Math.floor(Math.random()*(e+1));[t[e],t[o]]=[t[o],t[e]]}return t}export function rollIfDue(e){const t=dayKey()
if(e.bag.k===t&&Array.isArray(e.bag.b))return!1
const o=(Array.isArray(e.def.bounties)?e.def.bounties:[]).filter(C),n=new Set((Array.isArray(e.bag.b)?e.bag.b:[]).map(e=>e?.i)),s=[...E(o.filter(e=>!n.has(e.id))),...E(o.filter(e=>n.has(e.id)))]
return e.bag.k=t,e.bag.b=s.slice(0,3).map(e=>({i:e.id,p:0})),!0}export function refreshBounties(e){const t=context(e)
if(!t)return
const o=!!t.bag.k
rollIfDue(t)&&(_(t),o&&t.bag.b.length&&e.sendMessage(`${R(t.def)}§7New bounties are posted for today - see §f/class§7.`))}function K(e,t,n){const{player:s,def:a,bag:c}=e
if(t.c)return
t.c=1,c.n=(Number(c.n)||0)+1,P(e),T(s,n.reward,"classbounty")
const u=A(n.reward)
!function(e,t){if(t)try{e.addEffect(t.effect,20*t.seconds,{amplifier:t.amplifier,showParticles:!0})}catch(e){o("classes.quests.perk",e)}}(s,u),s.sendMessage(`${R(a)}§aBounty done: §f${n.name??"?"}§a! §7${N(n.reward)}`),r(s,"random.orb",1.2)
try{s.onScreenDisplay.setActionBar(`§aBounty done: §f${n.name??"?"}${u?` §7(${D(u)})`:""}`)}catch(e){o("classes.quests.actionbar",e)}c.b.every(e=>e.c)&&s.sendMessage(`${R(a)}§7Every bounty is done for today. New ones in §f${i((nextRoll()-d())/1e3)}§7.`),count(s,"bounty",void 0,1)}export function questView(e){const t=context(e)
if(!t)return
const o=position(t.def,t.bag)
return{...t,pos:o,done:completedQuests(t.def,o),acts:S(t.def)}}export function bountyView(e){const t=context(e)
if(!t)return
rollIfDue(t)&&_(t)
const o=t.bag.b.map(e=>({b:e,def:bountyDef(t.def,e.i)})).filter(e=>e.def),n=d()
return{...t,rows:o,left:Math.max(0,Math.ceil((nextRoll(n)-n)/1e3))}}export function tellCurrent(e){const t=context(e)
if(!t)return
const o=position(t.def,t.bag)
if(o.done)return
const n=0===o.a&&0===o.q&&!(Number(t.bag.p)>0)
e.sendMessage(`${R(t.def)}§7${n?"Your story begins":"You pick up where you left off"}: §f${o.act.name??v(o.a)}`),n&&o.act.story&&e.sendMessage(`§7§o${o.act.story}`),e.sendMessage(`§7Quest: §f${o.quest.name??"?"} §8- §e${j(o.quest.objective)}`)}