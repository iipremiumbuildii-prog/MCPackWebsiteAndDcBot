import{world as e}from"@minecraft/server"
import{getPlayerData as t,setPlayerData as r}from"../core/db.js"
import{warnThrottled as n}from"../core/events.js"
import{inDuel as o}from"../pvp/duels.js"
import{MAX_PASS_HOURS as s,perkCfg as i,perkDef as a,roman as u}from"./catalog.js"
const f="perks",c=36e5,p=new Map
let l=()=>Date.now()
export function setPerkClock(e){l="function"==typeof e?e:()=>Date.now()}export function now(){return l()}function m(e){let r=p.get(e.id)
return r||(r=function(e){const t={l:{},p:{},off:{}}
if(!e||"object"!=typeof e)return t
for(const[r,n]of Object.entries(e.l??{})){const e=a(r),o=Math.floor(Number(n))
e&&Number.isFinite(o)&&o>0&&(t.l[r]=Math.min(e.max,o))}for(const[r,n]of Object.entries(e.p??{})){const e=a(r),o=Math.floor(Number(n?.l)),s=Number(n?.u)
e&&Number.isFinite(o)&&o>0&&Number.isFinite(s)&&(t.p[r]={l:Math.min(e.max,o),u:s})}for(const r of Object.keys(e.off??{}))a(r)&&(t.off[r]=1)
return t}(t(e,f,void 0)),p.set(e.id,r)),r}function h(e,t){p.set(e.id,t),r(e,f,t)}export function forgetPerkCache(e){p.delete(e)}export function wipePerks(e){p.delete(e.id),r(e,f,void 0)}e.afterEvents.playerLeave.subscribe(e=>p.delete(e.playerId))
export function ownedLevel(e,t){return m(e).l[t]??0}export function activePass(e,t){const r=m(e).p[t]
return r&&r.u>now()?r:void 0}export function passSecondsLeft(e){return e?Math.max(0,Math.ceil((e.u-now())/1e3)):0}export function perkLevel(e,t){const r=i(t)
return r?.enabled?Math.max(ownedLevel(e,t),activePass(e,t)?.l??0):0}export function isSwitchedOn(e,t){return!m(e).off[t]}export function activeLevel(e,t){try{return e?.isValid&&isSwitchedOn(e,t)?perkLevel(e,t):0}catch(e){return n(`perkshop.level.${t}`,e),0}}export function perkSummary(e){const t=m(e)
return{l:{...t.l},p:JSON.parse(JSON.stringify(t.p)),off:{...t.off}}}export function setOwnedLevel(e,t,r){const n=a(t)
if(!n)return!1
const o=m(e),s=Math.max(0,Math.min(n.max,Math.floor(Number(r))||0))
return s>0?o.l[t]=s:delete o.l[t],h(e,o),!0}export function grantLevel(e,t,r){return!(ownedLevel(e,t)>=r)&&setOwnedLevel(e,t,r)}export function addPass(e,t,r,n,o=!1){const i=a(t)
if(!i)return{ok:!1,reason:"There is no such perk."}
const f=Math.max(1,Math.min(i.max,Math.floor(Number(r))||1)),p=Math.floor(Number(n))
if(!Number.isFinite(p)||p<1)return{ok:!1,reason:"A pass lasts at least one hour."}
const l=m(e),d=now(),x=l.p[t]&&l.p[t].u>d?l.p[t]:void 0
if(x&&x.l!==f&&!o)return{ok:!1,reason:`You already have a Level ${u(x.l)} pass running. Let it run out first.`}
const v=(x?x.u:d)+p*c
return v-d>s*c?{ok:!1,reason:`A pass can run for at most ${s/24} days at a time.`}:(l.p[t]={l:Math.max(f,x?.l??0),u:v},h(e,l),{ok:!0,until:v})}export function topUpPass(e,t,r,n){const o=a(t)
if(!o)return{ok:!1,reason:"There is no such perk."}
const i=Math.floor(Number(n))
if(!Number.isFinite(i)||i<1)return{ok:!1,reason:"A pass lasts at least one hour."}
const u=Math.max(1,Math.min(o.max,Math.floor(Number(r))||1)),f=m(e),p=now(),l=f.p[t]&&f.p[t].u>p?f.p[t]:void 0,d=l?l.u:p,x=Math.max(d,Math.min(d+i*c,p+s*c))
return f.p[t]={l:Math.max(u,l?.l??0),u:x},h(e,f),{ok:!0,until:x,cut:x<d+i*c}}export function setPass(e,t,r,n){const o=a(t)
if(!o)return!1
const i=m(e),u=Number(n)
return!Number.isFinite(u)||u<=0?delete i.p[t]:i.p[t]={l:Math.max(1,Math.min(o.max,Math.floor(Number(r))||1)),u:now()+Math.min(s,u)*c},h(e,i),!0}export function setSwitchedOn(e,t,r){if(!a(t))return!1
const n=m(e)
return r?delete n.off[t]:n.off[t]=1,h(e,n),!0}export function expirePasses(e){const t=m(e),r=now(),n=Object.keys(t.p).filter(e=>t.p[e].u<=r)
if(!n.length)return[]
for(const e of n)delete t.p[e]
return h(e,t),n}export function keepsInventory(e){try{return!(!e||"minecraft:player"!==e.typeId)&&!o(e)&&activeLevel(e,"keepinv")>0}catch(e){return n("perkshop.keepsInventory",e),!1}}