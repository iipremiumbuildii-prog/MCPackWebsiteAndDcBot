import{settings as t}from"../core/settings.js"
import{isFixed as e,newContext as n,resolve as r}from"./values.js"
export const COND="{?}"
export const MAX_VISIBLE=28
const o=/\{(\w+)(?::([^{}]*))?\}/g
export function parseLine(t){let e=String(t??"")
const n=e.startsWith(COND)
n&&(e=e.slice(3))
const r=[]
for(const t of e.matchAll(o))r.push(void 0===t[2]?t[1]:`${t[1]}:${t[2]}`)
return{raw:String(t??""),text:e,cond:n,keys:r}}let s,i=[]
export function parseBoard(e){if(e===s)return i
const n=e.map(parseLine)
return e===t().hudLines&&(s=e,i=n),n}export function usedKeys(e=t().hudLines){const n=new Set
for(const t of parseBoard(e))for(const e of t.keys)n.add(e)
return[...n]}export function stripCodes(t){return String(t).replace(/§./g,"")}export function visibleLength(t){return stripCodes(t).length}export function isLong(t){return String(t).split(/\r?\n/).some(t=>visibleLength(t)>28)}export function isEmptyValue(t){const e=stripCodes(t).trim().toLowerCase()
return""===e||"none"===e||"no"===e||"off"===e||"-"===e||/^[-+]?0+(?:[.,]0+)?[a-z%]?$/.test(e)}function c(t,n){let s=!1,i=!1
return{text:n.text.replace(o,(n,o,c)=>{const u=r(t,o,c)
if(void 0===u)return n
const d=String(u)
return e(o)||(s=!0,isEmptyValue(d)||(i=!0)),d}),hidden:n.cond&&s&&!i}}export function renderDetailed(e,r=t().hudLines,o){const s=n(e,o)
return parseBoard(r).map(t=>{if(!t.keys.length)return{raw:t.raw,text:t.text,cond:t.cond,hidden:!1}
const{text:e,hidden:n}=c(s,t)
return{raw:t.raw,text:e,cond:t.cond,hidden:n}})}export function renderBoard(e,r=t().hudLines,o){const s=n(e,o),i=[]
for(const t of parseBoard(r)){if(!t.keys.length){i.push(t.text)
continue}const{text:e,hidden:n}=c(s,t)
n||i.push(e)}return i}export function alwaysShown(t){const s=parseLine(t)
if(s.cond)return
const i=n(void 0,[])
return s.text.replace(o,(t,n,o)=>e(n)?String(r(i,n,o)??""):"")}export function setConditional(t,e){const n=parseLine(t)
return e?COND+n.text:n.text}