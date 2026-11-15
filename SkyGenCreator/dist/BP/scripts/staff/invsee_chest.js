import{GameMode as e,system as t,world as n}from"@minecraft/server"
import{safe as i,warnThrottled as o}from"../core/events.js"
import{isAdmin as r}from"../core/perm.js"
import{ok as s}from"../core/ui.js"
import{DIM_IDS as a}from"../core/util.js"
import{onlineById as c}from"./config.js"
import{isInvseeItem as d,UI_ITEM_IDS as f,VIEW_TAG as m,VIEW_TYPE as l}from"./invsee_ids.js"
import{cleanDrop as u,stripCopies as p}from"./invsee_marks.js"
import{enderOf as v,PAGES as y,removeDroppedUi as g,removeIfUiDrop as h,stripUi as w,VIEW_SIZE as I}from"./invsee_slots.js"
import{paint as S,sync as b,viewContainer as x}from"./invsee_sync.js"
import{protectionError as E}from"./players.js"
export const OPEN_WAIT=600
export const MAX_TICKS=12e3
export const MAX_DIST=6
export const SWEEP_EVERY=100
const k=new Map,V=new Map
export function sessionOf(e){return k.get(e)}function M(e){for(const t of k.values())if(t.targetId===e)return t}export function eyePoint(e){const t=e.getHeadLocation(),n=e.getViewDirection()
let i=1.6
try{const n=e.getBlockFromViewDirection({maxDistance:3})?.block
if(n){const e=n.location,o=Math.hypot(e.x+.5-t.x,e.y+.5-t.y,e.z+.5-t.z)
i=Math.min(i,Math.max(.35,o-1))}}catch{}return{x:t.x+n.x*i,y:t.y+n.y*i-.45,z:t.z+n.z*i}}function $(e){try{e.getComponent("minecraft:inventory")?.container?.clearAll()}catch(e){o("invsee.clear",e)}try{e.remove()}catch(e){o("invsee.remove",e)}}const z={far:()=>"Inventory view closed: you moved away from it.",target:e=>`Inventory view closed: ${e.targetName} left the game. Nothing was copied.`,dead:()=>"Inventory view closed: you died.",unopened:e=>`Inventory view timed out - /invsee ${e.targetName} to try again.`,timeout:()=>"Inventory view closed after 10 minutes.",gone:()=>"Inventory view closed (the viewer was removed).",intruder:()=>"Inventory view closed: someone else tried to open it."}
function T(e){w(e),p(e)}export function endSession(e,n){if(k.get(e.adminId)!==e)return
k.delete(e.adminId),V.delete(e.viewId)
const r=e.admin?.isValid?e.admin:void 0,s=e.target?.isValid?e.target:void 0
if(x(e))try{b(e,r,s)}catch(e){o("invsee.final",e)}if(e.snap=void 0,e.view?.isValid){const t=e.view.dimension,n={...e.view.location}
$(e.view),g(t,n)}if(!r)return
T(r),t.runTimeout(i("invsee.strip",()=>r.isValid&&T(r)),2)
const a=z[n]?.(e)
a&&r.sendMessage(`§8[§cStaff§8]§r §7${a}`)}function j(e){try{e.admin.onScreenDisplay.setActionBar(`§eRight-click / tap Open right in front of you: §f${e.targetName}§e's inventory`)}catch{}}function C(e){const n=e.admin?.isValid?e.admin:void 0,i=e.target?.isValid?e.target:void 0,r=e.view?.isValid?e.view:void 0
if(!r)return endSession(e,"gone")
if(!n)return endSession(e,"admin")
if(!i)return endSession(e,"target")
if(function(e){try{return(e.getComponent("minecraft:health")?.currentValue??1)<=0}catch{return!1}}(n))return endSession(e,"dead")
if(n.dimension.id!==r.dimension.id)return endSession(e,"far")
const s=t.currentTick-e.started
if(!e.opened&&s>600)return endSession(e,"unopened")
if(s>12e3)return endSession(e,"timeout")
e.opened||function(e,t){const n=eyePoint(t),i=e.point
if(!(i&&Math.abs(i.x-n.x)+Math.abs(i.y-n.y)+Math.abs(i.z-n.z)<.05)){e.point=n
try{e.view.teleport(n,{dimension:t.dimension})}catch(e){o("invsee.follow",e)}}}(e,n)
const a=n.location,c=r.location
if(Math.hypot(a.x-c.x,a.y-c.y,a.z-c.z)>6)return endSession(e,"far")
const d=b(e,n,i)
if(!d)return endSession(e,"gone")
if((d.log.length||d.actions.length)&&(e.opened=!0),e.opened||s%20!=0||j(e),d.actions.some(e=>"close"===e.action))return endSession(e,"closed")
const f=d.actions.find(e=>"page"===e.action)?.to
f&&y[f]&&(e.page=f,S(e))}function A(){if(k.size)for(const e of[...k.values()])try{C(e)}catch(e){o("invsee.tick",e)}}export function sweepViewers(){let e=0
for(const t of a){let i=[]
try{i=n.getDimension(t).getEntities({type:l})}catch{continue}for(const t of i)V.has(t.id)||($(t),e++)}return e}export function openInvseeChest(n,i){if(!r(n))return"Only an admin can open a player's inventory as a chest."
const a=i?.id?c(i.id):void 0
if(!a)return`${i?.name??"That player"} is offline. Inventories can only be read while the player is online.`
const d=E(n,a)
if(d)return d
if(n.getGameMode()===e.Spectator)return`Spectators cannot open a chest. Stop spectating, or use /invsee ${a.name} list.`
const f=M(a.id)
if(f&&f.adminId!==n.id)return`${f.adminName} is already looking at ${a.name}'s inventory.`
const u=k.get(n.id)
u&&endSession(u,"replaced")
const p=eyePoint(n)
let y
try{y=n.dimension.spawnEntity(l,p),y.addTag(m),function(e){try{e.addEffect("invisibility",12800,{amplifier:0,showParticles:!1})}catch(e){o("invsee.hide",e)}}(y)}catch(e){return o("invsee.spawn",e),y?.isValid&&$(y),`The chest could not be placed here - try /invsee ${a.name} list.`}const g={adminId:n.id,adminName:n.name,admin:n,targetId:a.id,targetName:a.name,target:a,view:y,viewId:y.id,page:"inv1",last:[],hasEnder:!!v(a),opened:!1,started:t.currentTick,point:p,took:0,put:0}
return k.set(n.id,g),V.set(y.id,g),S(g),j(g),s(n,`${a.name}'s inventory is right in front of you: right-click it (or tap Open) within 30 s, then take and put items like in any chest. /invsee ${a.name} list shows the old list.`),""}function N(e){if(e.target?.typeId!==l)return
const t=V.get(e.target.id)
t&&t.adminId===e.player?.id||(e.cancel=!0)}const _=(e,t)=>!!e?.entity&&e.entity.id!==t.adminId
function P(e){const t=e.entity
if(t?.typeId!==l)return
const n=V.get(t.id)
return n?_(e.openSource,n)?endSession(n,"intruder"):void(n.opened=!0):$(t)}function D(e){const t=e.entity
if(t?.typeId!==l)return
const n=V.get(t.id)
n&&!_(e.closeSource,n)&&endSession(n,"closed")}function O(e){const t=e.removedEntity
if(t?.typeId!==l)return
const n=V.get(t.id),i=n&&x(n)
i&&(n.snap=Array.from({length:I},(e,t)=>i.getItem(t)?.clone()))}const R=e=>{try{return!!e&&1===e.maxAmount}catch{return!1}}
function W(e){if(!k.size||!R(e.itemStack)&&!R(e.beforeItemStack))return
const n=M(e.player?.id)
if(!n)return
const i="Inventory"===e.inventoryType&&e.slot<27?[e.slot,e.slot+9]:[e.slot],o=t.currentTick-2
if(!i.some(e=>(n.wrote?.get(e)??-1)>=o)){n.dirty??=new Set
for(const e of i)n.dirty.add(`inv${e}`)
n.dirty.add("equip")}}let B=!1
export function initInvseeChest(){B||(B=!0,n.beforeEvents.playerInteractWithEntity.subscribe(i("invsee.interact",N)),n.afterEvents.entityContainerOpened.subscribe(i("invsee.opened",P)),n.afterEvents.entityContainerClosed.subscribe(i("invsee.closed",D)),n.afterEvents.playerInventoryItemChange.subscribe(i("invsee.stray",e=>{d(e.itemStack)&&w(e.player)}),{includeItems:[...f]}),n.afterEvents.entitySpawn.subscribe(i("invsee.dropped",e=>h(e.entity)||u(e.entity))),n.beforeEvents.entityRemove.subscribe(i("invsee.removing",O)),n.afterEvents.playerSpawn.subscribe(i("invsee.unmark",e=>p(e.player))),n.afterEvents.playerInventoryItemChange.subscribe(i("invsee.target",W)),t.runInterval(i("invsee.tick",A),1),t.runInterval(i("invsee.sweep",sweepViewers),100),t.run(i("invsee.sweep0",()=>{sweepViewers()
for(const e of n.getAllPlayers())p(e)})))}