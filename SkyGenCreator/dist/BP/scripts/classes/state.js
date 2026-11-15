import{getPlayerData as e,setPlayerData as t}from"../core/db.js"
import{warnThrottled as s}from"../core/events.js"
import{info as i,ok as n,sound as o}from"../core/ui.js"
import{CLASSES as r,classById as a}from"./data.js"
const l="cls"
export const UNLOCKS=["ability2","weapon","passive","title"]
export const MAX_LEVEL=30
const c=new Map,u=[],f=[]
export function classLevel(e){const t=Number.isFinite(e)&&e>0?e:0
return Math.min(30,1+Math.floor(Math.sqrt(t/100)))}export function xpForLevel(e){const t=Math.max(1,Math.min(30,Math.floor(e)))
return 100*(t-1)*(t-1)}function d(){return{xp:0,unlocked:{ability2:!1,weapon:!1,passive:!1,title:!1},progress:{},joined:Date.now()}}function p(e){const t=e&&"object"==typeof e?e:{}
t.classes&&"object"==typeof t.classes||(t.classes={})
for(const e of Object.values(t.classes))Number.isFinite(e.xp)||(e.xp=0),e.unlocked={...d().unlocked,...e.unlocked??{}},e.progress&&"object"==typeof e.progress||(e.progress={})
return t}function v(t){let s=c.get(t.id)
return s||(s=p(e(t,l,void 0)),c.set(t.id,s)),s}function y(e){const i=v(e)
try{t(e,l,i)}catch(e){s("classes.save",e)}}function k(e,t){return e.classes[t]||(e.classes[t]=d()),e.classes[t]}export function forgetPlayer(e){c.delete(e)}export function knownClasses(e){return Object.keys(v(e).classes).filter(e=>a(e))}export function getClassId(e){const t=v(e).cur
return t&&a(t)?t:void 0}export function getClassState(e){const t=getClassId(e)
if(t)return stateOf(e,t)}export function stateOf(e,t){const s=k(v(e),t),i=a(t)?.freeWill&&s.freeWill?{actives:[...s.freeWill.actives??[]],passive:s.freeWill.passive}:void 0
return{id:t,xp:s.xp,level:classLevel(s.xp),unlocked:{...s.unlocked},freeWill:i,progress:s.progress}}export function addClassXp(e,t){const s=getClassId(e)
if(!s||"number"!=typeof t||!Number.isFinite(t)||t<=0)return
const i=k(v(e),s),r=classLevel(i.xp)
i.xp=Math.min(1e9,Math.round(i.xp+t)),y(e)
const l=classLevel(i.xp)
if(l>r){const t=a(s)
n(e,`${t.color}${t.name}§a reached class level §f${l}§a!`),o(e,"random.levelup"),emitClassEvent(e,"level",{id:s,level:l})}return l}const g={ability2:e=>`your second ability: §f${e.abilities.filter(e=>"active"===e.kind)[1]?.name??"?"}`,weapon:e=>`your class weapon, ${e.weapon?.name??"?"}§r§a (My Class gives it again if you lose it)`,passive:e=>`your passive: §f${e.abilities.find(e=>"passive"===e.kind)?.name??"?"}`,title:e=>`the title ${e.color}${e.title}§r§a - it now shows in chat and over your head`}
export function unlock(e,t){const s=getClassId(e)
if(!s||!UNLOCKS.includes(t))return!1
const i=k(v(e),s)
if(i.unlocked[t])return!1
i.unlocked[t]=!0,y(e)
const o=a(s)
return n(e,`${o.color}${o.name}§a unlocked ${g[t](o)}`),emitClassEvent(e,"unlock",{id:s,what:t}),!0}export function saveProgress(e,t){const s=getClassId(e)
return!(!s||!t||"object"!=typeof t||(k(v(e),s).progress=t,y(e),0))}export function classGear(e){const t=getClassId(e),s=t?v(e).classes[t]?.gear:void 0
return Array.isArray(s)?[...s]:[]}export function addClassGear(e,t){const s=getClassId(e)
if(!s||!Array.isArray(t)||!t.length)return!1
const i=k(v(e),s)
return i.gear=[...new Set([...Array.isArray(i.gear)?i.gear:[],...t])],y(e),!0}export function onClassChange(e){"function"==typeof e&&u.push(e)}function x(e,t,i){for(const n of u)try{n(e,t,i)}catch(e){s("classes.onClassChange",e)}}export function onClassEvent(e){"function"==typeof e&&f.push(e)}export function emitClassEvent(e,t,i){for(const n of f)try{n(e,t,i)}catch(e){s(`classes.event.${t}`,e)}}let b
function h(){if(!b){b=new Map
for(const e of r)for(const t of e.abilities??[])b.has(t.id)||b.set(t.id,{def:t,classId:e.id})}return b}export function abilityById(e){return h().get(e)?.def}export function abilityClass(e){return a(h().get(e)?.classId)}export function abilityPool(){const e=[...h().values()].map(e=>e.def)
return{actives:e.filter(e=>"active"===e.kind),passives:e.filter(e=>"passive"===e.kind)}}function C(e){const t=a(e)?.abilities??[]
return{actives:t.filter(e=>"active"===e.kind),passive:t.find(e=>"passive"===e.kind)}}export function activeAbilities(e){const t=getClassState(e)
if(!t)return[]
const s=C(t.id).actives,i=t.unlocked.ability2?2:1,n=[]
for(let e=0;e<i;e++){const i=abilityById(t.freeWill?.actives?.[e]),o="active"!==i?.kind||n.includes(i)?s.find(e=>!n.includes(e)&&!(t.freeWill?.actives??[]).includes(e.id))??s.find(e=>!n.includes(e)):i
o&&n.push(o)}return n}export function passiveAbility(e){const t=getClassState(e)
if(!t?.unlocked.passive)return
const s=abilityById(t.freeWill?.passive)
return"passive"===s?.kind?s:C(t.id).passive}export function setFreeWill(e,t){const s=getClassState(e)
if(!s)return{ok:!1,error:"You are not in a class."}
if(!a(s.id).freeWill)return{ok:!1,error:"Only Free Will classes choose their own abilities."}
const i=(t?.actives??[]).filter(Boolean)
if(!i.length)return{ok:!1,error:"Pick at least one active ability."}
if(i.length>2)return{ok:!1,error:"A build has two active slots."}
if(2===i.length&&!s.unlocked.ability2)return{ok:!1,error:"Your second slot unlocks when Act I is done."}
if(2===i.length&&i[0]===i[1])return{ok:!1,error:"Pick two different abilities."}
for(const e of i)if("active"!==abilityById(e)?.kind)return{ok:!1,error:`"${e}" is not an active ability.`}
const n=t?.passive||void 0
return n&&!s.unlocked.passive?{ok:!1,error:"Your passive slot unlocks when Act II is done."}:n&&"passive"!==abilityById(n)?.kind?{ok:!1,error:`"${n}" is not a passive ability.`}:(k(v(e),s.id).freeWill={actives:i,passive:n},y(e),x(e,s.id,s.id),{ok:!0})}export function joinClass(e,t){if(!a(t))return!1
const s=v(e),n=getClassId(e)
if(n===t)return!1
s.cur=t
const o=!s.classes[t]
return k(s,t),y(e),o||i(e,`Your ${a(t).name} progress is back: level ${classLevel(s.classes[t].xp)}.`),x(e,n,t),!0}export function wipeClasses(e){const s=getClassId(e)
c.set(e.id,p({})),t(e,l,void 0),s&&x(e,s,void 0)}