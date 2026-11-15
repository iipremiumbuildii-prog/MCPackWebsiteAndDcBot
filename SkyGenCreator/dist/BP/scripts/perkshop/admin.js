import{world as e}from"@minecraft/server"
import{MAX_MONEY as t,fmtMoney as n}from"../core/money.js"
import{requireAdmin as a}from"../core/perm.js"
import{confirm as s,err as r,menu as o,modal as i,ok as l}from"../core/ui.js"
import{commas as u,duration as p,parseAmount as m}from"../core/util.js"
import{listRanks as c}from"../eco/ranks.js"
import{cleanPass as f,ladderTotal as h,MAX_PASS_HOURS as d,PERKS as y,perkCfg as $,perkDef as b,resetPerkCfg as k,roman as v,setPerkCfg as x}from"./catalog.js"
import{rankNames as g}from"./buy.js"
import{syncEffects as w}from"./effects.js"
import{activePass as P,ownedLevel as L,passSecondsLeft as S,perkSummary as j,setOwnedLevel as T,setPass as A}from"./perks.js"
export const NOT_POSSIBLE="§lWhat cannot be sold as a perk§r\n§7This comes up a lot, but the Script API cannot do it, so it is not in the shop:\n\n§f- Flight.§7 Letting a survival player fly needs the mayfly ability, and only Education Edition's /ability command can set it.\n\n§7Chat colour and chat tags come from chat ranks (§f/chatrank§7), not from perks."
function N(e,t){return()=>a(e)?t():void 0}function _(e){const t=$(e.id),a=t.enabled?"§2on":"§coff",s=t.prices.slice(0,t.maxLevel).map(n),r=s.length>1?`${s[0]} - ${s[s.length-1]}`:s[0]??""
return`${e.name} §8(${a}§8)\n§8${r}`}export function openPerkAdmin(t,n){const a=()=>openPerkAdmin(t,n)
return o(t,{title:"Perk Shop",body:"§7Players buy perks with money in §f/perks§7 (Menu > Gens & Shop > Perk Shop). Tap a perk to change its price, levels, passes or who may buy it.\n§8Not possible with the stable API: flight, true no-fall-damage, chat colour - see the last button.",buttons:[...y.map(e=>({text:_(e),icon:e.icon,run:N(t,()=>openPerkSettings(t,e.id,a))})),{text:"§2Give / remove perks\n§8for an online player",icon:"textures/items/paper",run:N(t,()=>async function(t,n){const a=e.getAllPlayers(),s=await i(t,{title:"Give / remove perks",fields:[{key:"who",type:"dropdown",label:"Player",options:a.map(e=>e.name)}]})
if(!s)return n()
const o=a[s.who]
return o?.isValid?B(t,o,n):(r(t,"That player is not online any more."),n())}(t,a))},{text:"Price table",icon:"textures/items/paper",run:N(t,()=>function(e,t){return o(e,{title:"Perk prices",body:priceTableText(),buttons:[],back:t})}(t,a))},{text:"What can't be a perk?",icon:"textures/ui/book_edit_default",run:()=>o(t,{title:"Not possible",body:NOT_POSSIBLE,buttons:[],back:a})}],back:n})}function E(e,t){const a=t.prices.map((e,a)=>`§7${v(a+1)}: §f${n(e)}${a+1>t.maxLevel?" §8(not for sale)":""}`).join("\n"),s=t.passes.length?t.passes.map(e=>`§f${e.hours}h§7 Level ${v(e.level)} - §f${n(e.price)}`).join("\n"):"§8none"
return`§f${e.about}\n\n§7For sale: ${t.enabled?"§ayes":"§cno - and it stops working for everyone who owns it until you switch it back on"}\n§7Levels for sale: §f${t.maxLevel}§7 of ${e.max}\n${a}\n\n§7Timed passes:\n${s}\n\n§7Who may buy it: §f${t.ranks.length?g(t.ranks):"every rank"} §8(owners keep a perk if their rank changes)`}export function openPerkSettings(n,u,p){const f=()=>openPerkSettings(n,u,p),h=b(u),d=$(u)
return o(n,{title:h.name,body:E(h,d),buttons:[{text:"On/off, levels, prices",icon:"textures/ui/settings_glyph_color_2x",run:N(n,()=>async function(n,s,o){const u=b(s),p=$(s),c=await i(n,{title:u.name,fields:[{key:"enabled",type:"toggle",label:"For sale and working",value:p.enabled},u.max>1&&{key:"maxLevel",type:"slider",label:"Levels for sale",min:1,max:u.max,value:p.maxLevel},...p.prices.map((e,t)=>({key:`p${t}`,type:"text",label:`Price of ${u.max>1?`Level ${v(t+1)}`:"the perk"} (1500, 25k, 2.5m)`,value:String(e)}))]})
if(!c)return o()
if(!a(n))return
const f=[]
for(let e=0;e<p.prices.length;e++){const a=m(c[`p${e}`])
if(!Number.isFinite(a)||a<0||a>t)return r(n,`"${c[`p${e}`]}" is not a price. Nothing was changed.`),o()
f.push(a)}x(s,{enabled:!!c.enabled,maxLevel:u.max>1?Math.floor(c.maxLevel):1,prices:f})
for(const t of e.getAllPlayers())w(t)
return l(n,`${u.name} saved.`),o()}(n,u,f))},{text:"Timed passes",icon:"textures/ui/timer",run:N(n,()=>F(n,u,f))},{text:"Who may buy it",icon:"textures/ui/permissions_op_crown",run:N(n,()=>async function(e,t,n){const s=b(t),r=$(t),o=c(),u=await i(e,{title:`${s.name} - ranks`,fields:o.map(e=>({key:e.id,type:"toggle",label:`${e.name} may buy it`,value:r.ranks.includes(e.id)}))})
if(!u)return n()
if(!a(e))return
const p=o.filter(e=>u[e.id]).map(e=>e.id)
return x(t,{ranks:p.length===o.length?[]:p}),l(e,p.length&&p.length<o.length?`${s.name}: only ${g(p)} may buy it.`:`${s.name}: every rank may buy it.`),n()}(n,u,f))},{text:"§cReset to defaults",icon:"textures/ui/refresh",run:N(n,()=>async function(e,t,n){const r=b(t)
return await s(e,"Reset",`Put ${r.name}'s price, levels, passes and ranks back to the defaults?`,"Reset")?a(e)?(k(t),l(e,`${r.name} is back to its defaults.`),n()):void 0:n()}(n,u,f))}],back:p})}function F(e,t,u){const p=()=>F(e,t,u),c=b(t),h=$(t)
return o(e,{title:`${c.name} passes`,body:"§7A pass gives a level for a number of hours of REAL time (it keeps running while the player is offline). Buying the same pass again adds its hours on top. Tap a pass to delete it.",buttons:[...h.passes.map((o,i)=>({text:`${o.hours}h - Level ${v(o.level)}\n§8${n(o.price)}`,run:N(e,()=>async function(e,t,o,i,u){if(!await s(e,"Delete pass",`Delete the ${i.hours}h pass (${n(i.price)})? Passes players already bought keep running.`,"Delete"))return u()
if(!a(e))return
const p=$(t).passes,m=p[o]
return m&&m.hours===i.hours&&m.price===i.price&&m.level===i.level?(x(t,{passes:p.filter((e,t)=>t!==o)}),l(e,"Pass deleted."),u()):(r(e,"The pass list changed while you were looking - look again."),u())}(e,t,i,o,p))})),{text:"§2Add a pass",icon:"textures/ui/color_plus",run:N(e,()=>async function(e,t,s){const o=b(t),u=await i(e,{title:"Add a pass",fields:[{key:"hours",type:"text",label:`Hours (1-${d})`,placeholder:"24"},{key:"price",type:"text",label:"Price (1500, 25k, 2.5m)",placeholder:"25000"},o.max>1&&{key:"level",type:"slider",label:"Level it gives",min:1,max:o.max,value:o.max}]})
if(!u)return s()
if(!a(e))return
const p=f(o,{hours:Number(u.hours),price:m(u.price),level:u.level??1})
return p&&String(p.hours)===String(u.hours).trim()?(x(t,{passes:[...$(t).passes,p]}),l(e,`Added a ${p.hours}h pass for ${n(p.price)}.`),s()):(r(e,`Hours must be a whole number from 1 to ${d} and the price a valid amount.`),s())}(e,t,p))}],back:u})}export function priceTableText(){return y.map(e=>{const t=$(e.id),a=t.prices.slice(0,t.maxLevel).map((t,a)=>e.max>1?`${v(a+1)} ${n(t)}`:n(t)),s=t.passes.map(t=>`${t.hours}h${e.max>1?` ${v(t.level)}`:""} ${n(t.price)}`),r=e.max>1&&t.maxLevel>1?` §8(all: ${n(h(t))})`:""
return`${t.enabled?"§f":"§8"}${e.name}${t.enabled?"":" (off)"}§7: ${a.join(" · ")}${r}${s.length?`\n  §7passes: ${s.join(" · ")}`:""}`}).join("\n")}function O(e){const t=j(e),n=y.map(n=>{const a=t.l[n.id]??0,s=P(e,n.id)
if(!a&&!s)return
const r=[]
return a&&r.push(`Level ${v(a)}`),s&&r.push(`pass ${v(s.l)} (${p(S(s))} left)`),t.off[n.id]&&r.push("§cswitched off"),`§f${n.name}§7: ${r.join(", ")}`}).filter(Boolean)
return n.length?n.join("\n"):"§7No perks yet."}function B(e,t,n){const s=()=>B(e,t,n)
return t.isValid?o(e,{title:t.name,body:O(t),buttons:y.map(n=>({text:`${n.name}\n§8owns ${L(t,n.id)?v(L(t,n.id)):"nothing"}`,run:N(e,()=>async function(e,t,n,s){const o=b(n),p=P(t,n),m=await i(e,{title:`${t.name}: ${o.name}`,fields:[{key:"level",type:"slider",label:"Permanent level (0 = remove)",min:0,max:o.max,value:L(t,n)},{key:"hours",type:"text",label:"Timed pass: hours from now (0 = remove the pass, empty = leave it)",placeholder:p?String(Math.ceil(S(p)/3600)):""},o.max>1&&{key:"passLevel",type:"slider",label:"Pass level",min:1,max:o.max,value:p?.l??o.max}]})
if(!m)return s()
if(!a(e))return
if(!t.isValid)return r(e,"That player left - nothing was changed."),s()
const c=String(m.hours??"").trim(),f=Number(c)
if(c&&(!Number.isFinite(f)||f<0||f>d))return r(e,`Hours must be a number from 0 to ${d}. Nothing was changed.`),s()
T(t,n,Math.floor(m.level)),c&&A(t,n,m.passLevel??1,f),w(t)
const h=L(t,n)
return console.warn(`[SkyGen] ${e.name} set ${t.name}'s ${o.name} to level ${h}${c?`, pass ${f}h`:""}`),l(e,`${t.name}: ${o.name} is now ${h?`Level ${v(h)}`:"not owned"}${c?f>0?`, pass ${u(f)}h`:", no pass":""}.`),t!==e&&l(t,`An admin changed your §f${o.name}§a perk. §7(/perks)`),s()}(e,t,n.id,s))})),back:n}):(r(e,"That player is not online any more."),n())}