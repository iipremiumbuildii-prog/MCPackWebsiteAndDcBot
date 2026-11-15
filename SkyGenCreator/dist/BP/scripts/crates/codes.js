import{getPlayerData as e,setPlayerData as t,Store as o}from"../core/db.js"
import{duration as r}from"../core/util.js"
import{own as n}from"./store.js"
export const CODE_RE=/^[A-Z0-9_-]{3,24}$/
export const WRONG_TRIES=5
export const WRONG_WINDOW_MS=6e5
export const MAX_CODES=500
export const BATCH_MAX=100
export const PREFIX_MAX=8
const s="crateCodesUsed",c=new o("crateCodes",()=>({next:1,crates:{}})),i=new Map
let u=()=>Date.now()
export function setCodeClock(e){u="function"==typeof e?e:()=>Date.now()}export function now(){return u()}function a(){const e=c.data
return e.next??=1,e.crates??={},e}export function normaliseCode(e){return String(e??"").trim().toUpperCase()}export function listCodes(e){const t=a()
return n(t.crates,e)?t.crates[e]:[]}export function findCode(e,t){const o=normaliseCode(t)
return listCodes(e).find(e=>e.code===o)}export function getCode(e,t){return listCodes(e).find(e=>e.u===t)}export function codeStatus(e,t=now()){return e.expires&&t>=e.expires?"expired":e.max>0&&e.uses>=e.max?"used up":"active"}function d(e,t){const o=Math.floor(Number(e))
return Number.isFinite(o)?Math.min(t,Math.max(0,o)):0}export function expiryFrom(e,t=now()){const o=Number(e)
return Number.isFinite(o)&&o>0?t+864e5*Math.min(o,3650):0}function f(e,t){const o=a()
n(o.crates,e)||(o.crates[e]=[])
const r=o.crates[e],s={u:"k"+o.next++,uses:0,created:now(),...t}
return s.once||delete s.once,s.expires||delete s.expires,r.push(s),s}export function createCode(e,t,{max:o=0,once:r=!1,days:n=0,by:s=""}={}){const i=normaliseCode(t)
if(!CODE_RE.test(i))return{ok:!1,error:"A code is 3-24 letters, digits, - or _ (no spaces)."}
if(findCode(e,i))return{ok:!1,error:`This crate already has the code ${i}.`}
if(listCodes(e).length>=500)return{ok:!1,error:"A crate can have at most 500 codes. Delete used ones first."}
const u=f(e,{code:i,max:d(o,1e9),once:!0===r,expires:expiryFrom(n),by:String(s).slice(0,32)})
return c.flush(),{ok:!0,code:u}}function l(e){let t=""
for(let o=0;o<e;o++)t+="23456789ABCDEFGHJKMNPQRSTUVWXYZ"[Math.floor(31*Math.random())]
return t}export function cleanPrefix(e){return normaliseCode(e).replace(/[^A-Z0-9]/g,"").slice(0,8)}export function generateCodes(e,t,{prefix:o="",days:r=0,by:n=""}={}){const s=Math.floor(Number(t))
if(!(s>=1&&s<=100))return{ok:!1,error:"Make 1 to 100 codes at a time."}
const i=500-listCodes(e).length
if(s>i)return{ok:!1,error:`This crate has room for ${Math.max(0,i)} more codes (at most 500). Delete used ones first.`}
const u=cleanPrefix(o),a=expiryFrom(r),d=new Set(listCodes(e).map(e=>e.code)),p=[]
for(let t=0;p.length<s&&t<50*s;t++){const t=`${u?`${u}-`:""}${l(4)}-${l(4)}`
d.has(t)||(d.add(t),f(e,{code:t,max:1,expires:a,by:String(n).slice(0,32),batch:!0}),p.push(t))}return c.flush(),{ok:!0,codes:p}}export function deleteCode(e,t){const o=listCodes(e),r=o.findIndex(e=>e.u===t)
return!(r<0||(o.splice(r,1),c.flush(),0))}export function deleteDeadCodes(e){const t=a(),o=listCodes(e),r=now(),n=o.filter(e=>"active"===codeStatus(e,r)),s=o.length-n.length
return s&&(t.crates[e]=n,c.flush()),s}export function dropCrateCodes(e){const t=a()
n(t.crates,e)&&(delete t.crates[e],c.flush())}function p(e,t){const o=(i.get(e.id)??[]).filter(e=>t-e<6e5)
return o.length?i.set(e.id,o):i.delete(e.id),o}export function lockedFor(e,t=now()){const o=p(e,t)
return o.length<5?0:Math.max(0,o[o.length-5]+6e5-t)}export function lockText(e){return`Too many wrong codes. Try again in ${r(Math.ceil(e/1e3))}.`}function x(t){const o=e(t,s,[])
return Array.isArray(o)?o:[]}function h(e){const t=new Set
for(const e of Object.values(a().crates))for(const o of e)t.add(o.u)
return e.filter(e=>t.has(e))}export function useCode(e,o,r){const n=now(),u=lockedFor(e,n)
if(u>0)return{ok:!1,error:lockText(u)}
const a=normaliseCode(r)
if(!a)return{ok:!1,error:"Type a code first."}
const d=CODE_RE.test(a)?findCode(o,a):void 0
if(!d){const t=function(e,t){const o=p(e,t)
return o.push(t),i.set(e.id,o),5-o.length}(e,n)
return{ok:!1,error:t>0?`That code does not work on this crate (${t} ${1===t?"try":"tries"} left).`:`That code does not work on this crate. ${lockText(lockedFor(e,n))}`}}const f=codeStatus(d,n)
if("expired"===f)return{ok:!1,error:"That code has expired."}
if("used up"===f)return{ok:!1,error:1===d.max?"That code has already been used.":"That code has been used up."}
const l=x(e)
return d.once&&l.includes(d.u)?{ok:!1,error:"You have already used that code."}:(d.uses++,d.once&&t(e,s,[...h(l),d.u]),c.flush(),{ok:!0,uid:d.u})}export function releaseUse(e,o,r){const n=getCode(o,r)
n&&(n.uses=Math.max(0,n.uses-1),c.flush())
const i=x(e)
i.includes(r)&&t(e,s,i.filter(e=>e!==r))}