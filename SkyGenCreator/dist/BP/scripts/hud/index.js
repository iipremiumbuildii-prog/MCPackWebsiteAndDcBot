import{command as e}from"../core/cmd.js"
import{registerModule as n}from"../core/modules.js"
import{DEFAULTS as o,settings as s,setSetting as r}from"../core/settings.js"
import{flow as t}from"../core/ui.js"
import{initHud as i,setRenderer as d,suspendHud as l}from"./hud.js"
import{alwaysShown as u,COND as c,parseLine as a,renderBoard as m,stripCodes as f}from"./render.js"
import{textPx as h}from"./font.js"
import{statLine as p}from"./presets.js"
import{fillKd as L,KD_WIDEST as O}from"./values.js"
import{initSidebar as S}from"./sidebar.js"
import{openHudAdmin as E}from"./admin.js"
import{openStatsAndTop as x}from"./stats.js"
export{l as suspendHud}
d(m)
export function renameDefaultServerOnce(){const e=s()
if(!0===e.serverRenamedOnce)return!1
const n="§l§bSKY§fGEN"===e.serverName
return n&&r("serverName",o.serverName),r("serverRenamedOnce",!0),n}const I=/\{onlinelist(?::[^{}]*)?\}/g
export function removeOnlineNamesOnce(){const e=s()
if(!0===e.hudOnlineNamesRemoved)return!1
const n=e.hudLines.some(e=>e.match(I))
return n&&r("hudLines",function(e){let n=e.some(e=>e.includes("{online}"))
const o=[]
for(const s of e){if(!s.match(I)){o.push(s)
continue}const e=s.replace(I,"").trimEnd(),r=a(e)
if(e.includes("{online}"))o.push(e)
else{if(n&&!r.keys.length&&!f(r.text).trim())continue
{let e=!0
o.push(s.replace(I,()=>e?(e=!1,"{online}"):"").trimEnd()),n=!0}}}return o}(e.hudLines)),r("hudOnlineNamesRemoved",!0),n}export const QUEST_LINE="{?}§6Quests: §f{quests}"
export function addQuestLineOnce(){const e=s()
if(!0===e.hudQuestLineAdded)return!1
let n=!1
if(!e.hudLines.some(e=>e.includes("{quests}"))){const o=[...e.hudLines],s=o.findIndex(e=>e.includes("{mined}")||e.includes("{gens}")),t=o.findIndex(e=>e.includes("{online}"))
s>=0?o.splice(s+1,0,QUEST_LINE):t>=0?o.splice(t,0,QUEST_LINE):o.push(QUEST_LINE),r("hudLines",o),n=!0}return r("hudQuestLineAdded",!0),n}export const KD_LINE=p(["kdshort"],"§6","§f")
const N=/\{(killsshort|deathsshort|kdshort)\}/,_=[{word:"Kills",from:"{kills}",short:"K",to:"{killsshort}"},{word:"Deaths",from:"{deaths}",short:"D",to:"{deathsshort}"},{word:"KD",from:"{kdr}",short:"KD",to:"{kdshort}"}]
export function mergeKdLinesOnce(){const e=s()
if(!0===e.hudKdLineMerged)return!1
const n=function(e){if(e.some(e=>N.test(e)))return
const n=e.map(a),o=n.map(e=>f(e.text).trim()),s=_.map(({word:e,from:n})=>o.flatMap((o,s)=>o===`${e}: ${n}`?[s]:[]))
if(s.some(e=>!e.length))return
const r=new Set(s.flat()),t=([...r].every(e=>n[e].cond)?c:"")+_.map((e,o)=>function(e,{word:n,from:o,short:s,to:r}){const t=new RegExp(`${[...n].join("(?:§.)*")}(?:§.)*:`)
return e.replace(t,s).replace(o,r).trim()}(n[s[o][0]].text,e)).join(" "),i=Math.max(0,...e.filter((e,n)=>!r.has(n)).map(e=>h(u(e)??"")))
if(h(L(a(t).text,O))>i)return
const d=Math.min(...r)
return e.flatMap((e,n)=>n===d?[t]:r.has(n)?[]:[e])}(e.hudLines)
return n&&r("hudLines",n),r("hudKdLineMerged",!0),void 0!==n}export const BOSS_LINE="{?}§6Quests: §f{quests} §6Boss: §f{bosskills}"
export const BOSS_WIDEST=Object.freeze({quests:"5/5",bosskills:"9999"})
export function bossLinePx(e){return h(a(e).text.replace(/\{(quests|bosskills)\}/g,(e,n)=>BOSS_WIDEST[n]))}export function addBossKillsOnce(){const e=s()
if(!0===e.hudBossKillsAdded)return!1
const n=e.hudLines,o=n.indexOf(QUEST_LINE)
let t=!1
if(o>=0&&!n.some(e=>e.includes("{bosskills}"))){const e=Math.max(0,...n.filter((e,n)=>n!==o).map(e=>h(u(e)??"")))
bossLinePx(BOSS_LINE)<=e&&(r("hudLines",n.map((e,n)=>n===o?BOSS_LINE:e)),t=!0)}return r("hudBossKillsAdded",!0),t}export const BOSS_KILLS_LINE="§6Boss Kills: §f{bosskills}"
export const PREVIOUS_DEFAULT=Object.freeze(["{server}","§7--------------------","§6IG: §f{player}","§6Rank: §f{rank}","§6Cash: §f{currency}{money}","§6Played: §f{playtime}","§6K §f{killsshort} §6D §f{deathsshort} §6KD §f{kdshort}","§6Mined: §f{mined} §6Gens: §f{gens}",BOSS_LINE,"§7--------------------","§6Online: §f{online}"])
function b(e,n,s){const r=[o.hudLabelColor,o.hudValueColor]
return e.map(e=>e.replaceAll(r[0],"\x01").replaceAll(r[1],"\x02").replaceAll("\x01",n).replaceAll("\x02",s))}export function slimBoardOnce(){const e=s()
if(!0===e.hudBoardSlimmed)return!1
const n=[[e.hudLabelColor,e.hudValueColor],[o.hudLabelColor,o.hudValueColor]].find(([n,o])=>{return s=e.hudLines,r=b(PREVIOUS_DEFAULT,n,o),s.length===r.length&&s.every((e,n)=>e===r[n])
var s,r})
return n&&r("hudLines",b(o.hudLines,n[0],n[1])),r("hudBoardSlimmed",!0),void 0!==n}export const JOIN_INFO_LINES=Object.freeze(["§6Friend §fPREMIUMSKYGEN","§6to join","§6DC Code: §fEZVQW59hgE"])
export function addJoinInfoOnce(){const e=s()
if(!0===e.hudJoinInfoAdded)return!1
const n=e.hudLines,o=!n.some(e=>e.includes("PREMIUMSKYGEN")||e.includes("EZVQW59hgE"))
return o&&r("hudLines",[...n,...JOIN_INFO_LINES]),r("hudJoinInfoAdded",!0),o}n({id:"hud",init(){removeOnlineNamesOnce(),addQuestLineOnce(),mergeKdLinesOnce(),addBossKillsOnce(),slimBoardOnce(),renameDefaultServerOnce(),addJoinInfoOnce(),i(),S()},adminMenu:{text:"Scoreboard Creator",icon:"textures/ui/icon_map",open:E},playerMenu:{text:"Stats & Top",icon:"textures/ui/icon_book_writable",open:x}}),e({name:"sbcreator",description:"Open the Scoreboard Creator",permission:"admin"},e=>t(e.player,e=>E(e,void 0)))
