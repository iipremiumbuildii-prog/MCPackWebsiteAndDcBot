import{world as e}from"@minecraft/server"
import{isAdmin as t}from"../core/perm.js"
import{settings as r}from"../core/settings.js"
import{template as n}from"../core/util.js"
let o=()=>Date.now()
export function now(){return o()}export function setServerClock(e){o="function"==typeof e?e:()=>Date.now()}export function fill(t,o={}){const a={server:`${r().serverName}§r`,online:e.getAllPlayers().length,...o}
return n(String(t??"").replaceAll("\\n","\n"),a)}export function oneLine(e,t=256){return String(e??"").replace(/[\r\n\t]+/g," ").trim().slice(0,t)}export function tellAdmins(r){for(const n of e.getAllPlayers())t(n)&&n.sendMessage(r)}export function onlineById(t){return e.getAllPlayers().find(e=>e.id===t)}export function onlineByName(t){const r=String(t??"").toLowerCase()
return e.getAllPlayers().find(e=>e.name.toLowerCase()===r)}export const ICONS=[{name:"No icon",path:""},{name:"Emerald",path:"textures/items/emerald"},{name:"Diamond",path:"textures/items/diamond"},{name:"Gold ingot",path:"textures/items/gold_ingot"},{name:"Nether star",path:"textures/items/nether_star"},{name:"Enchanted book",path:"textures/items/book_enchanted"},{name:"Ender pearl",path:"textures/items/ender_pearl"},{name:"Diamond sword",path:"textures/items/diamond_sword"},{name:"Diamond pickaxe",path:"textures/items/diamond_pickaxe"},{name:"Name tag",path:"textures/items/name_tag"},{name:"Golden apple",path:"textures/items/apple_golden"},{name:"Paper",path:"textures/items/paper"},{name:"Trade",path:"textures/items/emerald"},{name:"Portal",path:"textures/items/ender_pearl"},{name:"Home",path:"textures/items/bed_red"},{name:"Crown",path:"textures/ui/permissions_op_crown"},{name:"Clock",path:"textures/ui/timer"}]
export function iconIndex(e){const t=ICONS.findIndex(t=>t.path===(e??""))
return t<0?0:t}export function makeId(e,t){let r=String(e??"").toLowerCase().replace(/§./g,"").replace(/[^a-z0-9]+/g,"_").replace(/^_+|_+$/g,"").slice(0,20)
r||(r="menu")
const n=e=>t instanceof Set?t.has(e):Object.prototype.hasOwnProperty.call(t??{},e)
if(!n(r))return r
for(let e=2;e<1e3;e++){const t=`${r.slice(0,16)}_${e}`
if(!n(t))return t}return`${r.slice(0,12)}_${Math.floor(now()%1e6)}`}export const DAY_NAMES=["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"]
export function clockParts(e,t=0){const r=new Date(e+36e5*t),n=e=>String(e).padStart(2,"0")
return{day:r.getUTCDay(),hour:r.getUTCHours(),minute:r.getUTCMinutes(),key:`${r.getUTCFullYear()}-${n(r.getUTCMonth()+1)}-${n(r.getUTCDate())}`,text:`${DAY_NAMES[r.getUTCDay()]} ${n(r.getUTCHours())}:${n(r.getUTCMinutes())}`}}export function offsetText(e){const t=Number(e)||0
return`UTC${t>=0?"+":""}${t}`}export function intOr(e,t){const r=Number(String(e??"").trim())
return Number.isFinite(r)?Math.floor(r):t}