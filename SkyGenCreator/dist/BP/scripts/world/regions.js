import{GameMode as e}from"@minecraft/server"
import{Store as o}from"../core/db.js"
import{isAdmin as n}from"../core/perm.js"
import{DIM_IDS as r,dimIndex as t,maxVec as i,minVec as a}from"../core/util.js"
const s=new o("regions",()=>({globalBuild:!0,list:[]}))
export const BOOL_FLAGS=["build","interact","containers","pvp","explosions","gens","invincible"]
export const MESSAGE_FLAGS=["enterMessage","leaveMessage"]
export const ALL_FLAGS=[...BOOL_FLAGS,...MESSAGE_FLAGS]
let c,g=[]
function u(){c=void 0,s.save()}function l(e){return(e.max.x-e.min.x+1)*(e.max.y-e.min.y+1)*(e.max.z-e.min.z+1)}function f(e,o){return o.x>=e.min.x&&o.x<=e.max.x&&o.y>=e.min.y&&o.y<=e.max.y&&o.z>=e.min.z&&o.z<=e.max.z}export function regionAt(e,o){const n={x:Math.floor(o.x),y:Math.floor(o.y),z:Math.floor(o.z)}
let i
for(const o of function(e){return s.data.list!==c&&function(){c=s.data.list,g=r.map(()=>[])
for(const e of c)g[t(e.dim)].push(e)}(),g[t(e)]??[]}(e))f(o,n)&&(!i||o.priority>i.priority||o.priority===i.priority&&l(o)<l(i))&&(i=o)
return i}export function regionFlag(e,o,n){return regionAt(e,o)?.flags[n]}function d(o,r){return!(!n(o)||o.getGameMode()!==e.Creative)||!!r&&r.owners.includes(o.id)}export function canBuild(e,o,n){const r=regionAt(o,n)
return!!d(e,r)||(r?!1!==r.flags.build:s.data.globalBuild)}export function canInteract(e,o,n,r=!1){const t=regionAt(o,n)
return!(!d(e,t)&&t&&(!1===t.flags.interact||r&&!1===t.flags.containers))}export function getGlobalBuild(){return s.data.globalBuild}export function setGlobalBuild(e){s.data.globalBuild=!!e,u()}export function listRegions(e){return e?s.data.list.filter(o=>o.dim===e):s.data.list}export function getRegion(e){const o=String(e).toLowerCase()
return s.data.list.find(e=>e.name.toLowerCase()===o)}export function createRegion(e,o,n,r){if(!e||/\s/.test(e))return{ok:!1,error:"Region names cannot be empty or contain spaces."}
if(getRegion(e))return{ok:!1,error:`A region named "${e}" already exists.`}
const t={name:e,dim:"string"==typeof o?o:o.id,min:a(n,r),max:i(n,r),priority:0,flags:{},owners:[],ownerNames:[]}
return s.data.list.push(t),u(),{ok:!0,region:t}}export function redefineRegion(e,o,n,r){const t=getRegion(e)
return t?(t.dim="string"==typeof o?o:o.id,t.min=a(n,r),t.max=i(n,r),u(),{ok:!0,region:t}):{ok:!1,error:`No region named "${e}".`}}export function deleteRegion(e){const o=String(e).toLowerCase(),n=s.data.list,r=n.findIndex(e=>e.name.toLowerCase()===o)
return!(r<0||(n.splice(r,1),u(),0))}export function setFlag(e,o,n){const r=getRegion(e)
return r?ALL_FLAGS.includes(o)?(void 0===n?delete r.flags[o]:r.flags[o]=n,u(),{ok:!0,region:r}):{ok:!1,error:`Unknown flag "${o}". Options: ${ALL_FLAGS.join(", ")}`}:{ok:!1,error:`No region named "${e}".`}}export function setPriority(e,o){const n=getRegion(e)
return n?(n.priority=Math.trunc(o)||0,u(),{ok:!0,region:n}):{ok:!1,error:`No region named "${e}".`}}export function addOwner(e,o,n){const r=getRegion(e)
return r?(r.owners.includes(o)||(r.owners.push(o),r.ownerNames.push(n),u()),{ok:!0,region:r}):{ok:!1,error:`No region named "${e}".`}}export function removeOwner(e,o){const n=getRegion(e)
if(!n)return{ok:!1,error:`No region named "${e}".`}
const r=n.owners.indexOf(o)
return r>=0&&(n.owners.splice(r,1),n.ownerNames.splice(r,1),u()),{ok:!0,region:n}}