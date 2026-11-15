import{world as e}from"@minecraft/server"
import{requireAdmin as t}from"../core/perm.js"
import{clip as n,confirm as o,err as i,info as a,menu as r,modal as s,ok as l}from"../core/ui.js"
import{linkState as c,now as d,outboxSize as f}from"./bridge.js"
import{dset as y,setDset as h}from"./config.js"
import{cancelPending as u,pendingCount as p,pendingList as k}from"./deliver.js"
import{linkCount as g,listLinks as m,removeLink as b}from"./links.js"
import{listCrates as v,plainName as D}from"../crates/store.js"
import{codeCount as w}from"./codes.js"
import{DAILY_KEYS_MAX as $,dailyCrate as S,dailyKeyCount as M,dailyStatusLine as L}from"./daily.js"
import{CODE_BUTTONS as x,openCodesAdmin as C}from"./menu_codes.js"
import{openPackages as j}from"./menu_packages.js"
import{listPackages as P}from"./packages.js"
export const LIST_MAX=40
export const LINK_PACK_MODULE="6b12ed4f-e0c2-481c-ba53-7aac9eb9c346"
export const ADMIN_BUTTONS={packages:"Packages\n§8bundles for /give",pending:e=>`Deliveries (${e})\n§8waiting for a join`,links:e=>`Linked Players (${e})\n§8Discord accounts`,settings:"Settings\n§8chat, console, daily key",help:"How to Set It Up\n§8bot, link pack, server",cancel:"§cCancel Delivery",unlink:"§cRemove Link",search:"Find a Player\n§8search by name"}
const K=ADMIN_BUTTONS,T=(e,n)=>()=>t(e)?n():void 0
function A(e){return new Date(e).toISOString().slice(0,16).replace("T"," ")}export function statusLine(){const e=c()
if(!e.present)return"§7Discord: §cnot connected§7 - the SkyGen Discord Link pack is not running on this server."
const t=e.version?`link pack v${e.version}`:"the link pack"
if(!e.ok){const n=void 0===e.helloAt?void 0:Math.round((d()-e.helloAt)/1e3)
let o="it can't reach the bot"
return void 0===n?o="no hello from it yet":void 0!==e.helloAt&&n>=25?o=`no hello for ${n} s`:e.error&&(o=e.error),`§7Discord: §enot connected§7 - ${t} is running, but: §f${o}`}const n=e.lastSyncMs?`, last sync ${function(e){const t=Math.max(0,Math.round((d()-e)/1e3))
return t<60?`${t} s ago`:t<3600?`${Math.floor(t/60)} min ago`:`${Math.floor(t/3600)} h ago`}(e.lastSyncMs)}`:""
return`§7Discord: §aconnected§7 (${t}${n})`}export function statusLines(){const e=[statusLine()]
e.push(`§7Linked players: §f${g()}§7  Waiting deliveries: §f${p()}§7  Packages: §f${P().length}`)
const t=f()
t&&e.push(`§7Messages waiting for the link pack: §f${t}`)
const n=c()
if(n.present&&(n.queued||n.dropped)){const t=n.dropped?`, §c${n.dropped} dropped§7 since the server started (its queue was full)`:""
e.push(`§7Link pack: §f${n.queued??0}§7 waiting to go to the bot${t}`)}return e}export function openDiscordAdmin(e,n){const o=()=>openDiscordAdmin(e,n)
return r(e,{title:"Discord Link",body:`${statusLines().join("\n")}\n${L()}\n\n§7Players link with §f/connect§7 on Discord and §f/link CODE§7 here.`,buttons:[{text:K.packages,run:T(e,()=>j(e,o))},{text:x.admin(w()),run:T(e,()=>C(e,o))},{text:K.pending(p()),run:T(e,()=>_(e,o))},{text:K.links(g()),run:T(e,()=>I(e,o))},{text:K.settings,run:T(e,()=>async function(e,n){const o=y(),i=v(),a=await s(e,{title:"Discord Settings",submit:"Save",fields:[...E.map(e=>({key:e.key,type:"toggle",label:e.label,value:o[e.key]})),{key:"deliveryMsg",type:"text",label:"Message when something arrives ({what} = what they got)",value:o.deliveryMsg},...N(o,i)]})
if(!a||!t(e))return n()
for(const e of E)a[e.key]!==o[e.key]&&h(e.key,!!a[e.key])
return a.deliveryMsg&&a.deliveryMsg!==o.deliveryMsg&&h("deliveryMsg",a.deliveryMsg.slice(0,200)),function(e,t,n){if("boolean"==typeof e.dailyKey&&e.dailyKey!==t.dailyKey&&h("dailyKey",e.dailyKey),"number"==typeof e.dailyCrate){const o=e.dailyCrate>0?n[e.dailyCrate-1]?.id??"":""
o!==t.dailyCrate&&h("dailyCrate",o)}if("number"==typeof e.dailyKeys){const n=Math.min($,Math.max(1,Math.floor(e.dailyKeys)))
n!==t.dailyKeys&&h("dailyKeys",n)}}(a,o,i),l(e,"Discord settings saved."),n()}(e,o))},{text:K.help,run:T(e,()=>function(e,t){return r(e,{title:"Discord Setup",body:["§l§b1. The bot§r §7runs on a bot host or VPS (Node.js). Its README walks through making the Discord app, inviting it and starting it.","§l§b2. The link pack§r §7(SkyGen Discord Link) goes on your Bedrock Dedicated Server next to SkyGen Creator: extract §fSkyGenDiscordLink_BDS.zip§7 in §fbehavior_packs/§7 and add the pack to the world's §fworld_behavior_packs.json§7. It is what talks to the bot - Realms and single player cannot run it.",`§l§b3. Server config§r §7In the server folder, §fconfig/${LINK_PACK_MODULE}/§7 holds two files: §fvariables.json§7 (the bot's address and the shared secret) and §fpermissions.json§7 (allows §f@minecraft/server-net§7 and §f@minecraft/server-admin§7). The bot's README has both. Use an §fhttps://§7 address (plain http to another machine also needs §f"allow_http": true§7). The secret never goes in a pack.`,"§l§b4. Discord§r §7Run §f/setup§7 on Discord to pick the log and chat channels and the staff role. Players type §f/connect§7 there and §f/link CODE§7 here.","§l§b5. Packages§r §7Make bundles here under §fPackages§7; staff send them with §f/give package§7.","§l§b6. Codes§r §7Staff make a redeem code with §f/generate§7 on Discord (for a purchase, say) and give it to the player, who types §f/claimcode CODE§7 here. Codes already in the world keep working while the bot is away. See them under §fCodes§7."].join("\n\n"),buttons:[],back:t})}(e,o))}],back:n})}function _(e,i){const s=k(),c=()=>_(e,i),d=s.slice(0,40)
return r(e,{title:"Waiting Deliveries",body:s.length?"§7Sent from Discord to players who were offline (or banned). Each one arrives on their next join."+(s.length>40?`\n§7Newest 40 of ${s.length}.`:""):"§7Nothing is waiting - every delivery has arrived.",buttons:d.map(i=>({text:`${n(i.name)}\n§8${n(i.what)}`,run:T(e,()=>function(e,n,i){const s=k().find(e=>e.c===n)
return s?r(e,{title:"Waiting Delivery",body:`§7For: §f${s.name}\n§7What: §f${s.what}\n§7Sent by: §f${s.by}§7 on Discord, ${A(s.at)} UTC\n§7Id: §f${s.c}`,buttons:[{text:K.cancel,run:T(e,async()=>(await o(e,"Cancel Delivery",`§7Cancel §f${s.what}§7 for §f${s.name}§7? Discord is told it was cancelled.`,"Cancel it","Keep it")&&t(e)&&u(n,`by ${e.name}`)&&l(e,"Delivery cancelled."),i()))}],back:i}):(a(e,"That delivery has already arrived (or was cancelled)."),i())}(e,i.c,c))})),back:i})}function I(i,a,c=""){const d=c.toLowerCase(),f=m().filter(e=>!d||String(e.n).toLowerCase().includes(d)||String(e.tag).toLowerCase().includes(d)),y=()=>I(i,a,c)
return r(i,{title:"Linked Players",body:f.length?`§7Minecraft accounts linked to Discord${d?` matching "§f${c}§7"`:""}: §f${f.length}${f.length>40?"§7 (first 40 shown)":""}`:d?`§7Nobody matches "§f${c}§7".`:"§7Nobody has linked yet. Players use §f/connect§7 on Discord, then §f/link CODE§7 here.",buttons:[m().length>40&&{text:K.search,run:T(i,()=>async function(e,t){const n=await s(e,{title:"Find a Player",fields:[{key:"q",type:"text",label:"Part of a Minecraft or Discord name"}]})
return I(e,t,n?.q??"")}(i,a))},...f.slice(0,40).map(a=>({text:`${n(a.n)}\n§8${n(a.tag)}`,run:T(i,()=>function(n,i,a){const s=m().find(e=>e.id===i)
if(!s)return a()
const c=e.getAllPlayers().some(e=>e.id===i)
return r(n,{title:"Linked Player",body:`§7Minecraft: §f${s.n}§7 (${c?"§aonline§7":"offline"})\n§7Discord: §f${s.tag}\n§7Linked: §f${A(s.at)} UTC`,buttons:[{text:K.unlink,run:T(n,async()=>(await o(n,"Remove Link",`§7Unlink §f${s.n}§7 from §f${s.tag}§7? The bot is told too.`,"Remove")&&t(n)&&b(i,n.name)&&l(n,`${s.n} is no longer linked.`),a()))}],back:a})}(i,a.id,y))}))],back:a})}const E=[{key:"chatToDiscord",label:"Send in-game chat to Discord (muted and vanished players never are)"},{key:"chatToGame",label:"Show Discord chat in game"},{key:"joinLeave",label:"Post joins and leaves on Discord"},{key:"banLog",label:"Post bans made in game on Discord"},{key:"console",label:"Let Discord admins run commands as the server (/console)"}]
function N(e,t){const n=S(),o=[{key:"dailyKey",type:"toggle",label:t.length?"Give linked players a free daily crate key":"Give linked players a free daily crate key §e(no crates yet - it waits until one exists)",value:!0===e.dailyKey}]
if(t.length){const i=t.findIndex(t=>t.id===e.dailyCrate)
o.push({key:"dailyCrate",type:"dropdown",label:"Daily key for which crate",options:[`Automatic (now: ${n?D(n):"none"})`,...t.map(e=>D(e))],value:i<0?0:i+1})}return o.push({key:"dailyKeys",type:"slider",label:"Daily keys",min:1,max:$,value:M()}),o}export function showStatus(e){for(const t of statusLines())e.sendMessage(t)
c().present||i(e,"Set it up: Admin > Server & Setup > Discord Link > How to Set It Up.")}