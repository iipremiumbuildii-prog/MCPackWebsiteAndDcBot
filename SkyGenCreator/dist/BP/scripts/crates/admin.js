import{ItemTypes as e,world as t}from"@minecraft/server"
import{fmtMoney as o}from"../core/money.js"
import{requireAdmin as n}from"../core/perm.js"
import{editRewards as r}from"../core/rewards_ui.js"
import{confirm as a,err as i,info as s,menu as c,modal as l,ok as m}from"../core/ui.js"
import{parseAmount as u,parseCount as d,parsePosKey as p,prettyId as y,vecStr as f,withNamespace as k}from"../core/util.js"
import{isGenBlock as h}from"../gens/registry.js"
import{codeSummary as b,openCodesAdmin as w}from"./admin_codes.js"
import{dropCrateCodes as g}from"./codes.js"
import{describeKeys as $,grantKeys as v,MAX_GIVE as x}from"./keys.js"
import{placeLabel as C,removeCrateLabels as A,removeLabels as T,syncLabels as N}from"./labels.js"
import{PRESET_BUTTON as O,presetsFlow as S}from"./presets.js"
import{addCrateBlock as j,COLOURS as B,crateIdAt as D,createCrate as K,DEFAULT_KEY_ITEM as P,deleteCrate as M,displayName as _,getCrate as E,keyName as I,listCrates as V,MAX_KEY_PRICE as G,NAME_MAX as W,OPEN_MODES as F,plainName as H,removeCrateBlock as L,setRewards as R,stripColour as U,updateCrate as z}from"./store.js"
export const ADMIN_BUTTONS={create:"§aCreate a crate",rewards:"Edit rewards",makeBlock:"Add crate block\n§8the block you look at",stopBlock:"Remove crate block\n§8the block you look at",giveKeys:"Give keys",giveSelf:"Give myself a key",settings:"Settings",opening:"Opening & Keys\n§8key price, coming soon",codes:"Codes",howTo:'"How to get keys" text',remove:"§cDelete crate"}
export const OPEN_MODE_NAMES=["A key","A code","A key or a code"]
const Y=ADMIN_BUTTONS
function q(e,t){return()=>n(e)?t():void 0}export function openCratesAdmin(e,t){const o=V(),r=()=>openCratesAdmin(e,t)
return c(e,{title:"Crates",body:o.length?"§7Tap a crate to set it up.":"§7No crates yet. Create one (or tap Add Preset Crates for a ready-made set), add rewards, then look at a block (a chest works well) and make it the crate.",buttons:[{text:Y.create,run:q(e,()=>async function(e,t){const o=await l(e,{title:"Create a crate",fields:[{key:"name",type:"text",label:`Name (at most ${W} characters)`,placeholder:"Vote"},{key:"colour",type:"dropdown",label:"Colour",options:B.map(e=>`${e.code}${e.name}`)}]})
if(!o)return t()
if(!n(e))return
if(!U(o.name).trim())return i(e,"Give the crate a name."),t()
const r=K(o.name,B[o.colour]?.code)
return r?(m(e,`Created the ${_(r)}§a crate. Add rewards, then make a block the crate.`),openCrateAdmin(e,r.id,t)):(i(e,"Could not create that crate - try another name."),t())}(e,r))},{text:O,run:q(e,()=>S(e,r))},...o.map(t=>({text:`${_(t)}\n§8${t.rewards.length} rewards, ${t.blocks.length} block${1===t.blocks.length?"":"s"}`,run:q(e,()=>openCrateAdmin(e,t.id,r))}))],back:t})}function J(e){const t=e.blocks.map(e=>{const{dimId:t,pos:o}=p(e)
return`§8- §f${f(o)} §8(${t.replace("minecraft:","")})`})
return[`§7Id: §f${e.id} §8(for /givekey)`,`§7Rewards: §f${e.rewards.length}`,`§7Key: §6${I(e)} §8(${e.key.item})`,"§7Announce wins rarer than: §f"+(e.broadcastBelow>0?`${e.broadcastBelow}%`:"never"),`§7Open sound: §f${e.openSound}`,"§7Virtual keys open from the menu: §f"+(e.remoteOpen?"yes":"no, at the crate"),`§7Opens with: §f${OPEN_MODE_NAMES[F.indexOf(e.openWith)].toLowerCase()}`,`§7Key price: §f${e.keyPrice>0?o(e.keyPrice):"not for sale"}`,e.comingSoon?"§eComing soon: §fyes (shown, cannot be opened)":null,`§7Codes: §f${b(e.id)}`,`§7Opened: §f${e.opened} times`,"§7Crate blocks:"+(t.length?`\n${t.join("\n")}`:" §fnone yet")].filter(e=>null!==e).join("\n")}export function openCrateAdmin(p,b,O){const S=E(b)
if(!S)return i(p,"That crate no longer exists."),openCratesAdmin(p)
const K=O??(()=>openCratesAdmin(p)),V=()=>openCrateAdmin(p,b,O)
return c(p,{title:_(S),body:J(S),buttons:[{text:Y.rewards,run:q(p,()=>r(p,{title:`${H(S)} rewards`,rewards:()=>E(b)?.rewards??[],withChance:!0,save:e=>R(b,e),back:V}))},{text:Y.makeBlock,run:q(p,()=>function(e,t,o){const n=Q(e),r=E(t)
if(!n||!r)return o()
if(h(n.dimension,n.location))return i(e,"That block is a generator. Pick another block for the crate."),o()
const a=j(t,n.dimension,n.location)
C(n.dimension,n.location)
const s=a&&a!==t?E(a):void 0
return m(e,`The ${y(n.typeId)} at ${f(n.location)} is now the ${H(r)} crate.`+(s?` It was the ${H(s)} crate.`:"")),o()}(p,b,V))},{text:Y.stopBlock,run:q(p,()=>function(e,t,o){const n=Q(e)
if(!n)return o()
const r=D(n.dimension,n.location)
if(!r)return i(e,"That block is not a crate."),o()
if(r!==t){const t=E(r)
return i(e,`That block is the ${t?H(t):r} crate, not this one. Open that crate to change it.`),o()}return L(n.dimension,n.location),T(n.dimension,n.location),m(e,`The block at ${f(n.location)} is a normal block again.`),o()}(p,b,V))},{text:Y.giveKeys,run:q(p,()=>async function(e,o,r){const a=E(o),c=t.getAllPlayers()
if(!a)return r()
const u=await l(e,{title:`Give ${I(a)}s`,fields:[{key:"target",type:"dropdown",label:"Player",options:c.map(e=>e.name),value:Math.max(0,c.indexOf(e))},{key:"amount",type:"text",label:`How many (1 - ${x})`,value:"1"},{key:"virtual",type:"toggle",label:"Virtual keys (a count, no item)",value:!1}]})
if(!u)return r()
if(!n(e))return
const p=c[u.target],y=d(u.amount)
if(!p?.isValid)return i(e,"That player is no longer online."),r()
if(!Number.isFinite(y)||y<1||y>x)return i(e,`The amount must be a whole number from 1 to ${x}.`),r()
const f=E(o)
if(!f)return r()
v(p,f,y,u.virtual)
const k=$(f,y,u.virtual)
return m(e,`Gave ${p.name} ${k}§a.`),p!==e&&s(p,`You received ${k}§7.`),r()}(p,b,V))},{text:Y.giveSelf,run:q(p,()=>{const e=E(b)
return e?(v(p,e,1,!1),m(p,`Here is a ${I(e)}.`),V()):V()})},{text:Y.settings,run:q(p,()=>async function(t,o,r){const a=E(o)
if(!a)return r()
const s=Math.max(0,B.findIndex(e=>e.code===a.colour)),c=await l(t,{title:`${H(a)} settings`,fields:[{key:"name",type:"text",label:"Name",value:a.name},{key:"colour",type:"dropdown",label:"Colour",options:B.map(e=>`${e.code}${e.name}`),value:s},{key:"item",type:"text",label:"Key item id",value:a.key.item,placeholder:P},{key:"keyName",type:"text",label:'Key name (blank = "<crate> Key")',value:a.key.name,placeholder:`${H(a)} Key`},{key:"broadcast",type:"text",label:"Tell everyone about wins rarer than this % (0 = never)",value:String(a.broadcastBelow)},{key:"sound",type:"text",label:"Sound when a crate opens",value:a.openSound},{key:"remote",type:"toggle",label:"Virtual keys can be opened from the menu, anywhere",value:a.remoteOpen}]})
if(!c)return r()
if(!n(t))return
const u=function(t){if(!U(t.name).trim())return"The crate needs a name."
if(!e.get(k(t.item||P)))return`"${t.item}" is not an item in this game.`
const o=Number(t.broadcast)
return!Number.isFinite(o)||o<0||o>100?"The announce threshold must be a number from 0 to 100.":/^[a-z0-9_.:]+$/i.test(t.sound)?void 0:`"${t.sound}" is not a sound id (for example random.levelup).`}(c)
return u?(i(t,u),r()):(z(o,{name:c.name.slice(0,W),colour:B[c.colour]?.code,key:{item:k(c.item||P),name:U(c.keyName).trim().slice(0,W)},broadcastBelow:Number(c.broadcast),openSound:c.sound,remoteOpen:c.remote}),N(),m(t,"Crate settings saved. Keys made before a key change still work."),r())}(p,b,V))},{text:Y.opening,run:q(p,()=>async function(e,t,r){const a=E(t)
if(!a)return r()
const s=await l(e,{title:`${H(a)}: opening`,fields:[{key:"mode",type:"dropdown",label:"Opens with",options:OPEN_MODE_NAMES,value:Math.max(0,F.indexOf(a.openWith))},{key:"price",type:"text",label:"Key price - players buy keys from the crate's form (0 = not for sale)",value:String(a.keyPrice)},{key:"soon",type:"toggle",label:"Coming soon (shown with its rewards, cannot be opened)",value:a.comingSoon}]})
if(!s)return r()
if(!n(e))return
const c=u(s.price||"0")
if(!Number.isFinite(c)||c<0||c>G)return i(e,`The key price must be an amount from 0 to ${o(G)} (1500, 2.5k, 1m, 12.50...).`),r()
const d=F[s.mode]??"key"
if(!z(t,{openWith:d,keyPrice:c,comingSoon:!0===s.soon}))return r()
N()
const p=E(t),y=["code"===p.openWith&&p.keyPrice>0?"Keys are not sold while it opens with codes only.":"","key"!==p.openWith?"Add codes under Codes.":""].filter(Boolean)
return m(e,"Saved."+(y.length?` ${y.join(" ")}`:"")),r()}(p,b,V))},{text:Y.codes,run:q(p,()=>w(p,b,V))},{text:Y.howTo,run:q(p,()=>async function(e,t,o){const r=E(t)
if(!r)return o()
const a=await l(e,{title:"How to get keys",fields:[{key:"text",type:"text",label:"Shown to players on the crate's form",value:r.howTo}]})
return a?n(e)?(z(t,{howTo:a.text.slice(0,400)}),m(e,"Saved."),o()):void 0:o()}(p,b,V))},{text:Y.remove,run:q(p,()=>async function(e,t,o,r){const i=E(t)
if(!i)return r()
if(!await a(e,"Delete crate",`Delete the ${_(i)}§r crate? Its blocks become normal blocks, its keys stop working and virtual keys for it are lost. This cannot be undone.`,"Delete"))return o()
if(!n(e))return
const s=M(t)
return s&&A(s),g(t),m(e,`Deleted the ${H(i)} crate.`),r()}(p,b,V,K))}],back:K})}function Q(e){const t=e.getBlockFromViewDirection({maxDistance:12})
return t?.block||i(e,"Look at a block (at most 12 blocks away), then tap this again."),t?.block}