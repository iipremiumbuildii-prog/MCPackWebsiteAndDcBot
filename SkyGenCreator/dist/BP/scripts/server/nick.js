import{system as e,world as n}from"@minecraft/server"
import{command as t}from"../core/cmd.js"
import{Store as r}from"../core/db.js"
import{safe as a}from"../core/events.js"
import{isAdmin as i,requireAdmin as o}from"../core/perm.js"
import{err as c,info as s,menu as l,modal as k,ok as m}from"../core/ui.js"
import{addNameTagPart as f,applyPrefix as u}from"../eco/ranks.js"
import{canNickByRank as d,listChatRanks as p,nickRankNames as y,onChatRanksChanged as g,rankDisplay as N,updateChatRank as v}from"../social/chatranks.js"
import{isStaff as h,isVanished as b}from"../staff/config.js"
import{findKnownByName as x}from"../staff/players.js"
import{onlineById as $}from"./common.js"
export const NICK_MIN=3
export const NICK_MAX=16
export const NICK_DEFAULTS={enabled:!0}
const w=["admin","owner","staff","moderator","helper","founder","console","operator","server"],S=new Set(["mod","op","dev","gm"]),C=new Set(["reset","off","clear","none"]),j="Swift Brave Clever Lucky Mighty Silent Sunny Frosty Rapid Jolly Bold Calm Witty Fuzzy Cosmic Golden Silver Shadow Stormy Happy Sneaky Noble Wild Tiny Epic Blazing Crimson Mystic Nimble Rusty Cozy Zesty Snowy Misty Sparky Turbo Lunar Solar Pixel Mellow".split(" "),M="Fox Wolf Otter Panda Falcon Tiger Badger Raven Koala Lynx Bear Hawk Owl Moose Gecko Llama Bison Crab Squid Turtle Beetle Dolphin Penguin Rabbit Ferret Parrot Puffin Walrus Yak Newt Cobra Shark Whale Axolotl Golem Ocelot Sniffer Allay Frog Bee".split(" "),T=new r("server_nicks",()=>({cfg:{},nicks:{}}))
export function nickCfg(){return{...NICK_DEFAULTS,...T.data.cfg??{}}}export function getNick(e){const n="string"==typeof e?e:e.id
return T.data.nicks[n]?.v}export function listNicks(){return Object.entries(T.data.nicks).map(([e,n])=>({id:e,name:n.n,nick:n.v}))}export function nickListText(){const e=listNicks()
if(!e.length)return"Nobody has a nickname."
const n=e.map(e=>`§f${e.nick}§7 is §e${e.name}${$(e.id)?"":" §8(offline)"}§7`)
return`Nicknames (${e.length}): ${n.join(", ")}`}export function sanitizeNick(e,{trusted:n=!1}={}){const t=String(e??"").trim().replace(/^[~\s]+/,"")
return t.includes("§")?{ok:!1,error:"Nicknames cannot use colour codes (§)."}:t.length<3||t.length>16?{ok:!1,error:"Nicknames are 3 to 16 characters."}:/^[A-Za-z0-9_]+$/.test(t)?!n&&function(e){const n=e.toLowerCase(),t=n.replace(/[^a-z]/g,"")
return w.some(e=>t.includes(e))||n.split(/[^a-z]+/).some(e=>S.has(e))}(t)?{ok:!1,error:"Nicknames cannot look like a staff title."}:{ok:!0,value:t}:{ok:!1,error:"Nicknames may only use letters, numbers and _ (no spaces)."}}function _(e){return String(e??"").replace(/§./g,"").toLowerCase().replace(/[^a-z0-9]/g,"")}export function nameTaken(e,t){const r=_(e)
for(const e of n.getAllPlayers())if(e.id!==t&&_(e.name)===r)return!0
const a=x(e)
return!(!a||a.id===t)||Object.entries(T.data.nicks).some(([e,n])=>e!==t&&_(n.v)===r)}export function canNick(e){return!!i(e)||nickCfg().enabled&&d(e)}function A(){const e=y()
return e.length?`admins and ${e.join(", ")}`:"admins only"}function L(){return nickCfg().enabled?`Nicknames are for ${A()}.`:"Nicknames are turned off on this server."}function P(e){b(e)||u(e)}export function setNick(e,n,t=e){const r=i(t)
if(t.id!==e.id&&!r)return{ok:!1,error:"Only admins can nick other players."}
if(!canNick(t))return{ok:!1,error:L()}
const a=sanitizeNick(n,{trusted:r})
return a.ok?nameTaken(a.value,e.id)?{ok:!1,error:"Someone else already goes by that name."}:(T.data.nicks[e.id]={n:e.name,v:a.value,...t.id===e.id?{s:!0}:{}},T.save(),P(e),{ok:!0,value:a.value}):a}export function randomNick(e,n=Math.random){const t=e=>e[Math.floor(n()*e.length)%e.length],r=_(T.data.nicks[e]?.v??""),a=n=>n.length<=16&&sanitizeNick(n).ok&&_(n)!==r&&!nameTaken(n,e)
for(let e=0;e<80;e++){const e=`${t(j)}${t(M)}${10+Math.floor(90*n())}`
if(a(e))return e}for(let e=0;e<80;e++){const e=`${t(M)}${1e3+Math.floor(9e3*n())}`
if(a(e))return e}}export function setRandomNick(e,n=e){const t=randomNick(e.id)
return t?setNick(e,t,n):{ok:!1,error:"No free random nickname was found - try again."}}export function clearNick(e){const n="string"==typeof e?e:e.id
if(!T.data.nicks[n])return!1
delete T.data.nicks[n],T.save()
const t=$(n)
return t&&P(t),!0}f(e=>{const n=getNick(e)
if(n)return{name:`${n}§r`}})
export function dropNicksMatching(e){const n=_(e.name)
for(const[t,r]of Object.entries(T.data.nicks)){if(t===e.id||_(r.v)!==n)continue
clearNick(t)
const a=$(t)
a&&s(a,`Your nickname ${r.v} was removed - it is a real player's name.`)}}export function refreshNickTags(){for(const e of n.getAllPlayers())getNick(e)&&P(e)}n.afterEvents.playerSpawn.subscribe(a("server.nick.join",e=>e.initialSpawn&&dropNicksMatching(e.player))),n.afterEvents.worldLoad.subscribe(()=>e.run(a("server.nick.load",refreshNickTags))),g(e=>{const n=T.data.nicks[e.id]
!n?.s||i(e)||d(e)||(clearNick(e),s(e,"Your nickname was removed - your chat rank no longer includes one."))})
export async function openNickMenu(e,n){if(!canNick(e))return c(e,L()),n?.()
const t=getNick(e),r=await k(e,{title:"Nickname",fields:[{key:"nick",type:"text",label:"Shown instead of your name in chat and above your head: 3-16 letters, numbers or _",placeholder:"SwiftFox42",value:t??""},{key:"random",type:"toggle",label:"Give me a random one instead",value:!1},t&&{key:"reset",type:"toggle",label:"Remove my nickname",value:!1}]})
if(!r)return n?.()
if(r.reset||!r.nick&&t&&!r.random)return clearNick(e),m(e,"Nickname removed."),n?.()
const a=r.random||!r.nick?setRandomNick(e):setNick(e,r.nick)
return a.ok?(m(e,`Your nickname is now ${a.value}.`),n?.()):c(e,a.error)}export function openNickAdmin(e,t){if(!i(e))return c(e,"Admins only.")
const r=nickCfg(),a=()=>openNickAdmin(e,t),s=listNicks()
return l(e,{title:"Nicknames",body:`§7Status: ${r.enabled?"§aon":"§coff"}§7 · who: §f${A()}\n§7In use: §f${s.length}§7. Tap a nickname below to clear it (works while they are offline).\n§7Which chat ranks may use /nick is set per rank here in Settings, or under Chat Ranks.`,buttons:[{text:"Settings",icon:"textures/ui/settings_glyph_color_2x",run:()=>async function(e,t){const r=nickCfg(),a=p(),i=await k(e,{title:"Nickname Settings",fields:[{key:"enabled",type:"toggle",label:"Nicknames on (admins may always use /nick)",value:r.enabled},...a.map(e=>({key:`r_${e.id}`,type:"toggle",label:`${N(e)} may use /nick`,value:e.nick}))]})
if(!i)return t()
if(o(e)){var c
c={enabled:!!i.enabled},T.data.cfg={...T.data.cfg??{},...c},T.save()
for(const n of a)!!i[`r_${n.id}`]!==n.nick&&v(n.id,{nick:!!i[`r_${n.id}`]},e)
for(const e of n.getAllPlayers())P(e)
return m(e,"Nickname settings saved."),t()}}(e,a)},{text:"Nick an online player",icon:"textures/items/name_tag",run:()=>function(e,t){return l(e,{title:"Nick a Player",buttons:n.getAllPlayers().map(n=>({text:`${n.name}\n§8${getNick(n)??"no nickname"}`,run:()=>async function(e,n,t){const r=await k(e,{title:`Nickname: ${n.name}`,fields:[{key:"nick",type:"text",label:"Nickname (empty removes it)",value:getNick(n)??""},{key:"random",type:"toggle",label:"Give them a random one instead",value:!1}]})
if(!r)return t()
if(!o(e))return
if(!n.isValid)return c(e,"That player left.")
if(!r.nick&&!r.random)return clearNick(n),m(e,`${n.name}'s nickname removed.`),t()
const a=r.random?setRandomNick(n,e):setNick(n,r.nick,e)
return a.ok?(m(e,`${n.name} is now known as ${a.value}.`),t()):c(e,a.error)}(e,n,t)})),back:t})}(e,a)},...s.map(n=>({text:`§c- §f${n.nick}§r\n§8${n.name}`,run:()=>{if(o(e))return clearNick(n.id),m(e,`Cleared ${n.name}'s nickname.`),a()}}))],back:t})}export const nickPlayerMenu={text:"Nickname",icon:"textures/items/name_tag",group:"social",visible:canNick,open:openNickMenu}
t({name:"nick",description:"Nickname: /nick for a random one, /nick <name>, /nick reset, /nick list (staff) (admins: add a player)",params:[{name:"name",type:"string",optional:!0},{name:"target",type:"player",optional:!0}]},(e,n,t)=>{if(void 0!==t&&1!==t.length)return e.fail(t.length?"Pick one player.":"That player is not online.")
const r=e.player,a=t?.[0]??r,o=a.id===r.id
if(!o&&!i(r))return e.fail("Only admins can nick other players.")
const c=String(n??"").trim().toLowerCase()
if("list"===c)return h(r)?s(r,nickListText()):e.fail("Only staff can see who is behind a nickname.")
if(C.has(c))return clearNick(a)?m(r,o?"Nickname removed.":`${a.name}'s nickname removed.`):e.fail(o?"You have no nickname.":`${a.name} has no nickname.`)
if(!canNick(r))return e.fail(L())
const l=c&&"random"!==c?setNick(a,n,r):setRandomNick(a,r)
return l.ok?m(r,o?`Your nickname is now ${l.value}.`:`${a.name} is now ${l.value}.`):e.fail(l.error)})
