import{BlockPermutation as e}from"@minecraft/server"
import{Store as t}from"../core/db.js"
import{warnThrottled as r}from"../core/events.js"
import{clamp as n,minVec as o,maxVec as i}from"../core/util.js"
const a=new t("upkeep_mines",()=>[])
export function listMines(){return a.data}export function getMine(e){const t=String(e??"").trim().toLowerCase()
return a.data.find(e=>e.name.toLowerCase()===t)}export function nameTaken(e){return!!getMine(e)}export function addMine(e){return a.data.push(e),a.save(),e}export function deleteMine(e){const t=String(e??"").trim().toLowerCase(),r=a.data.findIndex(e=>e.name.toLowerCase()===t)
return!(r<0||(a.data.splice(r,1),a.save(),0))}export function saveMines(){a.save()}export function cleanMineName(e){return String(e??"").trim().replace(/\s+/g,"_").slice(0,32)}export function toStoredPattern(e){return e.entries.map(e=>({id:e.perm.type.id,states:e.perm.getAllStates(),weight:e.weight}))}export function fromStoredPattern(t){const n=(Array.isArray(t)?t:[]).map(t=>{try{const r=t.states&&Object.keys(t.states).length?t.states:void 0
return{perm:e.resolve(t.id,r),weight:Math.max(0,Number(t.weight)||0)}}catch(e){return void r(`upkeep.mines.pattern(${t?.id})`,e)}}).filter(Boolean)
n.length||n.push({perm:e.resolve("minecraft:stone"),weight:1})
const o=n.reduce((e,t)=>e+t.weight,0)||1
return{entries:n,total:o,single:1===n.length?n[0].perm:void 0,pick(){if(1===n.length)return n[0].perm
let e=Math.random()*o
for(const t of n)if(e-=t.weight,e<=0)return t.perm
return n[n.length-1].perm}}}export function describeStoredPattern(e){const t=Array.isArray(e)?e:[],r=t.reduce((e,t)=>e+(Number(t.weight)||0),0)||1
return t.map(e=>`${Math.round((Number(e.weight)||0)/r*100)}%${e.id.replace("minecraft:","")}`).join(", ")}export function boxAroundPoint(e,t,r){const a=Math.max(1,Math.trunc(r)||1),s=e.heightRange,m=Math.floor(t.x),c=Math.floor(t.y),u=Math.floor(t.z),p={x:m-a,y:n(c-a,s.min,s.max-1),z:u-a},f={x:m+a,y:n(c+a,s.min,s.max-1),z:u+a}
return{min:o(p,f),max:i(p,f)}}export function sampleMinedPercent(e,t,r,n=150){let o=0,i=0
for(let a=0;a<n;a++){const n=Math.floor(t.x+Math.random()*(r.x-t.x+1)),a=Math.floor(t.y+Math.random()*(r.y-t.y+1)),s=Math.floor(t.z+Math.random()*(r.z-t.z+1))
let m
try{m=e.getBlock({x:n,y:a,z:s})}catch{m=void 0}m&&(i++,m.isAir&&o++)}if(i)return o/i*100}