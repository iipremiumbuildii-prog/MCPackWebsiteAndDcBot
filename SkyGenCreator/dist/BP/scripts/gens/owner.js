import{system as e,world as t}from"@minecraft/server"
import{warnThrottled as r}from"../core/events.js"
import{err as n}from"../core/ui.js"
import{suspendHud as o}from"../hud/hud.js"
import{getKnown as i}from"../staff/players.js"
import{eggOwnerOf as s}from"./eggs.js"
import{ownerNameOf as c}from"./storage.js"
const g=new Map,a=new Map
function f(e,t){return a.get(e)?.get(t)}function l(e,t,r){let n=a.get(e)
n||a.set(e,n=new Map),n.delete(t),n.set(t,r),n.size>32&&n.delete(n.keys().next().value)}export function genOwnerName(e){if(!e?.o)return
if(e.n)return e.n
const n=c(e.o)
if(n)return n
try{const t=i(e.o)?.n
if(t)return t}catch(e){r("gens.owner.known",e)}return t.getAllPlayers().find(t=>t.id===e.o)?.name}const u=(e,t="§c")=>`${t}This gen belongs to §f${e??"another player"}${t}.`
function d(e,t){o(e,40),e.onScreenDisplay.setActionBar(t)}export function tellOwner(t,o,i="refused"){if(!o?.o||o.o===t.id)return!1
const s=e.currentTick
if(s-(g.get(t.id)??-1e9)<40)return!1
const c=`gen:${o.o}`,a=f(t.id,c),p=void 0===a||s-a>=1200
if(!p&&"refused"!==i)return!1
g.set(t.id,s),p&&l(t.id,c,s)
const m={o:o.o,n:o.n}
return e.run(()=>{if(!t.isValid)return
const e=genOwnerName(m)
try{d(t,u(e,"refused"===i?"§c":"§7")),p&&"refused"===i&&n(t,`This gen belongs to §f${e??"another player"}§c.`)}catch(e){r("gens.owner.tell",e)}}),!0}export function tellPickedUp(t,n){const o=e.currentTick
g.set(t.id,o),n&&l(t.id,`egg:${n}`,o)
try{d(t,`§eThis gen belonged to §f${n??"another player"}§e.`)}catch(e){r("gens.owner.pickup",e)}}export function tellEggOwner(t,r){if(!r||r===t.name)return!1
const o=e.currentTick
if(o-(g.get(t.id)??-1e9)<40)return!1
const i=f(t.id,`egg:${r}`)
return!(void 0!==i&&o-i<6e3||(l(t.id,`egg:${r}`,o),g.set(t.id,o),d(t,u(r)),n(t,`This gen egg belongs to §f${r}§c.`),0))}t.afterEvents.playerInventoryItemChange.subscribe(e=>{try{const t=s(e.itemStack)
t&&e.player?.isValid&&tellEggOwner(e.player,t)}catch(e){r("gens.owner.egg",e)}}),t.afterEvents.playerLeave.subscribe(e=>{g.delete(e.playerId),a.delete(e.playerId)})
