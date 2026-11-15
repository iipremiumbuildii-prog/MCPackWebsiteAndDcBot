import{describeRewards as e}from"../core/rewards.js"
import{info as t,ok as o}from"../core/ui.js"
import{now as n,periodKey as r}from"./clock.js"
import{OBJECTIVES as s,allowedFor as i,getTemplate as c,matches as f,questSettings as a,questTemplates as u}from"./defs.js"
import{payRewards as d}from"./pay.js"
import{flushState as l,markDirty as p,questState as m,rawStat as y}from"./state.js"
const h={daily:"d",weekly:"w"}
function b(e,t){const o={i:t.id}
return s[t.type]?.stat?o.b=y(e,t.type):o.p=0,o}export function progressOf(e,t,o){const n=s[t.type]
if(!n)return 0
if(!n.stat)return o.p??0
const r=y(e,t.type)
return("number"!=typeof o.b||r<o.b)&&(o.b=r,p(e)),Math.floor((r-o.b)/(n.scale??1))}function q(e,t,o){return progressOf(e,t,o)>=t.target}function k(e,t,o){return function(e){const t=[...e]
for(let e=t.length-1;e>0;e--){const o=Math.floor(Math.random()*(e+1));[t[e],t[o]]=[t[o],t[e]]}return t}(u().filter(o=>o.period===t&&!1!==o.enabled&&s[o.type]&&i(e,o))).slice(0,Math.max(0,o))}function g(e,t,n){n.n=1,p(e),o(e,`Quest complete: §f${t.name}§a! Claim the reward in §f/quests§a.`)}function w(t,n,r){const s=claimQuest(t,n,r)
return s.ok&&o(t,`Quest complete: §f${s.def.name}§a! You got ${e(s.def.rewards)}§a.`),s.ok}function j(o,n){const r=n.filter(e=>{const t=c(e.i)
return!e.c&&t&&!1!==t.enabled&&q(o,t,e)})
if(r.length){for(const e of r)e.c=1
l(o)
for(const n of r){const r=c(n.i)
d(o,r.rewards),t(o,`§7You finished §f${r.name}§7 but did not claim it before the reset, so here it is: ${e(r.rewards)}`)}}}export function refreshQuests(e,t=n(),o=a()){const f=m(e)
let d=!1
for(const n of["daily","weekly"]){const s=r(n,t,o),i=f[h[n]]
if(i&&i.k===s&&Array.isArray(i.q)){const e=i.q.filter(e=>c(e.i)?.period===n)
e.length!==i.q.length&&(i.q=e,d=!0)
continue}i&&Array.isArray(i.q)&&j(e,i.q)
const a="daily"===n?o.dailyCount:o.weeklyCount
f[h[n]]={k:s,q:k(e,n,a).map(t=>b(e,t))},d=!0}const l=new Set
for(const t of u())"once"===t.period&&(l.add(t.id),!f.o[t.id]&&!1!==t.enabled&&s[t.type]&&i(e,t)&&(f.o[t.id]=b(e,t),d=!0))
for(const e of Object.keys(f.o))l.has(e)||(delete f.o[e],d=!0)
d&&p(e)}function x(e){return[...(e.d?.q??[]).map(e=>["daily",e]),...(e.w?.q??[]).map(e=>["weekly",e]),...Object.values(e.o).map(e=>["once",e])]}export function notifyFinished(e){const t=!1!==a().autoClaim
for(const[o,n]of x(m(e))){if(n.c||n.n&&!t)continue
const r=c(n.i)
r&&!1!==r.enabled&&r.period===o&&(t||s[r.type]?.stat)&&q(e,r,n)&&(t&&w(e,o,r.id)||n.n||g(e,r,n))}}export function questCounter(e){if(!a().enabled)return"none"
let t=0,o=0
for(const n of["daily","weekly"])for(const r of questList(e,n))o++,(r.done||r.e.c)&&t++
return o?`${t}/${o}`:"none"}export function questList(e,t){const o=m(e),n="once"===t?Object.values(o.o):o[h[t]]?.q??[],r=[]
for(const o of n){const n=c(o.i)
if(!n||!1===n.enabled||n.period!==t)continue
const s=progressOf(e,n,o)
r.push({def:n,e:o,progress:Math.min(s,n.target),done:s>=n.target})}return r}export function claimQuest(e,t,o){const r=a()
if(!r.enabled)return{ok:!1,error:"Quests are turned off on this server."}
refreshQuests(e,n(),r)
const s=function(e,t,o){const n=m(e)
return"once"===t?n.o[o]:n[h[t]]?.q?.find(e=>e.i===o)}(e,t,o),i=c(o)
return s&&i&&!1!==i.enabled&&i.period===t?s.c?{ok:!1,error:"You already claimed that quest."}:q(e,i,s)?(s.c=1,l(e),d(e,i.rewards),{ok:!0,def:i}):{ok:!1,error:"That quest is not finished yet."}:{ok:!1,error:"That quest is no longer available."}}export function claimAll(e){const t=[]
for(const o of["daily","weekly","once"])for(const n of questList(e,o)){if(!n.done||n.e.c)continue
const r=claimQuest(e,o,n.def.id)
r.ok&&t.push(r.def)}return t}export function countQuestEvent(e,t,o,n=1){let r=!1
const s=[]
for(const[i,a]of x(m(e))){if(!a||a.c)continue
const e=c(a.i)
if(!e||e.type!==t||!1===e.enabled||!f(e,o))continue
const u=a.p??0
u>=e.target||(a.p=u+n,r=!0,a.p>=e.target&&s.push([i,e,a]))}r&&p(e)
const i=!1!==a().autoClaim
for(const[t,o,n]of s)i&&w(e,t,o.id)||g(e,o,n)}