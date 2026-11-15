import{system as t,world as e}from"@minecraft/server"
import{warnThrottled as r}from"../core/events.js"
import{platformIconsOn as o,shownPlatformIcon as n}from"../core/platform.js"
import{setSetting as s}from"../core/settings.js"
import{addNameTagPart as c,applyPrefix as i,chatNameParts as a}from"../eco/ranks.js"
import{isVanished as f}from"../staff/config.js"
import{cleanChatText as m,formatChatLine as u,plainChatLine as l,VANISH_HOLD_NOTE as p,vanishCheck as d}from"./chat_format.js"
const g=new Map
let v,h=!1
c(t=>{const e=n(t)
return e?{below:`§f${e}`}:void 0})
export function setPlatformIcons(t){s("platformIcons",!!t)
for(const t of e.getAllPlayers())f(t)||i(t)
return o()}export function chatTagsActive(){return h}export function initChat(){const t=e.beforeEvents.chatSend
return!t||h?h:(t.subscribe(b),e.afterEvents.playerLeave.subscribe(t=>g.delete(t.playerId)),h=!0,!0)}export function setChatGuard(t){v=t}function b(o){const s=v?.(o)
if(!0===s)return void(o.cancel=!0)
if(o.targets)return
const c=o.sender,i=c.name,h="string"==typeof s?s:o.message
o.cancel=!0,t.run(()=>function(o,s,c){const i=m(c)
if(!i)return
let v
try{if(o.isValid&&f(o)&&"hold"===d(g,o.id,i,t.currentTick))return void o.sendMessage(p)
v=o.isValid?u({...a(o),icon:n(o)},i):l(s,i)}catch(t){r("social.chat",t),v=l(s,i)}e.sendMessage(v)}(c,i,h))}