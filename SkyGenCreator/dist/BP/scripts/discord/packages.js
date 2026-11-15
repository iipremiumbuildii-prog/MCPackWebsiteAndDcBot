import{Store as e}from"../core/db.js"
import{describeReward as r,giveReward as t}from"../core/rewards.js"
import{buildItem as o}from"../world/kits.js"
import{findChatRank as a,listChatRanks as n,rankDisplay as s}from"../social/chatranks.js"
import{sendEvent as i}from"./bridge.js"
import{giveRankTo as c,giveStackKept as d}from"./give.js"
import{asciiJson as p}from"./frames.js"
import{cap as u,plain as k}from"./protocol.js"
export const MAX_PACKAGES=50
export const PACKAGE_NAME_MAX=32
export const PACKAGE_ABOUT_MAX=100
const f=new e("discord_packages",()=>({list:[]}))
function m(){return f.data.list??=[]}function g(e){return JSON.parse(JSON.stringify(e))}export function listPackages(){return m().map(g)}export function getPackage(e){const r=m().find(r=>r.id===e)
return r?g(r):void 0}export function findPackage(e){const r=k(e).toLowerCase(),t=m().find(e=>e.id===r)??m().find(e=>k(e.name).toLowerCase()===r)
return t?g(t):void 0}function l(e){const r=k(e).toLowerCase().replace(/[^a-z0-9]+/g,"_").replace(/^_+|_+$/g,"").slice(0,21)||"package"
let t=r
for(let e=2;m().some(e=>e.id===t);e++)t=`${r}_${e}`
return t}export function checkName(e,r){const t=k(e)
return t?t.length>32?{ok:!1,error:"A name is at most 32 characters."}:m().some(e=>e.id!==r&&k(e.name).toLowerCase()===t.toLowerCase())?{ok:!1,error:`There is already a package called "${t}".`}:{ok:!0,value:t}:{ok:!1,error:"Give the package a name."}}export function createPackage(e,r){if(m().length>=50)return{ok:!1,error:"There can be at most 50 packages."}
const t=checkName(e)
if(!t.ok)return t
const o={id:l(t.value),name:t.value,about:u(k(r),100),rewards:[],ranks:[]}
return m().push(o),h(),{ok:!0,pkg:g(o)}}export function installPackages(e){const r=[],t=[]
for(const o of e??[]){const e=String(o?.id??""),a=checkName(o?.name)
let n
if(!/^[a-z0-9_]+$/.test(e)||e.length>24?n=`"${e}" is not a package id`:m().some(r=>r.id===e)?n=`there is already a package with the id "${e}"`:a.ok?m().length>=50&&(n="there can be at most 50 packages"):n=a.error,n){t.push({id:e,error:n})
continue}const s=[...new Set((o.ranks??[]).filter(e=>"string"==typeof e))]
m().push({id:e,name:a.value,about:u(k(o.about??""),100),rewards:g(o.rewards??[]),ranks:s}),r.push(e)}return r.length&&h(),{added:r,skipped:t}}export function updatePackage(e,r){const t=m().find(r=>r.id===e)
if(!t)return{ok:!1,error:"That package no longer exists."}
if(void 0!==r.name){const o=checkName(r.name,e)
if(!o.ok)return o
t.name=o.value}return void 0!==r.about&&(t.about=u(k(r.about),100)),void 0!==r.rewards&&(t.rewards=g(r.rewards)),void 0!==r.ranks&&(t.ranks=[...new Set(r.ranks.filter(e=>"string"==typeof e))]),h(),{ok:!0,pkg:g(t)}}export function deletePackage(e){const r=m(),t=r.findIndex(r=>r.id===e)
return!(t<0||(r.splice(t,1),h(),0))}export function packageLines(e){const t=(e.rewards??[]).map(r)
for(const r of e.ranks??[]){const e=a(r)
t.push(e?`${s(e)} §7rank`:`§7(deleted rank "${r}")`)}return t}export function rankChoices(){return n()}export function snapshot(e){return{id:e.id,name:e.name,rewards:g(e.rewards??[]),ranks:[...e.ranks??[]]}}export function givePackageTo(e,a,n){const s=[]
let i=0,p=0
for(const n of a.rewards??[]){let a=!1
try{if("item"===n?.type){const r=o(n.item??{})
r&&(p+=d(e,r),a=!0)}else a=t(e,n)}catch{a=!1}a?i++:s.push(k(r(n)))}for(const r of a.ranks??[]){const t=c(e,r,n)
t.ok?i++:s.push(`rank ${r}: ${t.detail}`)}return{ok:i>0||!s.length,what:`the ${k(a.name)} package`,given:i,failed:s,dropped:p}}export function announcePackages(){let e=[]
for(const r of[100,40,0])if(e=m().map(e=>({id:e.id,name:k(e.name),about:r?u(k(e.about??""),r):""})),p(e).length<=15e3)break
return i("packages",{list:e}),e.length}function h(){f.save(),announcePackages()}