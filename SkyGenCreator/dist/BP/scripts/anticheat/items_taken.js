import{ItemStack as t,world as e}from"@minecraft/server"
import{Store as n}from"../core/db.js"
import{warnThrottled as i}from"../core/events.js"
import{requireAdmin as o}from"../core/perm.js"
import{clip as s,confirm as r,err as a,menu as c,ok as m}from"../core/ui.js"
import{commas as f,duration as p,prettyId as l}from"../core/util.js"
import{addLog as u}from"../staff/logs.js"
import{buildItem as k,snapshotItem as d}from"../world/kits.js"
import{spawnKeptItem as g}from"../world/vanish_items.js"
import{keepItems as h}from"./items_permit.js"
export const TAKEN_MAX=60
export const PER_PLAYER=5
const y={taken:"§c",pending:"§e",returned:"§a"},v={taken:"taken",pending:"given back on join",returned:"given back"},b=new n("ac_items_taken",()=>({next:1,list:[]}))
function x(){const t=b.data
return Array.isArray(t.list)||(t.list=[]),Number.isFinite(t.next)||(t.next=1),t}export function recordTaken(t,e,n,o=!1){const s=[]
for(const{stack:t,amount:e}of n)try{const n={...d(t),amount:e},i=t.getComponent("minecraft:durability")?.damage
i>0&&(n.d=i),s.push(n)}catch(t){i("ac.items.taken.snap",t)}if(!s.length)return
const r=x(),a={id:r.next++,t:Date.now(),p:t.id,n:String(t.name),c:e,keep:o,items:s,s:"taken"}
r.list.push(a)
const c=r.list.filter(t=>t.p===a.p&&"pending"!==t.s)
return c.length>5&&r.list.splice(r.list.indexOf(c[0]),1),r.list.length>60&&r.list.splice(0,r.list.length-60),b.save(),a.id}export function takenList(){return x().list}export function forgetTaken(t){const e=x(),n=e.list.filter(e=>e.p!==t)
n.length!==e.list.length&&(e.list=n,b.save())}const $=t=>t.items.map(t=>`${l(t.typeId)} x${f(t.amount)}`).join(", ")
function j(e){try{return Math.max(1,new t(e,1).maxAmount)}catch{return 1}}function w(t,e){e.keep&&h(t,e.items.map(t=>t.typeId))
const n=t.getComponent("minecraft:inventory")?.container
for(const i of e.items){const e=j(i.typeId)
let o=i.amount
for(;o>0;){const s=k({...i,amount:Math.min(e,o)})
if(!s)break
if(o-=s.amount,i.d)try{const t=s.getComponent("minecraft:durability")
t&&(t.damage=Math.min(i.d,t.maxDurability-1))}catch{}const r=n?n.addItem(s):s
r&&g(t.dimension,r,t.location)}}try{t.sendMessage(`§a[AC]§r §7Staff gave back: §f${$(e)}`)}catch{}}export function giveBack(t,n){const i=x().list.find(e=>e.id===t)
if(!i)return{ok:!1,msg:"That entry is gone (only the newest are kept)."}
if("taken"!==i.s)return{ok:!1,msg:`Already ${v[i.s]}.`}
i.by=String(n??"")
const o=e.getAllPlayers().find(t=>t.id===i.p)
return u("ac",i.by,`gave back to ${i.n}: ${$(i)}`),o?(w(o,i),i.s="returned",b.save(),{ok:!0,msg:`Gave back to ${i.n}: ${$(i)}.`}):(i.s="pending",b.save(),{ok:!0,msg:`${i.n} is offline - they get it back when they join.`})}export function deliverGivenBack(t){let e=!1
for(const n of x().list)n.p===t.id&&"pending"===n.s&&(w(t,n),n.s="returned",e=!0)
e&&b.save()}export function openTaken(t,e){if(!o(t))return
const n=()=>openTaken(t,e),i=x().list.slice(-30).reverse()
return c(t,{title:"Taken Items",body:i.length?"§7What the item checks took away, newest first. Tap one to give it back.":"§7Nothing has been taken away.",buttons:i.map(e=>({text:`${y[e.s]??""}${s(e.n,22)}\n${s(`§7${l(e.items[0]?.typeId??"")}${e.items.length>1?" +"+(e.items.length-1):""}`)}`,run:()=>o(t)?async function(t,e,n){const i=p(Math.max(0,Math.round((Date.now()-e.t)/1e3))),s=[`§f${e.n}§7 lost, ${i} ago:`,`§f${$(e)}`,"","taken"===e.s?"§7Give it back?":`§7${v[e.s]} by ${e.by||"staff"}.`].join("\n")
if("taken"!==e.s)return await r(t,"Taken Items",s,"OK","Back"),n()
if(await r(t,"Give Back",s,"Give Back")){if(!o(t))return
const n=giveBack(e.id,t.name);(n.ok?m:a)(t,n.msg)}return n()}(t,e,n):void 0})),back:e})}