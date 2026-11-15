import{Store as e,getPlayerData as t,setPlayerData as r}from"../core/db.js"
import{duration as o}from"../core/util.js"
import{DAY_MS as n,MINUTE_MS as s,now as i}from"./clock.js"
import{payRewards as d}from"./pay.js"
export const CODE_PATTERN=/^[a-z0-9_-]{3,24}$/
export const WRONG_TRIES=5
export const WRONG_WINDOW_MS=10*s
const a="redeemed",c=new e("quests_codes",()=>({next:1,list:[]})),u=new Map
export function normalizeCode(e){return String(e??"").trim().toLowerCase()}export function listCodes(){return c.data.list}export function getCode(e){return listCodes().find(t=>t.id===e)}export function findCode(e){const t=normalizeCode(e)
return listCodes().find(e=>e.code===t)}function l(e,t){const r=Math.floor(Number(e))
return Number.isFinite(r)?Math.min(t,Math.max(0,r)):0}export function expiryFrom(e,t=i()){const r=l(e,3650)
return r>0?t+r*n:0}export function createCode(e,{max:t=0,days:r=0,rewards:o=[]}={}){const n=normalizeCode(e)
if(!CODE_PATTERN.test(n))return{ok:!1,error:"A code is 3-24 letters, digits, - or _ (no spaces)."}
if(findCode(n))return{ok:!1,error:`The code ${n.toUpperCase()} already exists.`}
const s=c.data,d={id:"c"+s.next++,code:n,rewards:o,max:l(t,1e9),uses:0,expires:expiryFrom(r),created:i()}
return s.list.push(d),c.save(),{ok:!0,code:d}}export function setCodeLimits(e,{max:t,days:r}){const o=getCode(e)
return!!o&&(o.max=l(t,1e9),o.expires=expiryFrom(r),c.save(),!0)}export function setCodeRewards(e,t){const r=getCode(e)
r&&(r.rewards=Array.isArray(t)?t:[],c.save())}export function deleteCode(e){const t=c.data,r=t.list.length
return t.list=t.list.filter(t=>t.id!==e),t.list.length!==r&&c.save(),t.list.length!==r}export function codeStatus(e,t=i()){return e.expires&&t>=e.expires?"expired":e.max>0&&e.uses>=e.max?"used up":"active"}function p(e,t){const r=(u.get(e.id)??[]).filter(e=>t-e<WRONG_WINDOW_MS)
return r.length?u.set(e.id,r):u.delete(e.id),r}export function lockedFor(e,t=i()){const r=p(e,t)
return r.length<5?0:Math.max(0,r[r.length-5]+WRONG_WINDOW_MS-t)}export function hasRedeemed(e,r){return t(e,a,[]).includes(r)}export function redeemCode(e,n){const s=i(),l=lockedFor(e,s)
if(l>0)return{ok:!1,error:`Too many wrong codes. Try again in ${o(Math.ceil(l/1e3))}.`}
const x=normalizeCode(n),f=CODE_PATTERN.test(x)?findCode(x):void 0
if(!f){const t=function(e,t){const r=p(e,t)
return r.push(t),u.set(e.id,r),5-r.length}(e,s)
return{ok:!1,error:t>0?`That code does not exist (${t} ${1===t?"try":"tries"} left).`:"That code does not exist. Too many wrong codes - wait 10 minutes."}}const m=codeStatus(f,s)
if("expired"===m)return{ok:!1,error:"That code has expired."}
if("used up"===m)return{ok:!1,error:"That code has been used up."}
const h=t(e,a,[])
if(h.includes(f.id))return{ok:!1,error:"You already redeemed that code."}
if(!f.rewards?.length)return{ok:!1,error:"That code has no rewards yet - tell an admin."}
const C=new Set(listCodes().map(e=>e.id))
return r(e,a,[...h.filter(e=>C.has(e)),f.id]),f.uses++,c.save(),d(e,f.rewards),{ok:!0,code:f}}