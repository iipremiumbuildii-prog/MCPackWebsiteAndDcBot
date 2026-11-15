import{BlockVolume as t}from"@minecraft/server"
import{clamp as o,MONEY_LIMIT as n,roundMoney as r}from"../core/util.js"
import{cfg as e}from"./plots.js"
export const UPGRADE_STEP=2
const i="minecraft:grass_block",a="minecraft:green_concrete",u=[a,"minecraft:brown_concrete"],c="minecraft:deny"
function s(t){return b(t,1)}export function floorY(t,o=0){return t-5-l(o)}function l(t){const o=Math.floor(Number(t))
return Number.isFinite(o)&&o>0?Math.min(o,64):0}export const UPGRADE_CFG_DEFAULTS=Object.freeze({upgradeBasePrice:29644,upgradeGrowth:1.9})
const f={upgradeBasePrice:0,upgradeGrowth:1}
function x(t){const o=e()[t],n="number"==typeof o?o:"string"==typeof o&&""!==o.trim()?Number(o):NaN
return Number.isFinite(n)&&n>=f[t]?n:UPGRADE_CFG_DEFAULTS[t]}export function maxUpgrades(t){const o=Math.floor(Number(t))
return!Number.isFinite(o)||o<1||o>=63?0:Math.floor((64-o)/2/2)+((64-o)/2%2>=1?1:0)}export function upgradeCost(t){const o=Math.max(0,Math.floor(Number(t)||0)),e=x("upgradeBasePrice")*x("upgradeGrowth")**o
return!Number.isFinite(e)||e>=n?n:e>=1?Math.round(e):r(e)}function m(t){return{ok:!1,error:t}}function h(t){const o=t?.min,n=t?.max
if([o?.x,o?.z,n?.x,n?.z].every(Number.isInteger))return{x0:Math.min(o.x,n.x),z0:Math.min(o.z,n.z),x1:Math.max(o.x,n.x),z1:Math.max(o.z,n.z)}}function z(t,o){return{x0:t.x0-o,z0:t.z0-o,x1:t.x1+o,z1:t.z1+o}}function d(t){return t.x0>t.x1||t.z0>t.z1}function g(t,o){return t.x0<=o.x0&&t.z0<=o.z0&&t.x1>=o.x1&&t.z1>=o.z1}function y(t,o){const n={x0:Math.max(t.x0,o.x0),z0:Math.max(t.z0,o.z0),x1:Math.min(t.x1,o.x1),z1:Math.min(t.z1,o.z1)}
return d(n)?void 0:n}function p(t,o){if(d(t))return[]
const n=d(o)?void 0:y(t,o)
return n?[{x0:t.x0,z0:t.z0,x1:t.x1,z1:n.z0-1},{x0:t.x0,z0:n.z1+1,x1:t.x1,z1:t.z1},{x0:t.x0,z0:n.z0,x1:n.x0-1,z1:n.z1},{x0:n.x1+1,z0:n.z0,x1:t.x1,z1:n.z1}].filter(t=>!d(t)):[t]}function b(t,o){return p(t,z(t,-o))}function M(t){return`${t.x1-t.x0+1}x${t.z1-t.z0+1}`}function k(t){try{const o=t.heightRange
return Number.isFinite(o?.min)&&Number.isFinite(o?.max)?o:void 0}catch{return}}function v(t){return!!t&&"function"==typeof t.fillBlocks&&"function"==typeof t.getBlock}function w(t,o){return Math.max(0,Math.min(2,Math.floor((64-Math.max(t,o))/2)))}export function nextUpgrade(t){const o=h(t)
if(!o)return
const n=o.x1-o.x0+1,r=o.z1-o.z0+1,e=w(n,r)
return{w:n,d:r,ring:e,nextW:n+2*e,nextD:r+2*e,left:e?maxUpgrades(Math.max(n,r)):0}}function N(o,n,r,e,i,a){const u=(n.x1-n.x0+1)*(n.z1-n.z0+1),c=Math.max(1,Math.floor(32768/u))
for(let u=r;u<=e;u+=c)o.fillBlocks(new t({x:n.x0,y:u,z:n.z0},{x:n.x1,y:Math.min(e,u+c-1),z:n.z1}),i,a)}function T(t,n,r,e,l,f){const x=k(t)
if(x&&(floorY(e)<x.min||e>x.max-1))return m("That plot's ground is outside the world's height limits.")
const h=x?x.min:-1/0,g=Math.max(floorY(e,l),h),M=Math.max(floorY(e,f),h),v=M+1,w=M<g,T=z(r,-1),B=b(r,1),F=[{rects:w?[r]:p(r,z(n,-1)),y0:M,y1:M,block:"minecraft:allow",only:void 0},{rects:w?[y(T,n)].filter(Boolean):[],y0:v,y1:g,block:i,only:void 0},{rects:w?B.map(t=>y(t,n)).filter(Boolean):[],y0:v,y1:g,block:a,only:void 0},{rects:p(T,n),y0:v,y1:e,block:i,only:void 0},{rects:B.flatMap(t=>p(t,n)),y0:v,y1:e,block:a,only:void 0},{rects:d(T)?[]:b(n,1).map(t=>y(t,T)).filter(Boolean),y0:v,y1:e,block:i,only:[...u,c]},{rects:s(r),y0:M,y1:M,block:c,only:void 0}]
for(const t of F)for(const o of t.rects)if((o.x1-o.x0+1)*(o.z1-o.z0+1)>32768)return m("That plot is too big to upgrade in one go.")
if(!function(t,n,r){const e=new Set
for(const i of n)for(let n=Math.floor(i.x0/16);n<=Math.floor(i.x1/16);n++)for(let a=Math.floor(i.z0/16);a<=Math.floor(i.z1/16);a++){const u=`${n},${a}`
if(e.has(u))continue
e.add(u)
const c={x:o(16*n,i.x0,i.x1),y:r,z:o(16*a,i.z0,i.z1)}
try{if(!t.getBlock(c))return!1}catch{return!1}}return!0}(t,[...F[0].rects,...F[6].rects],e))return m("You are too far from your plot for the game to build its new edge. TP to Plot first.")
try{for(const o of F){const n=o.only?{blockFilter:{includeTypes:o.only}}:void 0
for(const r of o.rects)N(t,r,o.y0,o.y1,o.block,n)}}catch(t){return console.warn(`[SkyGen] plots: upgrade ground failed half-way: ${t?.message??t}`),{...m("The new ground could not be finished. Try the upgrade again in a moment."),partial:!0}}}export function layDenyRing(o,n,r,e=0){if(!v(o))return m("That plot's dimension is not available.")
const i=h(n),a=Number(r)
if(!i||!Number.isInteger(a))return m("That plot has no valid build area.")
const u=s(i),l=k(o)
if(l&&(a<l.min||a>l.max-1))return m("That plot's ground is outside the world's height limits.")
const f=Math.max(floorY(a,e),l?l.min:-1/0)
try{for(const n of u)o.fillBlocks(new t({x:n.x0,y:f,z:n.z0},{x:n.x1,y:f,z:n.z1}),c)}catch(t){return console.warn(`[SkyGen] plots: deny ring failed: ${t?.message??t}`),m("The deny ring could not be laid.")}return{ok:!0,rings:u.length}}function B(t,o){return{min:{x:t.x0,y:o.min.y,z:t.z0},max:{x:t.x1,y:o.max.y,z:t.z1}}}export function buildUpgradeRing(t,o,n,r=0){if(!v(t))return m("That plot's dimension is not available.")
const e=h(o)
if(!e)return m("That plot has no valid build area.")
const i=Number(n)
if(!Number.isInteger(i))return m("That plot has no ground level.")
const a=w(e.x1-e.x0+1,e.z1-e.z0+1)
if(a<1)return m(`Your plot is already as big as it can get (${M(e)}).`)
const u=z(e,a),c=l(r)
return T(t,e,u,i,c,c+1)??{ok:!0,box:B(u,o)}}export function growGround(t,o,n,r,e=0,i=e){if(!v(t))return m("That plot's dimension is not available.")
const a=h(o),u=h(n)
if(!a||!u)return m("That plot has no valid build area.")
const c=Number(r)
if(!Number.isInteger(c))return m("That plot has no ground level.")
if(!g(u,a))return m(`A ${M(u)} build area cannot hold the ${M(a)} ground it grows from.`)
if(u.x1-u.x0+1>64||u.z1-u.z0+1>64)return m(`A plot cannot be bigger than 64x64 (asked for ${M(u)}).`)
const s=l(e),f=l(i)
return f<s?m("A plot's ground never gets shallower."):g(a,u)&&s===f?{ok:!0,box:B(u,n)}:T(t,a,u,c,s,f)??{ok:!0,box:B(u,n)}}