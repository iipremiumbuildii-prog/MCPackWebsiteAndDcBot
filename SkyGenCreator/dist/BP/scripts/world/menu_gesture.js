import{ButtonState as e,InputButton as t,ItemLockMode as n,system as r,world as i}from"@minecraft/server"
import{getPlayerData as o,setPlayerData as s}from"../core/db.js"
import{safe as u}from"../core/events.js"
import{isAdmin as a}from"../core/perm.js"
import{flow as m,forgetForms as c,formBusy as f,info as l,tryOnce as p}from"../core/ui.js"
import{afterJoinCutscene as d,isWatching as y,onCutsceneEnd as g}from"../cinema/play.js"
import{openPlayerMenu as b}from"../menus.js"
import{inDuel as v}from"../pvp/duels.js"
import{inCombat as I}from"./combat.js"
const k="sg:menu",w="Double-tap sneak to open the SkyGen menu (or craft the menu item from 1 dirt)",S="menuHint",j="menuUnlocked",h=new Map,C=new Map
function M(e){const t=e.getComponent("minecraft:inventory")?.container
if(!t)return!1
for(let e=0;e<t.size;e++)if(t.getItem(e)?.typeId===k)return!0
return!1}function B(e,t){return f(e,20)||y(e)||t<(C.get(e.id)??0)}function E(e){if(!e.isValid||o(e,S,!1))return
s(e,S,!0)
const t=M(e)?" You carry the menu item, so double-tap is off until you store or drop it.":""
a(e)?e.onScreenDisplay.setActionBar(`§f${w}.${t}`):l(e,`§f${w}.§7${t}`)}i.afterEvents.playerButtonInput.subscribe(u("menu.gesture",function(n){if(n.button!==t.Sneak)return
const i=n.player,o=r.currentTick
let s=h.get(i.id)
if(n.newButtonState===e.Pressed)return B(i,o)?void h.delete(i.id):((!s||o-s.first>8)&&h.set(i.id,s={n:0,first:o}),void(s.down=o))
if(void 0===s?.down)return
const u=o-s.down
s.down=void 0,u>6?h.delete(i.id):++s.n<2||(h.delete(i.id),function(e,t){if(!e.isValid||B(e,t))return!1
if(e.isFlying||e.isGliding||e.isSwimming||e.isInWater)return!1
if(e.isClimbing||e.isSleeping||!e.isOnGround)return!1
if(e.getComponent("minecraft:riding"))return!1
const n=e.getComponent("minecraft:health")
return!(n&&n.currentValue<=0||I(e)||v(e)||M(e))}(i,o)&&(C.set(i.id,o+20),m(i,e=>p(e,b))))}),{buttons:[t.Sneak]}),i.afterEvents.playerPlaceBlock.subscribe(u("menu.gesture.place",e=>{h.delete(e.player.id)})),g(e=>C.set(e.playerId,Math.max(C.get(e.playerId)??0,r.currentTick+20))),i.afterEvents.playerSpawn.subscribe(u("menu.gesture.join",e=>{e.initialSpawn&&(function(e){if(o(e,j,!1))return
const t=e.getComponent("minecraft:inventory")?.container
if(t){for(let e=0;e<t.size;e++){const r=t.getSlot(e)
r.hasItem()&&r.typeId===k&&r.lockMode!==n.none&&(r.lockMode=n.none)}s(e,j,!0)}}(e.player),o(e.player,S,!1)||d(e.player,E))})),i.afterEvents.playerLeave.subscribe(u("menu.gesture.leave",e=>{h.delete(e.playerId),C.delete(e.playerId),c(e.playerId)}))
