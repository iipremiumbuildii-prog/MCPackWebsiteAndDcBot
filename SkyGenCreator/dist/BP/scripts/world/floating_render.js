import{world as e}from"@minecraft/server"
import{getMoney as t}from"../core/money.js"
import{setBoardValue as n,topOf as o}from"../core/stats.js"
import{warnThrottled as r}from"../core/events.js"
import{clamp as i}from"../core/util.js"
import{separator as s}from"../hud/presets.js"
import{isEmptyValue as a,parseLine as c,stripCodes as l,visibleLength as u}from"../hud/render.js"
import{GLOBAL_KEYS as f,isFixed as p,newContext as d,resolve as h}from"../hud/values.js"
import{listBounties as m}from"../pvp/bounties.js"
import{getBank as g}from"../social/bank.js"
import{rulesData as v}from"../social/rules.js"
import*as $ from"../gens/storage.js"
import{formatValue as x,isObjectiveSource as y,OBJ as b,objectiveRows as w,sourceLabel as S,validSource as j}from"./floating_sources.js"
export{FORMATS,formatValue,isObjectiveSource,OBJ,participantName,SOURCES,sourceLabel,validSource}from"./floating_sources.js"
export const MAX_LINE=40
export const TALL_ROWS=20
export const MAX_ROWS=50
export const MAX_TAG_LINES=60
export const MAX_TAG_CHARS=3e3
const A="§8..."
let k=-1/0
function T(r,i,s,a){const c="asc"===i
if(y(r))return w(r.slice(b.length),c,s,50)
let l
var u
return"bounty"===r?l=m().map(e=>({name:e.name,value:e.total})):"gens"===r?(u=c?1/0:50,l="function"!=typeof $.topOwners?[]:$.topOwners(u).map(e=>({name:e.name,value:e.count}))):("networth"===r&&function(o,r){if(r||!(o-k<100)){k=o
for(const o of e.getAllPlayers())n(o,"networth",t(o)+g(o))}}(s,a),l=o(r,c?1/0:50)),(c?l.reverse():l).slice(0,50)}const O=new Map
export function topRows(e,t,n,o=!1,r="desc"){const i=`${e}|${r}`
let s=O.get(i)
return(o||!s||n>=s.until)&&(s={until:n+20,rows:T(e,r,n,o)},O.set(i,s)),null===s.rows?null:s.rows.slice(0,t)}export const DEFAULT_RANKS=["§e","§7","§6"]
export function defaultBoard(e,t=10){return{key:e,count:t,order:"desc",format:"auto",showRank:!0,ranks:[...DEFAULT_RANKS],num:"§7",name:"§f",value:"§a",deco:"",decoColor:"§8",every:10}}function R(e){const t=String(e??"?")
return u(t)>20?`${l(t).slice(0,19)}.`:t}const N=/\{(\w+)(?::([^{}]*))?\}/g,_=new Set(f),L=new Set(["rules","rulestitle"])
function M(e){const t=e.indexOf(":")
if(!(t<=0||t===e.length-1))return{objective:e.slice(0,t),holder:e.slice(t+1)}}export function isFloatingToken(e,t){return void 0===t?_.has(e)||L.has(e):"top"===e||"topvalue"===e?j(t):"score"===e&&void 0!==M(t)}export function unavailableTokens(e){const t=[]
for(const n of String(e??"").matchAll(N))isFloatingToken(n[1],n[2])||t.push(n[0])
return t}export function wrap(e,t,n=""){const o=[]
let r=""
for(const i of String(e).split(" ")){const e=r?`${r} ${i}`:i
r&&u(e)>t?(o.push(r),r=n+i):r=e}return r&&o.push(r),o.join("\n")}function E(t,n,o){if(!n.keys.length)return n.text
let i=!1,s=!1
const c=n.text.replace(N,(n,c,l)=>{const u=function(t,n,o,i){try{return function(t,n,o,r){if(void 0===o)return _.has(n)?h(t,n):"rules"===n?function(){const e=v().lines??[]
return e.length?e.map((e,t)=>wrap(`§f${t+1}. §7${e}`,40,"§7   ")).join("\n"):"§7No rules have been set."}():"rulestitle"===n?v().title||"Server Rules":void 0
if(("top"===n||"topvalue"===n)&&j(o)){const e=topRows(o,1,t.tick,r)?.[0]
return"top"===n?e?R(e.name):"none":e?x(e.value,"auto",o):"0"}if("score"===n){const t=M(o)
if(t)return function(t,n){const o=e.scoreboard.getObjective(t)
if(!o||!o.isValid)return""
try{return o.getScore(n)??0}catch{return 0}}(t.objective,t.holder)}}(t,n,o,i)}catch(e){return r(`floating.value.${n}`,e),"?"}}(t,c,l,o)
if(void 0===u)return n
const f=String(u)
return p(c)||(i=!0,a(f)||(s=!0)),f})
return n.cond&&i&&!s?void 0:c}export const ANIM_TICKS=20
export const ANIMATIONS=[{id:"off",name:"Off"},{id:"blink",name:"Blink (title colour, then grey)"},{id:"wave",name:"Colour wave (a rainbow moving along)"},{id:"shine",name:"Shine (a white glint sweeps across)"}]
const I=["§c","§6","§e","§a","§b","§9","§d"]
export function isAnimated(e){const t=e.header?.anim
return!!t&&"off"!==t&&!!String(e.header?.text??"").trim()}export function floatingContext(e){return d(void 0,e)}export function renderPieces(e,t,n=!1){const o=e.header
let r
o&&String(o.text??"").trim()&&(r=E(t,c(o.text),n))
const i=[]
if("board"===e.kind&&e.board)i.push(...function(e,t,n){const o=topRows(e.key,e.count,t,n,e.order)
return null===o?[`§c(no objective "${String(e.key).slice(b.length)}")`]:o.length?o.map((t,n)=>{const o=n<3?e.ranks?.[n]??DEFAULT_RANKS[n]:void 0
return`${!1===e.showRank?"":`${o??e.num??"§7"}${n+1}. `}${o??e.name??"§f"}${R(t.name)} §8- ${e.value??"§a"}${x(t.value,e.format,e.key)}`}):["§7No data yet."]}(e.board,t.tick,n))
else for(const o of e.lines??[]){const e=E(t,c(o),n)
void 0!==e&&i.push(...e.split("\n"))}return{head:r,body:i}}export function tagLines(e,t,n){const o=[]
void 0!==t.head&&o.push(function(e,t,n){const o=e.color??"",r=e.bold?"§l":"",i=e.anim??"off"
if("off"===i||void 0===n)return`${o}${r}${t}`
if("blink"===i)return n%2==0?`${o}${r}${t}`:`§8${r}${l(t)}`
const s=[...l(t)]
if("wave"===i)return s.map((e,t)=>" "===e?" ":`${I[((t-n)%I.length+I.length)%I.length]}${r}${e}`).join("")
const a=o||"§f",c="§f"===a?"§e":"§f",u=n%(s.length+6)
let f="",p=""
return s.forEach((e,t)=>{const n=t===u||t===u-1?c:a
n!==p&&(f+=n+r,p=n),f+=e}),f}(e.header,t.head,n))
const r="board"===e.kind?e.board:void 0
if(r?.deco){const e=i(void 0!==t.head?u(t.head)+2:20,10,40)
o.push(s(e,r.decoColor??"§8",r.deco))}return o.push(...t.body),o.length||o.push("§8(empty display)"),o}export function fitTag(e,t="§r\n"){let n=e.map(e=>e.length>200?e.slice(0,200):e)
const o=n.join(t)
if(n.length<=60&&o.length<=3e3)return o
for(n=n.slice(0,59);n.length&&n.join(t).length+t.length+A.length>3e3;)n.pop()
return[...n,A].join(t)}export function composeTag(e,t,n){return fitTag(tagLines(e,t,n),e.carry?"\n":"§r\n")}export function renderDisplay(e,t,n=!1,o=void 0){return composeTag(e,renderPieces(e,t,n),o)}export function renderParts(e,t,n=!1){return tagLines(e,renderPieces(e,t,n),void 0)}export function isDynamic(e){return"board"===e.kind||[e.header?.text??"",...e.lines??[]].some(e=>/\{\w+(?::[^{}]*)?\}/.test(String(e)))}export function previewBody(e,t){const n=renderParts(e,t)
let o=!1
const r=n.slice(0,60).map(e=>u(e)<=40?`${e}§r`:(o=!0,`${e}§r §c(!)`)),i=[]
isAnimated(e)&&i.push(`§7Title animation: §f${ANIMATIONS.find(t=>t.id===e.header.anim)?.name??e.header.anim}§7 (shown still here).`),n.length>60&&i.push("§c(!)§7 Only the first 60 lines fit on one display."),"board"===e.kind&&(e.board?.count??0)>20&&i.push(`§c(!)§7 ${e.board.count} rows make a very tall display - hard to read up close.`),o&&i.push("§c(!)§7 = over 40 characters: hard to read from a distance. Split it into two lines.")
const s=[...new Set([e.header?.text,...e.lines??[]].flatMap(unavailableTokens))]
return s.length&&i.push(`§c(!)§7 ${s.join(" ")}: per-player value${1===s.length?"":"s"}. Everybody reads the same name tag, so there is no one player's value to show - it stays as typed. A Leaderboard shows the top players instead.`),r.join("\n")+(i.length?`\n\n${i.join("\n")}`:"")}export function boardTitle(e){return`Top ${S(e)}`}