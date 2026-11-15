import{EquipmentSlot as t}from"@minecraft/server"
import{checkCfg as e,flag as n,isChecked as o,isExempt as r}from"./core.js"
import{add as a,distToBox as i,growBox as c,hitbox as s,len as f,offAimDegrees as m,shiftBox as h,velOf as u,wallBetween as p}from"./combat_geo.js"
import{pastOffsets as d,stepOf as y,teleportedRecently as x}from"./combat_track.js"
export const REACH="combat.reach"
export const AURA="combat.killaura"
export const WALLS="combat.walls"
const M=new Set(["Touch","MotionController"]),l=/^minecraft:(trident|mace)$/,g=/spear$/,A=new Set(["minecraft:ender_dragon","minecraft:enderman","minecraft:shulker"])
function v(t){try{return t.getComponent("minecraft:riding")?.entityRidingOn}catch{return}}export function moveOf(e){const n=function(e){try{return e.getComponent("minecraft:equippable")?.getEquipment(t.Mainhand)?.typeId??""}catch{return""}}(e),o=v(e),a=u(e),i=o?u(o):{x:0,y:0,z:0},c=y(e),s=Math.max(Math.hypot(a.x,a.z),Math.hypot(i.x,i.z),c.h),m=Math.abs(a.y)>=Math.abs(c.v)?a.y:c.v,h=Math.max(Math.hypot(s,m),f(i)),p=!0===e.isGliding||!!o||l.test(n)||r(e,"move"),d=g.test(n)
return{held:n,spear:d,h:s,vy:m,fast:h>.9&&p,spearCharge:d&&(!!o||s>.25)}}const b=t=>Math.hypot(t.x,t.z)+Math.max(0,Math.abs(t.y)-.5)
function R(t,n,r){return o(t,n)&&(r||!e(n).pvpOnly)}function z(t,e){const n=e(t[0])
let o=t[0],r=0
for(const a of t){const t=e(a),i=Math.hypot(t.x-n.x,t.y-n.y,t.z-n.z)
i>r&&([o,r]=[a,i])}return o}export function geometry(t,o,f,y){const l=String(o.typeId??""),g="minecraft:player"===l,C=R(t,REACH,g),L=!f.fast&&!f.spearCharge&&R(t,AURA,g),S=!(r(t,"move")||g&&r(o,"move")),$=!f.fast&&S&&R(t,WALLS,g)
if(!C&&!L&&!$)return!1
if(!l.startsWith("minecraft:")||A.has(l))return!1
if(o.dimension?.id!==t.dimension?.id)return!1
if(x(t,y)||g&&x(o,y))return!1
const E=s(o)
if(!E)return!1
const H=t.getHeadLocation(),U=t.getViewDirection(),w=d(t,y,5),I=[H,...w.offsets.map(t=>a(H,t))],W=g?d(o,y,5):{offsets:[],covered:!1},j=[E,...W.offsets.map(t=>h(E,t))],k=u(o),F=W.covered||!(k.x||k.y||k.z)?j:[...j,h(E,{x:4*-k.x,y:4*-k.y,z:4*-k.z})]
let O=!1
if(C){const r=function(t){const e=v(t),n=b(u(t))
return e?Math.max(n,b(u(e))):n}(o)*(W.covered?1:4),a=1*(f.h+Math.max(0,Math.abs(f.vy)-.5)),c=e(REACH).maxReach+Math.min(3,r+a)+(f.spear?1.5:0)
let s=1/0
for(const t of I)for(const e of j)s=Math.min(s,i(t,e))
s>c&&(O=n(t,REACH,`reach ${s.toFixed(1)} > ${c.toFixed(1)}`)||O)}if(L){const o=e(AURA).maxAngle,r=function(t){try{return M.has(t.inputInfo?.lastInputModeUsed)}catch{return!1}}(t)?Math.max(150,o):o
let a=1/0
for(const t of I)for(const e of F){const n=m(t,U,e)
void 0!==n&&(a=Math.min(a,n))}Number.isFinite(a)&&a>r&&(O=n(t,AURA,`${Math.round(a)} deg off aim`)||O)}if($&&!O){const e=function(t,e,n,o){const r=p(t,n[0],e,c(o[0],.25))
if(!r)return
const a=z(n,t=>t),i=z(o,t=>t.center),s=[]
i!==o[0]&&s.push([n[0],i]),a!==n[0]&&s.push([a,o[0]]),a!==n[0]&&i!==o[0]&&s.push([a,i])
for(const[n,o]of s)if(!p(t,n,e,c(o,.25)))return
return r}(t.dimension,U,I,F)
e&&(O=n(t,WALLS,`through ${e.replace("minecraft:","")}`)||O)}return O}