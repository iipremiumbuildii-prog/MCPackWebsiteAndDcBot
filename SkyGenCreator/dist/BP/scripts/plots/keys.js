import{world as e}from"@minecraft/server"
import{getTeamById as r,teamIdOf as t}from"../social/teams.js"
import{cfg as n,slotOf as o,syncPvp as i,syncRegionOwners as s,touch as m}from"./plots.js"
import{ensureManifest as a,flushSaves as f,manifestOf as u}from"./saves.js"
export const TEAM_PREFIX="team:"
export const EXTRA_PREFIX="xtra:"
export function isTeamKey(e){return"string"==typeof e&&e.startsWith("team:")}export function isExtraKey(e){return"string"==typeof e&&e.startsWith("xtra:")}export function teamKey(e){return"team:"+e}export function teamIdOfKey(e){return isTeamKey(e)||isExtraKey(e)?e.slice(5):void 0}export function plotKeyOf(e){const r=t(e)
return r?teamKey(r):e}export function teamOfKey(e){return isTeamKey(e)?r(teamIdOfKey(e)):void 0}export function membersOf(e){if(!e)return[]
if(isTeamKey(e))return teamOfKey(e)?.members??[]
if(isExtraKey(e)){const r=u(e)
return r?.heir?[{id:r.heir,name:r.heirName}]:[]}return[{id:e,name:u(e)?.name}]}export function isMember(e,r){return membersOf(r).some(r=>r.id===e)}export function ownerIdOf(e){return isTeamKey(e)?teamOfKey(e)?.ownerId:isExtraKey(e)?u(e)?.heir:e}export function isPlotOwner(e,r){return!!r&&!!e&&ownerIdOf(r)===e}export function ownerNameOf(r){const t=ownerIdOf(r),n=e.getAllPlayers().find(e=>e.id===t)
return n?.name??membersOf(r).find(e=>e.id===t)?.name??"the owner"}export function displayName(r,t){if(isTeamKey(r))return teamOfKey(r)?.name??u(r)?.name??t??"?"
if(isExtraKey(r))return u(r)?.name??t??"?"
const n=e.getAllPlayers().find(e=>e.id===r)
return n?.name??u(r)?.name??t??"?"}export function holderOnline(r,t){return!!r&&e.getAllPlayers().some(e=>e.id!==t&&plotKeyOf(e.id)===r)}export function recordTeam(e){const r=teamOfKey(e),t=u(e)
if(!r||!t)return
const n=r.members.find(e=>e.id===r.ownerId),o={id:r.id,name:r.name,ownerId:r.ownerId,ownerName:n?.name}
JSON.stringify(t.team)===JSON.stringify(o)&&t.name===r.name||(t.team=o,t.name=r.name,f())}export function rulesOf(e){const r=u(e)?.rules??{}
return{visitors:!0,noPvp:closedUntilOf(e)>Date.now(),shareGens:r.shareGens??!0}}function d(e,r){const t={...u(e)?.rules,...rulesOf(e),...r}
return delete t.noPvp,t}export const SETTABLE_RULES=["shareGens"]
export function setRule(e,r,t){if(!SETTABLE_RULES.includes(r))return!1
a(e,displayName(e)).rules=d(e,{[r]:!!t}),f()
const n=o(e)
return n&&(s(n),m()),!0}export function closedUntilOf(e){const r=u(e)?.rules?.closedUntil
return"number"==typeof r&&Number.isFinite(r)?r:0}export function setClosedUntil(e,r){a(e,displayName(e)).rules=d(e,{closedUntil:Math.max(0,Math.floor(Number(r)||0))}),f()
const t=o(e)
t&&i(t)}export function visitsOpen(e){return!1!==n().visitsEnabled&&!!e?.ownerId&&rulesOf(e.ownerId).visitors}export function roleOn(e,r){return e?.ownerId?isMember(r,e.ownerId)?"member":(e.trusted??[]).some(e=>e.id===r)?"trusted":"visitor":"none"}