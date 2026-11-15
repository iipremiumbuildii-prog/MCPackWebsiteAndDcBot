import{ItemTypes as e,system as t,world as n}from"@minecraft/server"
import{command as r}from"../core/cmd.js"
import{getPlayerData as o,setPlayerData as s,Store as i}from"../core/db.js"
import{every as a,onBreakBefore as c,onInteractBefore as l,PRIORITY as m,safe as d,warnThrottled as f}from"../core/events.js"
import{canAfford as u,fmtMoney as h,takeMoney as p}from"../core/money.js"
import{isAdmin as $,requireAdmin as k}from"../core/perm.js"
import{confirm as g,err as y,flow as w,info as x,menu as b,ok as S}from"../core/ui.js"
import{floorVec as v,posKey as C,prettyId as A}from"../core/util.js"
import{CLASSES as T,classById as j}from"./data.js"
import{dustStack as I}from"./forge.js"
import{DUST_ID as F,forgeText as P}from"./forge_data.js"
import{staffSpellsText as M}from"./gear_pieces.js"
import{giveStack as _,SHRINE_TOOL_ID as L}from"./items.js"
import{openMyClass as D}from"./menu.js"
import{priceLine as Y}from"./prices.js"
import{relicLine as z}from"./relics_data.js"
import{SHRINE_FINDS_KEY as G}from"./reset.js"
import{addClassXp as O,emitClassEvent as N,getClassId as B,joinClass as E,stateOf as W}from"./state.js"
import{classZoneOf as Z}from"./zones.js"
export const PAID_TAG=e=>`classes:${e}`
const U={switchCost:1e4,paidText:"The {class} is a supporter class. Unlock it from the server store, then return here and swear the oath.",particles:!0,firstFindXp:200,firstFindDust:2},X=new i("class_cfg",()=>({})),J=new i("class_shrines",()=>({list:[]})),R=new i("class_pending",()=>({}))
export function classCfg(){return{...U,...X.data}}export function setClassCfg(e,t){X.data[e]=t,X.save()}export function listShrines(){return J.data.list.filter(e=>j(e.id))}export function shrineAt(e,t){const n=C(e,v(t))
return J.data.list.find(e=>C(e.dim,e)===n)}export function placeShrine(e,t,n,r=""){if(!j(n))return
const o=v(t),s=shrineAt(e,o)
return s?(s.id=n,s.block=r||s.block):J.data.list.push({id:n,dim:e,x:o.x,y:o.y,z:o.z,block:r}),J.save(),shrineAt(e,o)}export function removeShrine(e){if(!e)return!1
const t=C(e.dim,v(e)),n=J.data.list,r=n.findIndex(e=>C(e.dim,e)===t)
return!(r<0||(n.splice(r,1),J.save(),0))}const q=["I","II","III"]
export function statLines(e){return(e.stats??[]).map(e=>`§f${A(e.effect)} ${q[e.amplifier]??e.amplifier+1}`)}function H(e,t){const n="passive"===e.kind?"passive":`active, ${e.cooldown??"?"}s`
return`§e${e.name}§7 (${n})${t?` §8${t}`:""}\n§7${e.desc??""}`}export function classPage(e){const t=e.abilities.filter(e=>"active"===e.kind),n=e.abilities.find(e=>"passive"===e.kind)
return[`§l${e.color}${e.name}§r §7${e.title}${e.role?` §8- ${e.role}`:""}`,e.shrine?.name?`§o§7${e.shrine.name}§r`:"",...(e.lore??[]).map(e=>`§f${e}`),`§6Stats while sworn:§r\n${statLines(e).join("\n")||"§7none"}`,`§6Abilities:§r\n${[t[0]&&H(t[0],"from the oath"),t[1]&&H(t[1],"after Act I"),n&&H(n,"after Act II")].filter(Boolean).join("\n")}`,e.weapon?`§6Weapon:§r ${e.weapon.name}§r §8after Act II${z(e)}`:"",M(e),P(e),zoneText(e),e.freeWill?"§dFree Will:§7 choose your 2 actives and passive from every class's pool.":""].filter(Boolean).join("\n\n")}export function zoneText(e){const t=Z(e.id)
return t?.box&&t?.tp?`§6Class Zone:§7 yes - a ${e.name}-only area; members teleport there from My Class.`:t?.box?`§6Class Zone:§7 yes - a ${e.name}-only area (no teleport point yet).`:t?.tp?"§6Class Zone:§7 a teleport point for members (no members-only area marked yet).":"§6Class Zone:§7 not set up on this server yet."}export function paidLocked(e,t){return!!t.paid&&!e.hasTag(PAID_TAG(t.id))}export function switchCost(e){return B(e)?Math.max(0,Number(classCfg().switchCost)||0):0}export function swearOath(e,t){const r=j(t)
if(!r)return{ok:!1,error:"That class no longer exists."}
if(B(e)===t)return{ok:!1,error:`You are already sworn to the ${r.name}.`}
if(paidLocked(e,r))return{ok:!1,error:classCfg().paidText.replace(/\{class\}/g,r.name)}
const o=switchCost(e)
return o>0&&!p(e,o)?{ok:!1,error:`Switching class costs ${h(o)}.`}:(E(e,t),n.sendMessage(`§8[§bSkyGen§8]§r §f${e.name}§7 swore the oath of the ${r.color}${r.name}§7.`),{ok:!0,cost:o})}export function oathStatus(e,t){const n=B(e)
if(n===t.id)return"§aYou are sworn to this class."
if(paidLocked(e,t))return Y(t)
const r=j(n)
return r?`§7You are a ${r.color}${r.name}§7. Switching costs §f${h(switchCost(e))}§7; your ${r.name} progress is kept.`:"§7Swear the oath to join. You can switch later, for a price."}export function openShrine(e,t){const n=j(t.id)
if(!n)return
N(e,"visit_shrine",{id:n.id})
const r=claimFirstFind(e,n),o=B(e),s=paidLocked(e,n)
return b(e,{title:`${n.color}${n.shrine?.name??n.name}`,body:`${classPage(n)}\n\n${oathStatus(e,n)}${r?`\n\n${r}`:""}`,buttons:[o===n.id&&{text:"§lMy Class",icon:"textures/items/book_writable",run:()=>D(e)},o!==n.id&&!s&&{text:"§l§aSwear the Oath",icon:"textures/items/nether_star",run:()=>oathFlow(e,n)}],closeText:"Close"})}export async function oathFlow(e,t,n=!1){const r=(t,n)=>(t(e,n),!1),o=B(e),s=switchCost(e)
if(o){const n=j(o)
if(s>0&&!u(e,s))return r(y,`Switching class costs ${h(s)}.`)
const i=`§7Leave the ${n.color}${n.name}§7 for the ${t.color}${t.name}§7${s>0?` for §f${h(s)}§7`:""}?\n\n§7Your ${n.name} progress (level §f${W(e,o).level}§7) is kept: swear its oath again, at its shrine or from My Class, to go back.`
if(!await g(e,"Switch Class?",i,"Swear","Cancel"))return r(x,"You keep your oath.")}else if(n){const n=Math.max(0,Number(classCfg().switchCost)||0),o=`§7Swear the oath of the ${t.color}${t.name}§7, ${t.title}?\n\n§7Your first class is free. ${n>0?`Switching later costs §f${h(n)}§7`:"Switching later is free"}, and every class keeps its progress.`
if(!await g(e,"Join Class?",o,"Join","Cancel"))return r(x,"You stay classless for now.")}const i=swearOath(e,t.id)
return i.ok?(S(e,`You are now a ${t.color}${t.name}§a, ${t.title}.${n?"":" Open §fMy Class§a in the menu."}`),!0):r(y,i.error)}function K(e){const t=o(e,G,[])
return Array.isArray(t)?t:[]}export function shrineFound(e,t){return K(e).includes(t)}export function claimFirstFind(t,n){if(!n||shrineFound(t,n.id))return""
const r=classCfg()
let o
if(B(t)===n.id){const e=Math.max(0,Math.floor(Number(r.firstFindXp)||0))
e>0&&O(t,e),o=`+${e} class XP`}else{const s=Math.max(1,Math.min(64,Math.floor(Number(r.firstFindDust)||1))),i=function(t,n){if(e.get(F(t)))try{return I(t,n)}catch(e){return void f("classes.shrine.dust",e)}}(n.id,s)
if(!i)return""
_(t,i),o=`${s} ${n.color}${n.name} Dust§a`}return s(t,G,[...K(t),n.id]),S(t,`First find! The ${n.color}${n.name}§a shrine gives you ${o}.`),`§aFirst find! §f${o.replace(/§a$/,"")}§a - a one-time gift.`}function Q(){if(!classCfg().particles)return
const e=listShrines()
if(!e.length)return
const t=n.getAllPlayers()
for(const r of e){if(!t.some(e=>e.dimension.id===r.dim&&(e.location.x-r.x)**2+(e.location.y-r.y)**2+(e.location.z-r.z)**2<576))continue
const e=j(r.id),o=e.cosmetic?.particle||"minecraft:endrod"
try{const e=n.getDimension(r.dim)
for(let t=0;t<2;t++)e.spawnParticle(o,{x:r.x+.2+.6*Math.random(),y:r.y+1.1+.6*Math.random(),z:r.z+.2+.6*Math.random()})}catch(e){f("classes.shrine.particles",e)}}}l(m.WAND,e=>{if(e.itemStack?.typeId!==L||!$(e.player))return!1
if(e.cancel=!0,!e.isFirstEvent)return!0
const n=e.player,r=e.block.dimension.id,o=v(e.block.location),s=e.block.typeId
return t.run(()=>w(n,e=>async function(e,t,n,r){if(!k(e))return
const o=shrineAt(t,n),s=`§f${A(r)}§7 at §f${n.x} ${n.y} ${n.z}`
return b(e,{title:"Shrine Tool",body:o?`${s}\n§7is the shrine of ${j(o.id)?.name??o.id}. Pick a class to change it.`:`${s}\n§7Pick the class whose Ancient Shrine this block becomes.`,buttons:[...T.map(o=>({text:`${o.color}${o.name}${o.paid?" §d(paid)":""}`,run:()=>{if(k(e))return placeShrine(t,n,o.id,r),S(e,`That block is now the ${o.color}${o.name}§a's Ancient Shrine.`)}})),o&&{text:"§cRemove this shrine",run:()=>{if(k(e))return removeShrine(o)?S(e,"Shrine removed (the block stays, as an ordinary block)."):y(e,"That shrine was already removed.")}}],closeText:"Cancel"})}(e,r,o,s))),!0},"classes.shrineTool"),l(m.TOOLS,e=>{const n=shrineAt(e.block.dimension.id,e.block.location)
if(!n||!j(n.id))return!1
if(e.cancel=!0,!e.isFirstEvent)return!0
const r=e.player
return t.run(()=>w(r,e=>openShrine(e,n))),!0},"classes.shrine"),c(m.TOOLS,e=>{const n=shrineAt(e.block.dimension.id,e.block.location)
if(!n)return!1
const r=e.player
if($(r)){const o=e.block.dimension,s=v(e.block.location),i=e.block.typeId
return t.runTimeout(()=>{let e
try{e=o.getBlock(s)?.typeId}catch{e=void 0}if(void 0===e||e===i)return
const t=j(n.id)
removeShrine(n)&&x(r,`The ${t?.name??n.id} Ancient Shrine was removed with its block.`)},1),!1}return e.cancel=!0,t.run(()=>y(r,"An Ancient Shrine cannot be broken.")),!0},"classes.shrine.break")
export function unlockPaidClass(e,t){return e.hasTag(PAID_TAG(t.id))?{ok:!0,already:!0}:e.addTag(PAID_TAG(t.id))?(S(e,`You unlocked the ${t.color}${t.name}§a! Find its Ancient Shrine and swear the oath.`),{ok:!0,already:!1}):{ok:!1,already:!1}}export function classGive(e,t){const r=String(e??"").replace(/^@/,"").replace(/"/g,"").trim(),o=j(String(t??"").trim().toLowerCase())
if(!r)return{ok:!1,msg:"Usage: /classgive <player> <class>"}
if(!o)return{ok:!1,msg:`No class "${t}". Classes: ${T.map(e=>e.id).join(", ")}`}
const s=function(e){const t=String(e).toLowerCase()
return n.getAllPlayers().find(e=>e.name.toLowerCase()===t)}(r)
if(!s){const e=r.toLowerCase(),t=R.data[e]??[]
return t.includes(o.id)||t.push(o.id),R.data[e]=t,R.flush(),{ok:!0,msg:`${r} is offline: they get the ${o.name} unlock when they next join.`}}const i=unlockPaidClass(s,o)
return i.already?{ok:!0,msg:`${s.name} already has the ${o.name} unlock.`}:i.ok?{ok:!0,msg:`${s.name} can now join the ${o.name}${o.paid?"":" (a free class - no unlock was needed)"}.`}:{ok:!1,msg:`The ${o.name} unlock tag could not be added to ${s.name}.`}}r({name:"classgive",description:"Unlock a paid class for a player (adds the classes:<class> tag)",permission:"admin",console:!0,params:[{name:"player",type:"string"},{name:"class",type:"string"}]},(e,t,n)=>{const r=classGive(t,n)
return r.ok?e.player?e.reply(r.msg):void console.warn(`[SkyGen] /classgive: ${r.msg}`):e.fail(r.msg)})
export function initShrines(){n.afterEvents.playerSpawn.subscribe(d("classes.pending",e=>{e.initialSpawn&&function(e){const t=e.name.toLowerCase(),n=R.data[t]
if(n){delete R.data[t],R.flush()
for(const t of n)j(t)&&!e.hasTag(PAID_TAG(t))&&(e.addTag(PAID_TAG(t)),S(e,`You unlocked the ${j(t).color}${j(t).name}§a! Find its Ancient Shrine and swear the oath.`))}}(e.player)})),a(30,"classes.shrineParticles",Q),n.beforeEvents.explosion.subscribe(d("classes.shrine.explosion",e=>{if(!J.data.list.length)return
const t=e.dimension.id,n=e.getImpactedBlocks(),r=n.filter(e=>!shrineAt(t,e.location))
r.length!==n.length&&e.setImpactedBlocks(r)}))}