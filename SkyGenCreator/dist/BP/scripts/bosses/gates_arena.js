import{Store as e}from"../core/db.js"
export const RADIUS_DEFAULT=40
export const RADIUS_MIN=8
export const RADIUS_MAX=160
const n=new e("boss_arenas",()=>({v:1,arenas:{}}))
function t(){const e=n.data
return e.arenas&&"object"==typeof e.arenas||(e.arenas={}),e.arenas}const s=e=>"number"==typeof e&&Number.isFinite(e),r=e=>e&&s(e.x)&&s(e.y)&&s(e.z)?{x:e.x,y:e.y,z:e.z,ry:s(e.ry)?e.ry:0}:void 0,o=e=>Math.round(100*e)/100
function a(e){const n=Math.round(Number(e))
return Number.isFinite(n)?Math.min(160,Math.max(8,n)):40}export function arenaOf(e){const n=t()[e]
if(!n||"object"!=typeof n)return
const s=r(n.ret)
return{dim:"string"==typeof n.dim?n.dim:void 0,spawn:r(n.spawn),boss:r(n.boss),ret:s&&"string"==typeof n.ret.dim?{...s,dim:n.ret.dim}:void 0,radius:a(n.radius??40)}}export function readyArena(e){const n=arenaOf(e)
return n&&n.dim&&n.spawn&&n.boss?n:void 0}export function arenaMissing(e){const n=arenaOf(e),t=[]
return n?.spawn||t.push("the arena spawn"),n?.boss||t.push("the boss spawn"),t}export function setArenaPoint(e,s,r){const a=t(),i=a[e]&&"object"==typeof a[e]?a[e]:a[e]={radius:40},c=function(e){const n=e.location
let t=0
try{t=o(e.getRotation().y)}catch{t=0}return{x:o(n.x),y:o(n.y),z:o(n.z),ry:t}}(r),u=r.dimension.id
let d
if("ret"===s)i.ret={...c,dim:u}
else{if("spawn"!==s&&"boss"!==s)return{ok:!1}
if(i.dim&&i.dim!==u){const e="spawn"===s?"boss":"spawn"
i[e]&&(d=`The ${"boss"===e?"boss spawn":"arena spawn"} was in another dimension and was cleared - set it again here.`),delete i[e]}i.dim=u,i[s]=c}const p=arenaOf(e)
if(!d&&p.spawn&&p.boss){const e=Math.hypot(p.spawn.x-p.boss.x,p.spawn.z-p.boss.z)
e>p.radius&&(d=`The arena spawn is ${Math.round(e)} blocks from the boss spawn, outside the ${p.radius}-block radius: raise the radius or move a point.`)}return n.save(),{ok:!0,note:d}}export function setArenaRadius(e,s){const r=t(),o=r[e]&&"object"==typeof r[e]?r[e]:r[e]={}
return o.radius=a(s),n.save(),o.radius}export function clearReturn(e){const s=t()[e]
s&&delete s.ret,n.save()}export function clearArena(e){delete t()[e],n.save()}export function clearArenas(){n.data.arenas={},n.save()}