function e(e){const t=String(e??"")
try{return t.normalize("NFKC")}catch{return t}}export function repeatKey(t){return e(t).toLowerCase().replace(/[^\p{L}\p{N}]/gu,"").replace(/(.)\1+/gu,"$1")}export function repeatCounts(t,r){const n=e(t),o=n.replace(/[^\p{L}\p{N}]/gu,"").length
return n.split(/\s+/).filter(e=>/[\p{L}\p{N}]/u.test(e)).length>=2&&o>=Math.max(1,Number(r)||0)}export function capsInfo(e){let t=0,r=0
for(const n of String(e??"")){const e=n.toLowerCase(),o=n.toUpperCase()
e!==o&&(t++,n===o&&r++)}return{letters:t,upper:r}}export function capsPercent(e,t){const{letters:r,upper:n}=capsInfo(e)
return r<Math.max(1,t)?-1:Math.round(100*n/r)}export const STRONG_TLDS=new Set("com net org gg xyz tv co uk ru cc tk ml ga cf gq biz info ly".split(" "))
export const WORD_TLDS=new Set("one fun live top shop store games pro link app dev host space club network cloud tech online site website ink io me us eu de es ca fr nl pl au br".split(" "))
const t=/[­​-‏⁠-⁤﻿]/g,r=new RegExp(`(\\S)\\s+dot\\s+(?=(?:${[...STRONG_TLDS].join("|")})(?![a-z0-9-]))`,"g")
function n(e,t){for(const r of t??[]){const t=String(r??"").trim().toLowerCase().replace(/^https?:\/\//,"").replace(/^www\./,"").replace(/\/.*$/,"")
if(t&&(e===t||e.endsWith(`.${t}`)))return!0}return!1}const o=/\b(?:https?:\/\/|www\.)([a-z0-9-]+(?:\.[a-z0-9-]+)*)/g,s=/(?:^|[^a-z0-9.-])((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+([a-z]{2,24}))(?![a-z0-9-])/g,c=/(?:^|[^0-9.a-z])(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?![0-9]|\.[0-9])/g
function a(e,t,r){if(STRONG_TLDS.has(t))return!0
if(/^:\d{2,5}(?!\d)/.test(r))return!0
if(!WORD_TLDS.has(t))return!1
if(/^\/\S/.test(r))return!0
const n=e.split(".")
return n.length>=3&&n.every(e=>e.length>=2)}export function findLink(i,p=[],u=!0){const l=function(n){return e(n).toLowerCase().replace(t,"").replace(/[。｡]/g,".").replace(/\s*[([{]\s*(?:dot|\.)\s*[)\]}]\s*/g,".").replace(r,"$1.").replace(/([a-z0-9])\s+\.\s*(?=[a-z0-9])/g,"$1.")}(i)
for(const e of l.matchAll(o))if(!n(e[1].replace(/^www\./,""),p))return e[0].slice(0,40)
for(const e of l.matchAll(s)){const t=e[1].replace(/^www\./,""),r=e.index+e[0].length
if(a(t,e[2],l.slice(r,r+8))&&!n(t,p))return t.slice(0,40)}if(u)for(const e of l.matchAll(c)){const t=e.slice(1,5)
if(t.some(e=>/^0\d/.test(e)))continue
const r=t.map(Number)
if(r.every(e=>e<=255)&&r[0]>0){const e=r.join(".")
if(!n(e,p))return e}}return""}export function cleanHost(e){return String(e??"").trim().toLowerCase().replace(/^https?:\/\//,"").replace(/^www\./,"").replace(/[/:].*$/,"").replace(/[^a-z0-9.-]/g,"").replace(/^\.+|\.+$/g,"").slice(0,60)}function i(e){return e.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")}export function countMentions(e,t){const r=String(e??"").toLowerCase(),n=new Set
for(const e of t??[]){const t=String(e??"").toLowerCase()
t.length<3||n.has(t)||new RegExp(`(?:^|[^\\p{L}\\p{N}_])${i(t)}(?![\\p{L}\\p{N}_])`,"u").test(r)&&n.add(t)}return n.size}const p=new RegExp(`[${[[0,31],[127,159],[173,173],[847,847],[4447,4448],[6068,6069],[6158,6158],[8203,8207],[8232,8238],[8288,8303],[10240,10240],[12644,12644],[65279,65279],[65440,65440]].map(([e,t])=>`${String.fromCharCode(e)}-${String.fromCharCode(t)}`).join("")}]`,"u"),u=/ \(\d\)$/,l=t=>e(t).toLowerCase().replace(/\s+/g,"")
export function nameProblem(e,t={}){const r="string"==typeof e?e:""
if(!r.trim())return"empty name"
if(r.includes("§"))return"formatting codes"
if(p.test(r))return"hidden characters"
if(r!==r.trim())return"space at the start or end"
if(/\s{2,}/.test(r))return"double space"
const n=Number(t.maxLength)||0
if(n>0&&[...r].length>n)return`too long (${[...r].length} chars)`
if(!1!==t.strict){const e=r.replace(u,"").match(/[^\p{L}\p{M}\p{N} _#-]/u)
if(e)return`odd character "${e[0]}"`}const o=l(r)
for(const e of t.others??[])if(l(String(e??""))===o)return"same name as an online player"
return""}