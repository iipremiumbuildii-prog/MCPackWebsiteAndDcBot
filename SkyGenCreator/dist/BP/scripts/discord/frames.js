export const MAX_MESSAGE=2e3
export const MAX_FRAMES=64
export const FRAME_MAX_AGE_MS=15e3
const e=/^#([0-9a-z]{1,12}):(\d{1,2})\/(\d{1,2}):/,t=/^[0-9a-z]{1,12}$/
export function asciiJson(e){const t=JSON.stringify(e)
return"string"!=typeof t?"null":t.replace(/[\u007f-￿]/g,e=>`\\u${e.charCodeAt(0).toString(16).padStart(4,"0")}`)}export function frameText(e,r){if(e.length<=2e3)return[e]
if(!t.test(r))throw new Error(`bad frame id "${r}"`)
const s=2e3-(r.length+8),n=Math.ceil(e.length/s)
if(n>64)return
const i=[]
for(let t=0;t<n;t++)i.push(`#${r}:${t}/${n}:${e.slice(t*s,(t+1)*s)}`)
return i}export class Reassembler{constructor({maxAgeMs:e=15e3,maxOpen:t=16}={}){this.maxAgeMs=e,this.maxOpen=t,this.open=new Map,this.malformed=0,this.expired=0}push(t,r){if(this.prune(r),"string"!=typeof t||!t||t.length>2048)return void this.malformed++
if("{"===t[0])return t
const s=e.exec(t),n=s?Number(s[3]):0,i=s?Number(s[2]):0
if(!s||n<2||n>64||i>=n)return void this.malformed++
const o=s[1]
let a=this.open.get(o)
return a&&a.n!==n&&(this.open.delete(o),this.malformed++,a=void 0),a||(this.open.size>=this.maxOpen&&(this.open.delete(this.open.keys().next().value),this.expired++),a={n,at:r,parts:new Array(n),have:0},this.open.set(o,a)),void 0===a.parts[i]&&a.have++,a.parts[i]=t.slice(s[0].length),a.have<n?void 0:(this.open.delete(o),a.parts.join(""))}prune(e){for(const[t,r]of this.open)e-r.at<=this.maxAgeMs||(this.open.delete(t),this.expired++)}}