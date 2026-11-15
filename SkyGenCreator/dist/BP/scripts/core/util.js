export const DIM_IDS=["minecraft:overworld","minecraft:nether","minecraft:the_end"]
export function dimIndex(t){const r="string"==typeof t?t:t.id,n=DIM_IDS.indexOf(r)
return n<0?0:n}export function floorVec(t){return{x:Math.floor(t.x),y:Math.floor(t.y),z:Math.floor(t.z)}}export function addVec(t,r){return{x:t.x+r.x,y:t.y+r.y,z:t.z+r.z}}export function subVec(t,r){return{x:t.x-r.x,y:t.y-r.y,z:t.z-r.z}}export function minVec(t,r){return{x:Math.min(t.x,r.x),y:Math.min(t.y,r.y),z:Math.min(t.z,r.z)}}export function maxVec(t,r){return{x:Math.max(t.x,r.x),y:Math.max(t.y,r.y),z:Math.max(t.z,r.z)}}export function vecStr(t){return`${t.x}, ${t.y}, ${t.z}`}export function posKey(t,r){return`${dimIndex(t)},${r.x},${r.y},${r.z}`}export function parsePosKey(t){const r=t.split(",")
return{dimId:DIM_IDS[+r[0]]??DIM_IDS[0],pos:{x:+r[1],y:+r[2],z:+r[3]}}}const t={Up:{x:0,y:1,z:0},Down:{x:0,y:-1,z:0},North:{x:0,y:0,z:-1},South:{x:0,y:0,z:1},West:{x:-1,y:0,z:0},East:{x:1,y:0,z:0}}
export function faceOffset(r){return t[r]??t.Up}export function lookDirection(t){const r=t.getRotation()
if(r.x<-60)return{x:0,y:1,z:0}
if(r.x>60)return{x:0,y:-1,z:0}
const n=(r.y%360+360)%360
return n>=315||n<45?{x:0,y:0,z:1}:n<135?{x:-1,y:0,z:0}:n<225?{x:0,y:0,z:-1}:{x:1,y:0,z:0}}const r=["","K","M","B","T","Qa","Qi","Sx","Sp"]
export function compact(t){if(!Number.isFinite(t))return"0"
const n=t<0?"-":""
let e=Math.abs(t),o=0
for(;e>=1e3&&o<r.length-1;)e/=1e3,o++
return n+(0===o?String(Math.floor(e)):e.toFixed(e<10?2:e<100?1:0))+r[o]}export function commas(t){return Math.floor(t).toString().replace(/\B(?=(\d{3})+(?!\d))/g,",")}export const MONEY_LIMIT=9e13
export function toCents(t){const r=Number(t)
if(!Number.isFinite(r))return NaN
const n=100*Math.abs(r),e=Math.round(n+Math.min(1e-12*n,1e-6))
return r<0?-e:e}export function roundMoney(t){return toCents(t)/100}export function floorMoney(t){const r=Number(t)
if(!Number.isFinite(r))return NaN
const n=Math.floor(100*Math.abs(r)+1e-6)
return(r<0?-n:n)/100}export function moneyNum(t){const r=Number(t)
if(!Number.isFinite(r))return"0"
if(Math.abs(r)>=1e6)return compact(r)
const n=toCents(r),e=Math.abs(n),o=Math.floor(e/100).toString().replace(/\B(?=(\d{3})+(?!\d))/g,","),i=e%100
return(n<0?"-":"")+(i?`${o}.${String(i).padStart(2,"0")}`:o)}const n={"":0,k:3,m:6,b:9,t:12}
export function parseAmount(t){const r=/^\s*(-?)\s*\$?\s*(\d{1,3}(?:,\d{3})+|\d*)(?:\.(\d*))?\s*([kmbt]?)\s*$/i.exec(String(t??""))
if(!r)return NaN
const e=r[2].replace(/,/g,""),o=(r[3]??"").replace(/0+$/,"")
if(!e&&!/\d/.test(r[3]??""))return NaN
const i=2+n[r[4].toLowerCase()]
if(o.length>i)return NaN
const a=Number((e||"0")+o.padEnd(i,"0"))
if(!Number.isFinite(a))return NaN
const u=a/100
return r[1]&&u>0?-u:u}export function parseCount(t){const r=/^\s*(-?\d+(?:\.\d+)?)\s*([kmbt]?)\s*$/i.exec(String(t??""))
if(!r)return NaN
const n={"":1,k:1e3,m:1e6,b:1e9,t:1e12}[r[2].toLowerCase()]
return Math.floor(parseFloat(r[1])*n)}export function duration(t){t=Math.max(0,Math.floor(t))
const r=Math.floor(t/86400),n=Math.floor(t%86400/3600),e=Math.floor(t%3600/60),o=t%60
return r?`${r}d ${n}h`:n?`${n}h ${e}m`:e?`${e}m ${o}s`:`${o}s`}export function prettyId(t){return(String(t).includes(":")?String(t).split(":")[1]:String(t)).split("_").filter(Boolean).map(t=>t[0].toUpperCase()+t.slice(1)).join(" ")}export function withNamespace(t,r="minecraft"){return(t=String(t).trim().toLowerCase()).includes(":")?t:`${r}:${t}`}export function clamp(t,r,n){return t<r?r:t>n?n:t}export function template(t,r){return String(t).replace(/\{(\w+)\}/g,(t,n)=>n in r?String(r[n]):t)}