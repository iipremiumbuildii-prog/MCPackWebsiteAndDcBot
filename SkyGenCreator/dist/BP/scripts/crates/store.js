import{getPlayerData as e,setPlayerData as t,Store as r}from"../core/db.js"
import{clamp as o,parsePosKey as n,posKey as a,roundMoney as c}from"../core/util.js"
export const ID_RE=/^[a-z0-9_]{1,24}$/
export const NAME_MAX=32
export const DEFAULT_KEY_ITEM="minecraft:tripwire_hook"
export const DEFAULT_SOUND="random.levelup"
export const DEFAULT_BROADCAST=5
export const DEFAULT_HOWTO="Keys come from quests, daily rewards, votes and events. Ask the staff how to earn more."
export const MAX_VIRTUAL=1e6
export const OPEN_MODES=["key","code","either"]
export const MAX_KEY_PRICE=1e12
export const COLOURS=[{code:"§6",name:"Gold"},{code:"§e",name:"Yellow"},{code:"§a",name:"Green"},{code:"§2",name:"Dark green"},{code:"§b",name:"Aqua"},{code:"§3",name:"Teal"},{code:"§9",name:"Blue"},{code:"§d",name:"Pink"},{code:"§5",name:"Purple"},{code:"§c",name:"Red"},{code:"§4",name:"Dark red"},{code:"§f",name:"White"},{code:"§7",name:"Grey"}]
const i=new r("crates",()=>({crates:{},order:[]})),s=new r("cratesPending",()=>({}))
let u
export function own(e,t){return Object.prototype.hasOwnProperty.call(e,t)}function d(){const e=i.data
return e.crates??={},e.order??=[],e}function l(e){e.name=String(e.name||e.id),e.colour=COLOURS.some(t=>t.code===e.colour)?e.colour:"§6",e.rewards=Array.isArray(e.rewards)?e.rewards:[],e.key={item:String(e.key?.item||DEFAULT_KEY_ITEM),name:String(e.key?.name??"")},e.blocks=Array.isArray(e.blocks)?e.blocks:[]
const t=Number(e.broadcastBelow)
return e.broadcastBelow=Number.isFinite(t)?o(t,0,100):5,e.openSound=String(e.openSound||DEFAULT_SOUND),e.howTo=String(e.howTo??DEFAULT_HOWTO),e.remoteOpen=!0===e.remoteOpen,e.opened=Math.max(0,Math.floor(Number(e.opened)||0)),e.openWith=OPEN_MODES.includes(e.openWith)?e.openWith:"key",e.keyPrice=o(c(Number(e.keyPrice)||0)||0,0,1e12),e.comingSoon=!0===e.comingSoon,e}export function acceptsKeys(e){return"code"!==e.openWith}export function acceptsCodes(e){return"key"!==e.openWith}export function keysForSale(e){return e.keyPrice>0&&acceptsKeys(e)&&!e.comingSoon}export function stripColour(e){return String(e??"").replace(/§./g,"")}export function plainName(e){return stripColour(e.name).trim()||e.id}export function displayName(e){return`${e.colour}${e.name}§r`}export function keyName(e){return stripColour(e.key?.name).trim()||`${plainName(e)} Key`}export function listCrates(){const e=d()
return e.order.map(t=>e.crates[t]).filter(Boolean).map(l)}export function getCrate(e){const t=d(),r=own(t.crates,e)?t.crates[e]:void 0
return r?l(r):void 0}export function findCrate(e){const t=String(e??"").trim().toLowerCase()
if(t)return getCrate(t)??listCrates().find(e=>plainName(e).toLowerCase()===t)}export function createCrate(e,t="§6"){const r=String(e??"").trim().slice(0,32)
if(!stripColour(r).trim())return
const o=function(e){const t=stripColour(e).toLowerCase().replace(/[^a-z0-9]+/g,"_").replace(/^_+|_+$/g,"").slice(0,20)||"crate",r=d()
if(!(t in r.crates))return t
for(let e=2;e<1e3;e++)if(!(`${t}_${e}`in r.crates))return`${t}_${e}`}(r)
if(!o)return
const n=d()
return n.crates[o]=l({id:o,name:r,colour:t}),n.order.push(o),i.save(),n.crates[o]}export function installCrate(e){const t=String(e?.id??""),r=d()
if(!ID_RE.test(t)||own(r.crates,t))return
const o=l({id:t,name:String(e.name??"").slice(0,32),colour:e.colour,rewards:Array.isArray(e.rewards)?e.rewards:[],key:e.key,broadcastBelow:e.broadcastBelow,openSound:e.openSound,howTo:e.howTo,remoteOpen:e.remoteOpen,openWith:e.openWith,keyPrice:e.keyPrice,comingSoon:e.comingSoon})
return r.crates[t]=o,r.order.push(t),i.save(),o}export function updateCrate(e,t){const r=getCrate(e)
if(!r)return!1
for(const e of["name","colour","broadcastBelow","openSound","howTo","remoteOpen","openWith","keyPrice","comingSoon"])void 0!==t[e]&&(r[e]=t[e])
return t.key&&(r.key={...r.key,...t.key}),l(r),i.save(),!0}export function setRewards(e,t){const r=getCrate(e)
return!!r&&(r.rewards=Array.isArray(t)?t:[],i.save(),!0)}export function countOpened(e,t){const r=getCrate(e)
r&&(r.opened+=t,i.save())}export function deleteCrate(e){const t=d(),r=t.crates[e]
if(r)return delete t.crates[e],t.order=t.order.filter(t=>t!==e),u=void 0,i.save(),l(r)}function p(){if(!u){u=new Map
for(const e of listCrates())for(const t of e.blocks)u.set(t,e.id)}return u}export function crateIdAt(e,t){return p().get(a(e,{x:Math.floor(t.x),y:Math.floor(t.y),z:Math.floor(t.z)}))}export function allCrateBlocks(){return[...p().entries()].map(([e,t])=>({key:e,crateId:t,...n(e)}))}export function addCrateBlock(e,t,r){const o=getCrate(e)
if(!o)return
const n=a(t,r),c=p().get(n),s=c&&c!==e?getCrate(c):void 0
return s&&(s.blocks=s.blocks.filter(e=>e!==n)),o.blocks.includes(n)||o.blocks.push(n),u=void 0,i.save(),c}export function removeCrateBlock(e,t){const r=a(e,t),o=p().get(r)
if(!o)return
const n=getCrate(o)
return n.blocks=n.blocks.filter(e=>e!==r),u=void 0,i.save(),o}export function getVirtualKeys(t){const r=e(t,"crateKeys",{})
return r&&"object"==typeof r?r:{}}export function virtualKeys(e,t){const r=Math.floor(Number(getVirtualKeys(e)[t])||0)
return Math.max(0,r)}export function addVirtualKeys(e,r,n){const a=getVirtualKeys(e),c=o(virtualKeys(e,r)+Math.floor(n),0,1e6)
return c>0?a[r]=c:delete a[r],t(e,"crateKeys",a),c}export function takeVirtualKeys(e,t,r=1){return!(virtualKeys(e,t)<r||(addVirtualKeys(e,t,-r),0))}let f=0
export function addPending(e,t,r){const o=`${Date.now().toString(36)}.${++f}`,n=s.data
return(n[e]??=[]).push({t:o,crate:t,r}),s.save(),o}export function flushPending(){s.flush()}export function claimPending(e,t){const r=s.data[e],o=r?r.findIndex(e=>e.t===t):-1
return!(o<0||(r.splice(o,1),r.length||delete s.data[e],s.save(),0))}export function takeAllPending(e){const t=s.data[e]??[]
return t.length&&(delete s.data[e],s.save()),t}export function clearVirtualKeys(e){t(e,"crateKeys",void 0)}