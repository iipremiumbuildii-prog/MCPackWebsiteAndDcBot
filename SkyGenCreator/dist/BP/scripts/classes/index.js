import{world as e}from"@minecraft/server"
import{command as t}from"../core/cmd.js"
import{getPlayerData as s,setPlayerData as r}from"../core/db.js"
import{every as o,safe as i,warnThrottled as n}from"../core/events.js"
import{registerModule as a}from"../core/modules.js"
import{requireAdmin as c}from"../core/perm.js"
import{err as l,flow as m,menu as p,modal as f,ok as u}from"../core/ui.js"
import{parseAmount as d}from"../core/util.js"
import{addNameTagPart as h,applyPrefix as y}from"../eco/ranks.js"
import{holdsAdminRank as x}from"../social/chatranks.js"
import{isGod as b}from"../staff/control.js"
import"./reset.js"
import{initAbilities as g}from"./abilities.js"
import{classById as j}from"./data.js"
import{checkArmor as S,initGear as v}from"./gear.js"
import{checkHeld as T,giveShrineTool as w,initItems as $,weaponClassOf as _}from"./items.js"
import{ICON as k,openMyClass as C}from"./menu.js"
import{openPaidPricesAdmin as E}from"./prices.js"
import{initClassQuests as F}from"./quests.js"
import{initRelics as A}from"./relics.js"
import{classCfg as M,initShrines as P,listShrines as z,removeShrine as Y,setClassCfg as q}from"./shrines.js"
import{forgetPlayer as K,getClassId as X,getClassState as I,onClassChange as N,onClassEvent as D}from"./state.js"
import{setTesters as G}from"./testers.js"
import"./unlock_reward.js"
import{initClassZones as L,openClassZonesAdmin as R}from"./zones.js"
export const STAT_EFFECTS=["health_boost","resistance","strength","speed","haste","jump_boost","night_vision","fire_resistance","water_breathing"]
export const FX_KEY="clsFx"
export function syncStats(e){const t=function(e){const t=j(X(e)),s=new Map
for(const e of t?.stats??[]){const t=String(e.effect).replace(/^minecraft:/,"")
STAT_EFFECTS.includes(t)&&s.set(t,Math.max(0,Math.min(1,0|e.amplifier)))}return s}(e),o=s(e,FX_KEY),i=!!o&&"object"==typeof o,n=i?{...o}:function(e){const t=b(e),s={}
for(const r of STAT_EFFECTS){if(t&&("resistance"===r||"fire_resistance"===r))continue
const o=e.getEffect(r)
o&&o.duration>1e7&&o.amplifier<=1&&(s[r]=o.amplifier)}return s}(e)
let a=!i
for(const s of STAT_EFFECTS){const r=e.getEffect(s),o=t.get(s),i=!!r&&s in n&&n[s]===r.amplifier&&r.duration>1e6
if(void 0!==o){if(!i||r.amplifier!==o){if(i)e.removeEffect(s)
else if(r&&r.amplifier>o)continue
e.addEffect(s,2e7,{amplifier:o,showParticles:!1}),n[s]!==o&&(n[s]=o,a=!0)}}else i&&e.removeEffect(s),s in n&&(delete n[s],a=!0)}a&&r(e,FX_KEY,n)}function U(){for(const t of e.getAllPlayers())try{syncStats(t),T(t),S(t)}catch(e){n("classes.stats",e)}}export function classTag(e){const t=j(X(e))
return t?`${t.color}[${t.name}]§r `:void 0}export function titleTag(e){const t=I(e)
if(!t?.unlocked.title)return
const s=j(t.id),r=String(s.title??"").trim()
return r?`${s.color}[${r.charAt(0).toUpperCase()}${r.slice(1)}]§r `:void 0}h(e=>{const t=`${classTag(e)??""}${titleTag(e)??""}`
return t?{before:t}:void 0})
export function openClassAdmin(e,t){const s=()=>openClassAdmin(e,t),r=M()
return p(e,{title:"Classes",body:`§7Shrines placed: §f${z().length}\n§7Switch cost: §f${r.switchCost}\n§7Paid classes need the tag §fclasses:<id>§7 - give it with §f/classgive <player> <class>§7 (works from the console).`,buttons:[{text:"Shrines\n§8list, teleport, remove",icon:"textures/ui/world_glyph_color",run:()=>Z(e,s)},{text:"Class Zones\n§8members-only areas",icon:"textures/ui/worldsIcon",run:()=>R(e,s)},{text:"Settings\n§8cost, paid text",icon:"textures/ui/settings_glyph_color_2x",run:()=>async function(e,t){const s=M(),r=await f(e,{title:"Class Settings",fields:[{key:"cost",type:"text",label:"Cost to switch class (0 = free; joining the first class is always free)",value:String(s.switchCost)},{key:"paid",type:"text",label:"Text a paid class's shrine shows without the unlock ({class} = its name)",value:s.paidText},{key:"particles",type:"toggle",label:"Particles at shrines while players are near",value:s.particles}]})
if(!r)return t()
if(!c(e))return
const o=d(r.cost)
return!Number.isFinite(o)||o<0?l(e,`"${r.cost}" is not an amount.`):(q("switchCost",o),r.paid&&q("paidText",r.paid),q("particles",!!r.particles),u(e,"Class settings saved."),t())}(e,s)},{text:"Paid Class Prices\n§7real-money prices",icon:"textures/items/emerald",run:()=>E(e,s)},{text:"Get Shrine Tool",icon:"textures/ui/icon_recipe_equipment",run:()=>{if(c(e))return w(e),u(e,"Tap any block with the Shrine Tool to make it a class's Ancient Shrine."),s()}}],back:t})}function Z(t,s){const r=()=>Z(t,s),o=z()
return p(t,{title:"Ancient Shrines",body:o.length?"§7Every class shrine in the world.":"§7No shrines yet. Take the Shrine Tool and tap a block.",buttons:o.map(s=>{const o=j(s.id)
return{text:`${o.color}${o.name}\n§8${s.x} ${s.y} ${s.z}`,run:()=>function(t,s,r){const o=j(s.id)
return p(t,{title:`${o.name} Shrine`,body:`§7${s.block||"block"} at §f${s.x} ${s.y} ${s.z}§7 (${s.dim.replace("minecraft:","")})`,buttons:[{text:"Teleport there",run:()=>c(t)&&t.teleport({x:s.x+.5,y:s.y+1,z:s.z+.5},{dimension:e.getDimension(s.dim)})},{text:"§cRemove shrine",run:()=>{if(c(t))return Y(s)&&u(t,`The ${o.name} shrine was removed (the block stays).`),r()}}],back:r})}(t,s,r)}}),back:s})}t({name:"class",description:"Your class: level, abilities, quests and bounties"},e=>m(e.player,e=>C(e))),a({id:"classes",init:function(){G(x,_),$(),v(),P(),N((e,t,s)=>{t!==s&&(syncStats(e),y(e))}),D((e,t,s)=>{"unlock"===t&&"title"===s?.what&&y(e)}),e.afterEvents.playerLeave.subscribe(e=>K(e.playerId)),e.afterEvents.playerSpawn.subscribe(i("classes.spawn",e=>syncStats(e.player))),o(60,"classes.stats",U),g(),A(),F(),L()},adminMenu:{text:"Classes",icon:k,open:openClassAdmin},playerMenu:{text:"My Class",icon:k,group:"pvp",open:C},hud(e){const t=I(e)
return{class:t?j(t.id).name:"none",classlevel:t?t.level:"none"}}})
