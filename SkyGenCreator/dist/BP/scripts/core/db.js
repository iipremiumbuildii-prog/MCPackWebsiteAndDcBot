import{system as t,world as e}from"@minecraft/server"
const r=1e4,o="sg:",s=new Set
let i=!1
export function loadJSON(t,r){try{const s=function(t){const r=e.getDynamicProperty(o+t)
if("number"!=typeof r)return
let s=""
for(let i=0;i<r;i++){const r=e.getDynamicProperty(`${o}${t}#${i}`)
if("string"!=typeof r)return
s+=r}return s}(t)
return void 0===s?r:JSON.parse(s)}catch(e){return console.warn(`[SkyGen] could not read "${t}", using defaults: ${e}`),r}}export function saveJSON(t,s){!function(t,s){const i=e.getDynamicProperty(o+t),n=Math.ceil(s.length/r)
for(let i=0;i<n;i++)e.setDynamicProperty(`${o}${t}#${i}`,s.slice(i*r,(i+1)*r))
if("number"==typeof i)for(let r=n;r<i;r++)e.setDynamicProperty(`${o}${t}#${r}`,void 0)
e.setDynamicProperty(o+t,n)}(t,JSON.stringify(s))}export function deleteKey(t){const r=e.getDynamicProperty(o+t)
if("number"==typeof r){for(let s=0;s<r;s++)e.setDynamicProperty(`${o}${t}#${s}`,void 0)
e.setDynamicProperty(o+t,void 0)}}export function listKeys(t){const r=[]
for(const s of e.getDynamicPropertyIds())s.startsWith(o+t)&&!s.includes("#")&&r.push(s.slice(3))
return r}export function flushAll(){for(const t of s)t.flush()}export class Store{constructor(t,e){this.key=t,this.fallback=e,this.cache=void 0}get data(){if(void 0===this.cache){const t="function"==typeof this.fallback?this.fallback():this.fallback
this.cache=loadJSON(this.key,t)}return this.cache}set data(t){this.cache=t,this.save()}save(){s.add(this),i||(i=!0,t.runTimeout(()=>{i=!1,flushAll()},40))}flush(){if(s.delete(this),void 0!==this.cache)try{saveJSON(this.key,this.cache)}catch(t){console.warn(`[SkyGen] failed to save "${this.key}": ${t}`)}}reset(){this.cache=void 0,s.delete(this),deleteKey(this.key)}}t.beforeEvents.shutdown.subscribe(()=>flushAll())
export function getPlayerData(t,e,r){try{const s=t.getDynamicProperty(o+e)
return"string"==typeof s?JSON.parse(s):r}catch{return r}}export function setPlayerData(t,e,r){t.setDynamicProperty(o+e,void 0===r?void 0:JSON.stringify(r))}