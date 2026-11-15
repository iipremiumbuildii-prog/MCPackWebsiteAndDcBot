import{getPlayerData as t,setPlayerData as e}from"../core/db.js"
import{getStat as r}from"../core/stats.js"
import{countGens as o}from"../gens/registry.js"
import{REWARD_EARNED as a}from"./pay.js"
const n="quests",i=new Map,s=new Set
export function questState(e){let r=i.get(e.id)
return r||(r=function(t){const e=t&&"object"==typeof t&&!Array.isArray(t)?t:{}
return e.o&&"object"==typeof e.o||(e.o={}),Array.isArray(e.a)||(e.a=[]),e.ap&&"object"==typeof e.ap||(e.ap={}),e}(t(e,n,{})),i.set(e.id,r)),r}export function markDirty(t){s.add(t.id)}export function flushState(t){const r=i.get(t.id)
s.delete(t.id),r&&e(t,n,r)}export function flushDirty(t){if(s.size)for(const e of t)s.has(e.id)&&flushState(e)}export function forgetState(t){i.delete(t),s.delete(t)}export function wipeState(t){forgetState(t.id),e(t,n,void 0)}export function rawStat(t,e){switch(e){case"mine":return r(t,"mined")
case"sell":return r(t,"sold")
case"earn":return Math.max(0,r(t,"earned")-r(t,a))
case"kill_players":return r(t,"kills")
case"playtime":return r(t,"playtime")
case"gens":return o(t.id)
default:return 0}}