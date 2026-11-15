import{system as e,world as t}from"@minecraft/server"
import{every as i,safe as n,warnThrottled as o}from"../core/events.js"
import{suspendHud as r}from"../hud/hud.js"
import{initPassives as s}from"./abilities_passive.js"
import{runSteps as c,startLinger as a}from"./abilities_prims.js"
import{castBlocked as l,seesErrors as f}from"./abilities_safety.js"
import{initSummons as d}from"./abilities_summons.js"
import{classById as u}from"./data.js"
import{gearSpellPiece as p,isGearWeapon as m,rungReached as y,unlockText as b}from"./gear_pieces.js"
import{activeAbilities as k,emitClassEvent as g,getClassId as v,getClassState as w}from"./state.js"
import{testerClassOf as h}from"./testers.js"
export const SIGIL_ID="sg:class_sigil"
const I=new Set(["minecraft:bow","minecraft:crossbow","minecraft:trident"]),x=new Map,$=new Map,j=new Map
function S(e,t){try{r(e,40),e.onScreenDisplay.setActionBar(t)}catch(e){o("classes.ability.bar",e)}}function A(t,i){const n=e.currentTick
n-($.get(t.id)??-1e3)<10||($.set(t.id,n),S(t,i))}export function cooldownOf(e){const t=Number(e?.cooldown)
return Number.isFinite(t)?Math.min(600,Math.max(1,Math.round(t))):20}export function cooldownLeft(t,i){const n=(j.get(t.id)?.get(i)?.until??0)-e.currentTick
return n>0?Math.ceil(n/20):0}export function clearCooldowns(e){void 0===e?j.clear():j.delete(e)}function M(){const i=e.currentTick
for(const e of t.getAllPlayers()){const t=j.get(e.id)
if(!t)continue
const n=[]
for(const[e,o]of t)o.until>i||(t.delete(e),n.push(`§a${o.name} ready`))
t.size||j.delete(e.id),n.length&&S(e,n.join(" §8| "))}}export function isCastingItem(e,t){if(!t)return!1
const i=v(e)
if(!i)return!1
if(t===SIGIL_ID)return!0
const n=u(i),o=n?.weapon
return t===o?.id?!I.has(o.base):m(n,t)}export function testActives(e,t){const i=h(e,t,v(e)),n=i?u(i):void 0
if(!n||t===n.weapon?.id&&I.has(n.weapon.base))return
const o=(n.abilities??[]).filter(e=>"active"===e.kind)
return o.length?o:void 0}export function itemSpell(e,t,i=!1){if(!t)return
const n=v(e),o=i?h(e,t,n):n,r=o?p(u(o),t):void 0
return r?i||y(r.at,w(e))?{spell:r.spell}:{spell:r.spell,locked:b(r.at)}:void 0}export function useAbility(t,i,n=void 0,r=void 0){const s=l(t)
if(s)return A(t,`§c${s}`),{ok:!1,reason:"blocked"}
const d=n??k(t)??[],p=0===i?itemSpell(t,r,!!n):void 0
if(p?.locked)return A(t,`§7${p.spell.name??p.spell.id} unlocks §f${p.locked}`),{ok:!1,reason:"locked"}
const m=p?.spell??d[i]
if(!m)return 1===i&&d.length&&A(t,"§7Ability 2 unlocks after §fAct I"),{ok:!1,reason:1===i&&d.length?"locked":"none"}
const y=m.name??m.id,b=cooldownLeft(t,m.id)
if(b>0)return A(t,`§c${y} §f${b}s`),{ok:!1,reason:"cooldown",left:b}
const w=c(t,m.steps)
if(!w.ok)return A(t,`§c${y}: §7${w.reason}`),{ok:!1,reason:w.reason}
!function(e,t){const i=e.location,n={x:i.x,y:i.y+1,z:i.z}
if("string"==typeof t?.particle)try{e.dimension.spawnParticle(t.particle,n)}catch(e){o("classes.ability.particle",e)}if("string"==typeof t?.sound)try{e.dimension.playSound(t.sound,n)}catch(e){o("classes.ability.sound",e)}}(t,m.fx),function(t){const i=u(v(t)),n=i?.paid?i.cosmetic?.particle:void 0
if("string"!=typeof n)return
const r=()=>{const e=t.location
t.dimension.spawnParticle(n,{x:e.x,y:e.y+.3,z:e.z})}
try{r()}catch(e){return o("classes.ability.trail",e)}if(!i.cosmetic.trail)return
let s=10
const c=e.runInterval(()=>{try{if(!t.isValid||--s<0)return e.clearRun(c)
r()}catch(t){e.clearRun(c),o("classes.ability.trail",t)}},2)}(t),p&&m.linger&&a(t,m.linger),function(t,i){let n=j.get(t.id)
n||j.set(t.id,n=new Map),n.set(i.id,{until:e.currentTick+20*cooldownOf(i),name:i.name??i.id})}(t,m),$.set(t.id,e.currentTick)
const h=w.note&&f(t)?` §7| ${w.note}`:""
return S(t,`§e${y} §f${cooldownOf(m)}s${h}`),n||g(t,"ability",{id:m.id}),{ok:!0,id:m.id}}function _(t,i){if("minecraft:player"!==t?.typeId)return
const n=isCastingItem(t,i),o=n?void 0:testActives(t,i)
if(!n&&!o)return
const r=e.currentTick
r-(x.get(t.id)??-1e3)<10||(x.set(t.id,r),useAbility(t,t.isSneaking?1:0,o,i))}let T=!1
export function initAbilities(){T||(T=!0,t.afterEvents.itemUse.subscribe(n("classes.ability.use",e=>_(e.source,e.itemStack?.typeId))),t.afterEvents.playerInteractWithBlock.subscribe(n("classes.ability.useOn",e=>{e.isFirstEvent&&_(e.player,(e.beforeItemStack??e.itemStack)?.typeId)})),t.afterEvents.playerLeave.subscribe(t=>{x.delete(t.playerId),$.delete(t.playerId)
const i=j.get(t.playerId)
if(i)for(const[t,n]of i)n.until<=e.currentTick&&i.delete(t)
i&&!i.size&&j.delete(t.playerId)}),i(10,"classes.ability.ready",M),s(),d())}