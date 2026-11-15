import{fmtMoney as e}from"../core/money.js"
import{err as t,info as o,menu as s,modal as n,ok as i}from"../core/ui.js"
import{CLASSES as r,classById as a}from"./data.js"
import{countDust as l,openForge as c}from"./forge.js"
import{regiveGear as u}from"./gear.js"
import{isGearWeapon as p,pieceName as d,staffSpellsText as f}from"./gear_pieces.js"
import{giveSigil as m,giveWeapon as h}from"./items.js"
import{openClassBounties as $,openClassQuests as v}from"./quests.js"
import{priceOf as y,priceTag as C}from"./prices.js"
import{classCfg as x,classPage as k,oathFlow as b,oathStatus as w,paidLocked as g,switchCost as j}from"./shrines.js"
import{abilityClass as I,abilityPool as S,activeAbilities as A,getClassId as B,getClassState as M,knownClasses as _,MAX_LEVEL as W,passiveAbility as F,setFreeWill as O,stateOf as N,xpForLevel as T}from"./state.js"
import{isTester as z}from"./testers.js"
import{classZoneOf as P}from"./zones.js"
import{openClassZone as Y}from"./zones_menu.js"
export const ICON="textures/items/nether_star"
export function xpBar(e,t){if(t>=W)return`§6${"|".repeat(20)} §fMAX`
const o=T(t),s=T(t+1),n=Math.max(0,Math.min(20,Math.floor((e-o)/(s-o)*20)))
return`§a${"|".repeat(n)}§7${"|".repeat(20-n)} §f${e-o}/${s-o} XP`}export function zoneButtonLine(e,t){return z(e)?"testers: every zone":P(t.id)?.tp?"members-only teleport":"not set up yet"}function L(){const t=Math.max(0,Number(x().switchCost)||0),o=r.map(e=>`${e.color}${e.name}${e.paid?` §d(supporter${y(e)?`, §6${y(e)}§d real money`:""})`:""}§7: ${e.shrine?.hint??"somewhere out there..."}`)
return`§fPick a class below: read its story, then Join. Your first class is free${t>0?`; switching later costs ${e(t)}`:""}.\n§7Supporter classes join once unlocked from the server store.\n\n§6Ancient Shrines§r\n§7Find a shrine to choose your class in person: every class has a hidden one. The first time you find a class's shrine it gives a one-time gift - class XP if it is your own class, that class's Upgrade Dust if not.\n\n§6Hints§r\n${o.join("\n\n")}`}function X(e,t){const o=a(t.id),s=A(e),n=F(e),i=new Set(o.abilities.map(e=>e.id)),r=[!t.unlocked.ability2&&"2nd ability - finish Act I",!t.unlocked.weapon&&"class weapon - finish Act II",!t.unlocked.passive&&"passive - finish Act II",!t.unlocked.title&&`title ${o.title} - finish Act III`].filter(Boolean),l=_(e).filter(e=>e!==t.id).map(t=>`${a(t).color}${a(t).name}§7 lvl ${N(e,t).level}`)
return[`§l${o.color}${o.name}§r §7${t.unlocked.title?o.title:o.role??""}`,`§7Level §f${t.level}§7/${W}\n${xpBar(t.xp,t.level)}`,...(o.lore??[]).map(e=>`§f${e}`),`§6Abilities§r\n${[...s,n].filter(Boolean).map(e=>function(e,t){const o=t?"":` §7(${I(e.id)?.name??"?"})`,s="passive"===e.kind?"passive":`${e.cooldown??"?"}s cooldown`
return`§e${e.name}${o} §7- ${s}\n§7${e.desc??""}`}(e,i.has(e.id))).join("\n")}`,f(o,t),r.length?`§6Still locked§r\n§7${r.join("\n")}`:"§6Every rank is unlocked.§r",l.length?`§7Kept oaths: ${l.join(", ")}`:""].filter(Boolean).join("\n\n")}export function openMyClass(t,o){const n=M(t)
if(!n)return openChooseClass(t,o)
const i=a(n.id),r=()=>openMyClass(t,o),f=j(t)
return s(t,{title:`${i.color}My Class`,body:X(t,n),buttons:[{text:"Class Quests\n§8the story acts",icon:"textures/items/book_writable",run:()=>v(t,r)},{text:"Bounties\n§8short jobs, perks",icon:"textures/items/paper",run:()=>$(t,r)},n.unlocked.weapon&&!p(i,i.weapon?.id)&&{text:"Class Weapon\n§8get it again",icon:"textures/items/iron_sword",run:()=>E(t,h(t),"Your class weapon is in your inventory.",r)},i.gear&&{text:"Class Armory\n§8get lost gear again",icon:"textures/items/iron_chestplate",run:()=>function(e,t){const o=u(e)
return E(e,o,`Back in your inventory: §f${(o.given??[]).map(d).join("§7, §f")}`,t)}(t,r)},{text:"Oath Sigil\n§8casts your abilities",icon:"textures/items/echo_shard",run:()=>E(t,m(t),"Your Oath Sigil is in your inventory.",r)},{text:`Class Forge\n§8${l(t,i.id)} ${i.name} Dust`,icon:"textures/blocks/anvil_top_damaged_0",run:()=>c(t,r)},{text:`Class Zone\n§8${zoneButtonLine(t,i)}`,icon:"textures/ui/worldsIcon",run:()=>Y(t,r)},i.freeWill&&{text:"§dFree Will Build\n§8choose your abilities",icon:ICON,run:()=>openFreeWill(t,r)},{text:"Switch Class\n§8"+(f>0?`costs ${e(f)}`:"free"),icon:"textures/ui/refresh",run:()=>openSwitchClass(t,r)}],back:o,closeText:o?void 0:"Close"})}function D(e,t,o,s){const n=g(e,t),i=B(e)&&_(e).includes(t.id)?` - lvl ${N(e,t.id).level}`:""
return{text:`${t.color}${t.name}${t.paid?` ${C(t)||"§d(paid)"}`:""}\n§8${t.role??"class"}${n?" - locked":i}`,icon:n?"textures/ui/lock":ICON,run:()=>openClassChoice(e,t,o,s)}}export function openChooseClass(e,t){if(M(e))return openSwitchClass(e,t)
const o=()=>openChooseClass(e,t)
return s(e,{title:"Choose a Class",body:L(),buttons:r.map(s=>D(e,s,o,()=>openMyClass(e,t))),back:t,closeText:t?void 0:"Close"})}export function openSwitchClass(t,o){const n=M(t)
if(!n)return openChooseClass(t,o)
const i=a(n.id),l=j(t),c=()=>openSwitchClass(t,o)
return s(t,{title:"Switch Class",body:`§7You are a ${i.color}${i.name}§7 (level §f${n.level}§7). Switching costs §f${l>0?e(l):"nothing"}§7.\n§7Every class keeps its progress: switch back later and you pick up where you left off.`,buttons:r.filter(e=>e.id!==n.id).map(e=>D(t,e,c,o??(()=>openMyClass(t)))),back:o,closeText:o?void 0:"Close"})}export function openClassChoice(e,t,o,n){const i=B(e),r=i!==t.id&&!g(e,t)
return s(e,{title:`${t.color}${t.name}`,body:`${k(t)}\n\n${w(e,t)}`,buttons:[r&&{text:`§l§a${i?"Switch to":"Join"} ${t.name}`,icon:ICON,run:async()=>await b(e,t,!0)?(n??(()=>openMyClass(e)))():openClassChoice(e,t,o,n)}],back:o,closeText:o?void 0:"Close"})}function E(e,o,s,n){return o.ok?i(e,s):t(e,o.error),n()}function J(e){return`${e.name} (${I(e.id)?.name??"?"})`}export async function openFreeWill(e,s){const r=M(e)
if(!r||!a(r.id).freeWill)return t(e,"Only Free Will classes choose their own abilities."),s?.()
const l=S(),c=A(e).map(e=>e.id),u=F(e),p=(e,t)=>Math.max(0,e.findIndex(e=>e.id===t)),d=[!r.unlocked.ability2&&"Slot 2 unlocks after Act I.",!r.unlocked.passive&&"The passive slot unlocks after Act II."].filter(Boolean),f=await n(e,{title:"Free Will Build",submit:"Save build",fields:[{key:"a1",type:"dropdown",label:`§7Pick from every class's abilities - never more than a free class has.${d.length?`\n§7${d.join(" ")}`:""}\n\n§fActive slot 1`,options:l.actives.map(J),value:p(l.actives,c[0])},r.unlocked.ability2&&{key:"a2",type:"dropdown",label:"§fActive slot 2",options:l.actives.map(J),value:p(l.actives,c[1])},r.unlocked.passive&&{key:"p",type:"dropdown",label:"§fPassive",options:l.passives.map(J),value:p(l.passives,u?.id)}]})
if(!f)return s?.()
const m=[l.actives[f.a1]?.id]
r.unlocked.ability2&&m.push(l.actives[f.a2]?.id)
const h=O(e,{actives:m,passive:r.unlocked.passive?l.passives[f.p]?.id:void 0})
return h.ok?(i(e,"Free Will build saved."),o(e,`Now: ${A(e).map(e=>`§f${e.name}`).join("§7, ")}${F(e)?`§7 + §f${F(e).name}`:""}`)):t(e,h.error),s?.()}