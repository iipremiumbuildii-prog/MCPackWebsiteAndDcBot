import{Store as e}from"../core/db.js"
import{clamp as r,DIM_IDS as t}from"../core/util.js"
import{ANIMATIONS as o,boardTitle as n,defaultBoard as i,MAX_ROWS as a,validSource as s}from"./floating_render.js"
import{despawn as d,placeEntity as l,refreshNow as c,startSync as p}from"./floating_sync.js"
export const MIN_ROWS=1
export{a as MAX_ROWS}
export const MAX_DISPLAY_LINES=30
const u=new e("holograms",()=>[])
let f=!1
function y(e){return Math.round(100*Number(e))/100}function m(e){if(e&&[e.x,e.y,e.z].every(e=>Number.isFinite(Number(e))))return{x:y(e.x),y:y(e.y),z:y(e.z)}}export function cleanName(e){return String(e??"").replace(/[\r\n]+/g," ").trim().slice(0,32)}export function cleanLines(e){return(Array.isArray(e)?e:[]).slice(0,30).map(e=>String(e??"").replace(/[\r\n]+/g," ").slice(0,200))}function g(e){const t=i(s(e?.key)?e.key:"money",10),o={...t,...e&&"object"==typeof e?e:{}}
return o.key=t.key,o.count=r(Math.trunc(Number(o.count))||10,1,a),o.every=r(Math.round(Number(o.every))||10,5,120),o.order="asc"===o.order?"asc":"desc",o.showRank=!1!==o.showRank,o.ranks=Array.isArray(o.ranks)&&3===o.ranks.length?o.ranks.map(String):[...t.ranks],o.deco="string"==typeof o.deco?o.deco.slice(0,4):"",o}function x(e,r){const t=e&&"object"==typeof e?e:r
return{text:String(t.text??"").replace(/[\r\n]+/g," ").slice(0,200),color:String(t.color??""),bold:!!t.bold,anim:o.some(e=>e.id===t.anim)?t.anim:"off"}}function k(e){if(!e||"object"!=typeof e||"string"!=typeof e.id||!e.id)return
const r=m(e.pos)
if(!r)return
if(2===e.v)return e
const o=!!e.board,i=o?g(e.board):void 0
return{v:2,id:e.id,name:cleanName(e.name??e.id)||e.id,kind:o?"board":"text",dim:t.includes(e.dim)?e.dim:t[0],pos:r,hidden:!!e.hidden,header:o?{text:n(i.key),color:"§6",bold:!0,anim:"off"}:{text:"",color:"",bold:!1,anim:"off"},lines:o?[]:cleanLines(String(e.text??"").split("\n")),board:i,lc:"§6",vc:"§f",carry:!o}}function b(){if(Array.isArray(u.data)||(u.data=[]),!f){f=!0
const e=new Set,r=[]
let t=!1
for(const o of u.data){const n=k(o)
n&&!e.has(n.id)?(n!==o&&(t=!0),e.add(n.id),r.push(n)):(console.warn(`[SkyGen] floating displays: dropped an unreadable or duplicate record ${JSON.stringify(o)?.slice(0,120)}`),t=!0)}t&&(u.data=r)}return u.data}export function listDisplays(){return b()}export function getDisplay(e){return b().find(r=>r.id===e)}export function findDisplay(e){const r=String(e??""),t=getDisplay(r)
if(t)return t
const o=b().filter(e=>e.name.toLowerCase()===r.toLowerCase())
return 1===o.length?o[0]:void 0}export function createDisplay(e){const r="board"===e.kind?"board":"text",o=m(e.pos)
if(!o)return{ok:!1,error:"That position is not valid."}
if(!t.includes(e.dim))return{ok:!1,error:"That dimension is not valid."}
if("board"===r&&!s(e.board?.key))return{ok:!1,error:"Pick a stat or objective for the leaderboard."}
const i=void 0===e.id?function(e){const r=`${"board"===e?"lb":"tx"}_${Date.now().toString(36)}`
let t=r
for(let e=2;getDisplay(t);e++)t=`${r}_${e}`
return t}(r):String(e.id).replace(/[\r\n]/g,"").trim()
if(!i)return{ok:!1,error:"A display needs an id."}
if(getDisplay(i))return{ok:!1,error:`A display "${i}" already exists.`}
const a="board"===r?g(e.board):void 0,d={v:2,id:i,name:cleanName(e.name)||(a?n(a.key):i),kind:r,dim:e.dim,pos:o,hidden:!1,header:x(e.header,a?{text:n(a.key),color:"§6",bold:!0}:{text:""}),lines:"text"===r?cleanLines(e.lines??[]):[],board:a,lc:e.lc??"§6",vc:e.vc??"§f"}
return e.carry&&"text"===r&&(d.carry=!0),b().push(d),u.save(),c(d),{ok:!0,def:d}}export function saveDisplay(e){return"text"===e.kind&&(e.lines=cleanLines(e.lines)),"board"===e.kind&&(e.board=g(e.board)),e.header=x(e.header,{text:""}),e.name=cleanName(e.name)||e.id,u.save(),c(e)}export function renameDisplay(e,r){const t=getDisplay(e),o=cleanName(r)
return t?o?(t.name=o,u.save(),{ok:!0,def:t}):{ok:!1,error:"Type a name."}:{ok:!1,error:"That display no longer exists."}}export function moveDisplay(e,r,o){const n=getDisplay(e),i=m(o)
return n?i&&t.includes(r)?(r!==n.dim&&d(n),n.dim=r,n.pos=i,u.save(),l(n),{ok:!0,def:n}):{ok:!1,error:"That position is not valid."}:{ok:!1,error:"That display no longer exists."}}export function nudgeDisplay(e,r){const t=getDisplay(e)
return t?(t.pos={...t.pos,y:y(t.pos.y+r)},u.save(),l(t),{ok:!0,def:t}):{ok:!1,error:"That display no longer exists."}}export function duplicateDisplay(e,r,t){const o=getDisplay(e)
if(!o)return{ok:!1,error:"That display no longer exists."}
const n=JSON.parse(JSON.stringify(o))
return delete n.id,createDisplay({...n,name:cleanName(`${o.name} copy`),dim:r,pos:t})}export function setHidden(e,r){const t=getDisplay(e)
return t?(t.hidden=!!r,u.save(),t.hidden?d(t):c(t),{ok:!0,def:t}):{ok:!1,error:"That display no longer exists."}}export function deleteDisplay(e){const r=b(),t=r.findIndex(r=>r.id===e)
return!(t<0||(d(r[t]),r.splice(t,1),u.save(),0))}export function refreshDisplay(e){const r=getDisplay(e)
return r?c(r):"gone"}export const listHolograms=listDisplays
export const getHologram=getDisplay
export function createHologram(e,r,t,o){return createDisplay({id:e,name:e,kind:"text",dim:r,pos:t,lines:String(o??"").split("\n")})}export function createLeaderboard(e,t,o,n){const s=r(Math.trunc(Number(n))||10,1,a)
return createDisplay({kind:"board",dim:t,pos:o,board:i(e,s)})}export function editHologram(e,r){const t=findDisplay(e)
return t?"board"===t.kind?{ok:!1,error:"That is a leaderboard - change it in /floating > Manage Displays."}:(t.lines=String(r??"").split("\n"),saveDisplay(t),{ok:!0,def:t}):{ok:!1,error:`No display "${e}".`}}export function moveHologram(e,r,t){const o=findDisplay(e)
return o?moveDisplay(o.id,r,t):{ok:!1,error:`No display "${e}".`}}export function deleteHologram(e){const r=findDisplay(e)
return!!r&&deleteDisplay(r.id)}export function init(){p(b)}