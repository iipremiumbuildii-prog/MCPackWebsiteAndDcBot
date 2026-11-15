import{system as e,world as t}from"@minecraft/server"
import{every as a,onItemUseBefore as i,PRIORITY as s,safe as r}from"../core/events.js"
import{checkCfg as n,flag as o,isChecked as l,registerCheck as c}from"./core.js"
import{checkCreativeStay as m,CREATIVE as d,creativeAllowed as u,forgetCreative as f,noteCreativeItem as p,onModeAfter as b,onModeBefore as k}from"./items_creative.js"
import{openItemList as y}from"./items_list.js"
import{keepPackMemory as v,watchGenMarking as g}from"./items_pack.js"
import{forgetKept as h}from"./items_permit.js"
import{CATEGORIES as S,ENCHANT as x,forgetScanState as T,ILLEGAL as w,scanInventory as E,STACK as A,worthAScan as M}from"./items_scan.js"
import{deliverGivenBack as I,openTaken as _}from"./items_taken.js"
export const FAST_EAT="items.fasteat"
export{m as checkCreativeStay,d as CREATIVE,u as creativeAllowed,x as ENCHANT,w as ILLEGAL,A as STACK}
c({id:w,name:"Illegal Items",group:"items",about:"Takes away creative-only items: command blocks, barrier, bedrock and more.",defaults:{action:"block",...Object.fromEntries(S.map(e=>[e.key,e.on])),extra:[],allow:[]},settings:S.map(e=>({key:e.key,label:e.label,type:"toggle"})),screens:[{text:"§lItem List§r\n§7add / allow item ids",icon:"textures/blocks/barrier",open:(e,t)=>y(e,t)},{text:"§lTaken Items§r\n§7give items back",icon:"textures/ui/refresh",open:(e,t)=>_(e,t)}],init:K}),c({id:x,name:"Illegal Enchants",group:"items",about:"An enchantment above its maximum level (Sharpness 10...).",defaults:{action:"block",fix:"lower"},settings:[{key:"fix",label:"Block does",type:"dropdown",options:[{value:"lower",label:"Lower it to the max level"},{value:"delete",label:"Delete the item"}]}],init:K}),c({id:A,name:"Oversized Stacks",group:"items",about:"More items in one slot than the item stacks to (a duped stack).",defaults:{action:"block",fix:"split"},settings:[{key:"fix",label:"Block does",type:"dropdown",options:[{value:"split",label:"Split it into normal stacks"},{value:"trim",label:"Delete the extra"}]}],init:K}),c({id:d,name:"Creative Lock",group:"items",about:"Keeps non-admins out of creative and tells staff, with no VL (staff Game Mode gives a pass).",defaults:{action:"block",builders:!0,staff:!1,sendTo:"survival"},settings:[{key:"builders",label:"Builders may use creative\n§7The WorldEdit builder tag: they can place any block already.",type:"toggle"},{key:"staff",label:"Moderators may use creative\n§7Off: only through the staff menu's Game Mode.",type:"toggle"},{key:"sendTo",label:"Put a locked player in",type:"dropdown",options:[{value:"survival",label:"Survival"},{value:"adventure",label:"Adventure"}]}],checksCreative:!0,noVl:!0,init:K}),c({id:FAST_EAT,name:"Fast Eat",group:"items",about:"Food or a drink finished faster than the game's eating time.",defaults:{action:"alert",minPct:60,strikes:2,blockSec:3},settings:[{key:"minPct",label:"Flag under this % of the eat time\n§7Food takes 1.6 s: 60 flags under 0.96 s.",type:"slider",min:20,max:95,step:5},{key:"strikes",label:"Fast eats in 30 s before a flag\n§7One can be lag. A hack does it every time.",type:"slider",min:1,max:5},{key:"blockSec",label:"Block: no eating for (seconds)",type:"slider",min:1,max:10}],init:K})
const C=new Set(["minecraft:potion","minecraft:milk_bucket","minecraft:honey_bottle","minecraft:ominous_bottle"]),F={"minecraft:dried_kelp":16},j=600,P=new Map,D=new Map,L=new Map
export function isConsumable(e){if(!e)return!1
if(C.has(e.typeId))return!0
try{return!!e.getComponent("minecraft:food")}catch{return!1}}export function eatTicks(e,t){return Math.min(F[e]??32,(a=Number(t),Number.isFinite(a)&&a>=8&&a<=200?a:1/0))
var a}function B(t){"minecraft:player"===t.source?.typeId&&isConsumable(t.itemStack)&&P.set(t.source.id,{tick:e.currentTick,ms:Date.now(),id:t.itemStack.typeId,dur:t.useDuration})}function $(t){const a=t.source
if("minecraft:player"!==a?.typeId||!isConsumable(t.itemStack))return
const i=P.get(a.id),s=e.currentTick,r=Date.now()
if(P.set(a.id,{tick:s,ms:r,id:t.itemStack.typeId,dur:i?.dur}),!i||i.id!==t.itemStack.typeId||!l(a,FAST_EAT))return
const c=Math.max(s-i.tick,(r-i.ms)/50),m=n(FAST_EAT),d=eatTicks(i.id,i.dur)*m.minPct/100
if(c>=d)return
const u=(D.get(a.id)??[]).filter(e=>s-e<j)
if(u.push(s),D.set(a.id,u),u.length<Math.max(1,m.strikes))return
const f=i.id.replace(/^minecraft:/,""),p=u.length>1?`, ${u.length}x in 30 s`:""
o(a,FAST_EAT,`${f} in ${Math.round(c)} ticks (min ${Math.ceil(d)})${p}`)&&L.set(a.id,s+Math.round(20*m.blockSec))}function G(t){const a=t.source?.id,i=L.get(a)
return void 0!==i&&(e.currentTick>=i?(L.delete(a),!1):!!isConsumable(t.itemStack)&&(t.cancel=!0,!0))}const O=new Map,V=new Set
let N=0
export function scanPlayer(t){if(t?.isValid)return O.set(t.id,e.currentTick),m(t),E(t,{trusted:u(t)})}function U(t){t&&!V.has(t.id)&&(V.add(t.id),e.run(r("ac.items.queued",()=>{V.delete(t.id),scanPlayer(t)})))}function q(){g(),v(1200)
const a=t.getAllPlayers(),i=a.length
if(!i)return
const s=e.currentTick
let r=0
for(let e=0;e<i&&r<2;e++){N=(N+1)%i
const e=a[N]
s-(O.get(e.id)??-1/0)<40||(scanPlayer(e),r++)}}let z=!1
function K(){z||(z=!0,t.beforeEvents.playerGameModeChange.subscribe(r("ac.items.mode",k)),t.afterEvents.playerGameModeChange.subscribe(r("ac.items.modeAfter",b)),t.afterEvents.itemStartUse.subscribe(r("ac.items.eatStart",B)),t.afterEvents.itemCompleteUse.subscribe(r("ac.items.eatDone",$)),i(s.LATE+5,G,"ac.items.eatBlock"),t.afterEvents.playerInventoryItemChange.subscribe(r("ac.items.change",e=>{p(e.player,e.itemStack),M(e.itemStack,e.beforeItemStack)&&U(e.player)})),t.afterEvents.playerSpawn.subscribe(r("ac.items.join",e=>{e.initialSpawn&&(I(e.player),U(e.player))})),t.afterEvents.playerLeave.subscribe(r("ac.items.leave",e=>{return t=e.playerId,O.delete(t),V.delete(t),P.delete(t),D.delete(t),L.delete(t),f(t),T(t),void h(t)
var t})),a(10,"ac.items.scan",q))}