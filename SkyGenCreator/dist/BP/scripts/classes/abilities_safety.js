import{GameMode as t}from"@minecraft/server"
import{isAdmin as r}from"../core/perm.js"
import{plotKeyOf as e}from"../plots/keys.js"
import{cfg as n,isTrusted as o,slotOf as i}from"../plots/plots.js"
import{inDuel as s}from"../pvp/duels.js"
import{sameTeam as c}from"../social/teams.js"
import{isVanished as f}from"../staff/config.js"
import{isFrozen as u}from"../staff/control.js"
import{regionFlag as a}from"../world/regions.js"
import{isTester as p}from"./testers.js"
export const SUMMON_TAG="sg_cls_wolf"
export const PROJ_TAG="sg_cls_proj"
export const OWNER_PROP="sg:cls_owner"
export const HARMFUL=new Set(["slowness","weakness","poison","blindness","levitation","wither"])
const m=new Set([...HARMFUL,"instant_damage","fatal_poison","hunger","nausea","mining_fatigue","darkness","bad_omen","raid_omen","trial_omen","infested","oozing","weaving","wind_charged"])
export function effectName(t){if("string"!=typeof t)return""
const r=t.trim().toLowerCase().replace(/^minecraft:/,"")
return/^[a-z_]+$/.test(r)?r:""}export function isHarmfulEffect(t){return HARMFUL.has(effectName(t))}export function isFriendlyEffect(t){const r=effectName(t)
return!!r&&!m.has(r)}function d(t){try{return t.getGameMode()}catch{return}}export function castBlocked(r){if(!r?.isValid)return"You are not here."
if(d(r)===t.Spectator)return"No abilities in spectator."
if(u(r.id))return"You are frozen by staff."
const e=function(t){try{return t.getComponent("minecraft:health")?.currentValue}catch{return}}(r)
return void 0!==e&&e<=0?"You are dead.":void 0}function l(t,r){try{return t.hasTag(r)}catch{return!1}}export function isOurSummon(t){return!!t&&l(t,SUMMON_TAG)}export function isOurProjectile(t){return!!t&&(isAbilityShot(t)||l(t,PROJ_TAG))}const h=new Map
function y(t){if("string"==typeof t)return t
try{return t?.id}catch{return}}export function recordShot(t,r,e){h.set(t.id,{entity:t,ownerId:r,until:e})}export function shotOf(t){const r=y(t)
return void 0===r?void 0:h.get(r)}export function isAbilityShot(t){return void 0!==shotOf(t)}export function shotOwnerOf(t){return shotOf(t)?.ownerId}export function forgetShot(t){h.delete(y(t))}export function shotEntries(){return[...h]}const g=new Map
export function rememberOwner(t,r){g.set(t.id,{entity:t,ownerId:r})}export function forgetOwner(t){try{if(t)g.delete(t.id)
else for(const[t,r]of g)r.entity.isValid||g.delete(t)}catch{}}export function ownerIdOf(t){const r=shotOwnerOf(t)
if(void 0!==r)return r
try{const r=t?.getDynamicProperty(OWNER_PROP)
if("string"==typeof r)return r}catch{}try{return g.get(t?.id)?.ownerId}catch{return}}export function seesErrors(t){try{return p(t)||r(t)}catch{return!1}}export function errorText(t,r=60){const e=`${"string"==typeof t?.name&&"Error"!==t.name?`${t.name}: `:""}${String(t?.message??t??"").replace(/§./g,"").replace(/\s+/g," ").trim()}`||"unknown error"
return e.length>r?`${e.slice(0,r-3)}...`:e}export function withReason(t,r,e){return e&&seesErrors(t)?`${r} §7(${errorText(e)})`:r}export function isHostile(t){try{return!!t.getComponent("minecraft:type_family")?.hasTypeFamily("monster")}catch{return!1}}function x(t){try{return!1===a(t.dimension,t.location,"pvp")}catch{return!1}}export function pvpAllowed(t,r){const e=s(t),n=s(r)
return e||n?e&&n:!x(t)&&!x(r)}function w(t){return"minecraft:player"===t?.typeId}export function canHarm(r,e){if(!r||!e?.isValid)return!1
if(e.id===r.id)return!1
if(w(e)){const n=d(e)
return n!==t.Creative&&n!==t.Spectator&&!f(e)&&!u(e.id)&&!c(r,e)&&pvpAllowed(r,e)}return!isOurSummon(e)&&isHostile(e)}export function isAlly(r,s){return!!(r&&w(s)&&s.isValid)&&(s.id===r.id||d(s)!==t.Spectator&&!f(s)&&(c(r,s)||function(t,r){try{if(!1===n().enabled)return!1
const s=i(e(t.id))
return!!s&&o(s,r.id)}catch{return!1}}(r,s)))}