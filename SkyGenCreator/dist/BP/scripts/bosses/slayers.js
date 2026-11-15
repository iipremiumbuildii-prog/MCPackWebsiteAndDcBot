import{Store as e}from"../core/db.js"
import{addResetPart as t}from"../core/reset.js"
const r=new e("boss_slayers",()=>({v:1,b:{}}))
export const MAX_ROWS=200
function o(e,t){const o=r.data
return o.b=o.b??{},!o.b[e]&&t&&(o.b[e]={}),o.b[e]}function n(e){return Object.entries(e??{}).map(([e,t])=>({id:e,name:String(t?.n??"?"),kills:Math.max(0,Math.floor(Number(t?.k)||0))})).filter(e=>e.kills>0).sort((e,t)=>t.kills-e.kills||e.name.localeCompare(t.name))}export function creditSlayer(e,t){const s=o(t,!0),a=s[e.id]??={n:e.name,k:0}
return a.n=e.name,a.k=Math.max(0,Math.floor(Number(a.k)||0))+1,function(e){const t=o(e,!1)
if(!t||Object.keys(t).length<=200)return
const r=new Set(n(t).slice(0,200).map(e=>e.id))
for(const e of Object.keys(t))r.has(e)||delete t[e]}(t),r.save(),a.k}export function slayerKills(e,t){const r="string"==typeof e?e:e?.id
return Math.max(0,Math.floor(Number(o(t,!1)?.[r]?.k)||0))}export function topSlayers(e,t=10){return n(o(e,!1)).slice(0,t).map((e,t)=>({...e,rank:t+1}))}export function forgetSlayer(e){let t=!1
for(const o of Object.values(r.data.b??{}))o?.[e]&&(delete o[e],t=!0)
return t&&r.save(),t}t({id:"bossslayers",label:"Boss slayer counts (gate lists)",world:e=>forgetSlayer(e.id)})
