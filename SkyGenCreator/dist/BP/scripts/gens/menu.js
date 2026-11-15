import{system as e,world as t}from"@minecraft/server"
import{onInteractBefore as n,PRIORITY as o}from"../core/events.js"
import{fmtMoney as r,getMoney as i}from"../core/money.js"
import{isAdmin as s}from"../core/perm.js"
import{confirm as a,err as u,flow as c,info as l,menu as m,modal as p,ok as d}from"../core/ui.js"
import{commas as h,posKey as f,prettyId as $,vecStr as y}from"../core/util.js"
import{getPrice as x}from"../eco/prices.js"
import{tierFactor as g}from"../core/genitem.js"
import{buyAutoMiner as v,buyLevel as w,buyStorage as b,claimStorage as M,clearBlock as k,evolveTier as S,pickUpGen as T,setBlock as _,toggleAutoMiner as j}from"./actions.js"
import{accrue as A,autoMinerCost as L,canEvolve as F,capacityOf as C,genLabel as E,genOpts as N,levelCost as V,levelOf as G,machineTicks as O,minerOn as D,minerSeconds as I,productOf as X,resetAccrual as z,storageCost as B,storageLevelOf as P,storedOf as R,tierBonusText as W,tierCost as U,tierOf as Y,usesStorage as q}from"./levels.js"
import{brokeRecently as H}from"./mine.js"
import{genOwnerName as J}from"./owner.js"
import{eggTypeOf as K,getGenType as Q,getGenTypes as Z,placedBlockOf as ee}from"./registry.js"
import{addTrust as te,deleteGen as ne,getGen as oe,getTrust as re,markDirty as ie,removeTrust as se,setGen as ae}from"./storage.js"
import{requiredTool as ue,toolText as ce}from"./tools.js"
const le=/(^|_)(pickaxe|axe|shovel|hoe)$/
export async function trustMenu(e,n){const o=re(e.id),r=o.map(e=>({text:`§c✖ §f${e.n}`,icon:"textures/ui/icon_trash",run:async t=>{await a(t,"Remove trust",`Stop §f${e.n}§r from mining your gens?`)&&(se(t.id,e.i),d(t,`§f${e.n}§a can no longer mine your gens.`)),await trustMenu(t,n)}}))
r.unshift({text:"§a+ Trust a player",icon:"textures/items/paper",run:async e=>{const o=t.getAllPlayers().filter(t=>t.id!==e.id&&!re(e.id).some(e=>e.i===t.id))
if(!o.length)return l(e,"Nobody else is online to trust.")
const r=await p(e,{title:"Trust a player",fields:[{key:"who",type:"dropdown",label:"They may mine every gen you own",options:o.map(e=>e.name)}]})
if(!r)return trustMenu(e,n)
const i=o[r.who]
i&&te(e.id,i.id,i.name)&&d(e,`§f${i.name}§a can now mine your gens.`),await trustMenu(e,n)}}),await m(e,{title:"Trusted players",body:o.length?"§7They can mine every gen you own.":"§7You have not trusted anyone yet.",buttons:r,back:n})}async function me(t,n,o,r){const i=oe(n,o)
if(!i)return u(t,"That gen is gone.")
const c=!!i.o&&i.o===t.id,l=s(t)
await m(t,{title:"More",body:"§7Everything that is not a purchase.",buttons:[c&&{text:"Trusted players",icon:"textures/items/paper",run:e=>trustMenu(e,e=>me(e,n,o,r))},l&&{text:"§cAdmin tools",icon:"textures/ui/op",run:t=>async function(t,n,o,r){const i=f(n,o),s=oe(n,o)
if(!s)return u(t,"That gen is gone.")
const c=Q(s.t),l=R(s)
await m(t,{title:"§cAdmin: gen",body:`§7${y(o)} §7| §7${E(s,c)}\n§7Owner §f${J(s)??"§7nobody"}\n§7Stored §f${h(l)}`,buttons:[{text:"Change type",icon:"textures/ui/hammer_l",run:async t=>{const r=Z().filter(e=>e.enabled),c=await p(t,{title:"Change gen type",fields:[{key:"t",type:"dropdown",label:"New type",options:r.map(e=>e.name)}]})
if(!c)return
const m=r[c.t]
if(m&&(!(l>0)||await a(t,"Storage first",`This gen holds §f${h(l)}§r items of the old product. Changing type discards them. Continue?`))){if(!_(n,o,ee(m)))return u(t,"Could not change that block.")
s.t=m.id,delete s.r,delete s.c,z(s),"drop"===m.mode?s.d=e.currentTick+m.interval:delete s.d,ie(i),d(t,`Now a §f${m.name}§a gen.`)}}},{text:"§cDelete this gen",icon:"textures/ui/icon_trash",run:async e=>{await a(e,"Delete gen","Remove the block and the record? No egg is returned.")&&(k(n,o,c),ne(n,o),d(e,"Gen deleted."))}}],back:r})}(t,n,o,e=>me(e,n,o,r))}],back:r})}function pe(e,t,n,o,i){const s=e=>e>=10?String(Math.round(e)):e.toFixed(1),a=t=>n?I(e,t,i):O(e,t,i)/20
return`§7${r(o)} · ${s(a(t))}s→${s(a(t+1))}s`}function de(e,t,n,o){const s=q(t,n),a=X(n),u=Y(t),c=x(a.id),l=[`§7Owner: §f${J(t)??"unknown"}`]
if(s){const e=`${X(n).amount} every ${I(n,G(t),u).toFixed(1)}s`,r=t.m?D(t)?"§aON":"§cOFF":"§7not installed"
l.push(`§7Auto Miner: ${r} §7(${e}, level ${G(t)}/${o.maxLevel})`),D(t)&&l.push("§7It mines for you - the block stays. Switch it off to mine by hand."),l.push(`§7Storage: §f${h(R(t))}§7/§f${h(C(t,o))}`)}else l.push(`§7Drops: §f${X(n).amount} every ${m=O(n,G(t),u),(m/20).toFixed(1)}s §7(level ${G(t)}/${o.maxLevel})`)
var m
u>1?l.push(`§7Tier: §aV${u} §7(drops sell ${W(u)}, Auto Miner ${W(u)} faster)`):o.maxTier>1&&G(t)<o.maxLevel&&l.push(`§7At level ${o.maxLevel} it can Evolve to V2 (${W(2)} sell and speed).`)
const p=c>0?`${r(Math.round(c*g(u)*100)/100)}${u>1?` §7(${W(u)})`:""}`:"no sell price"
l.push(`§7Each: §f${p} §7(${$(a.id)})`)
const d="drop"!==n?.mode?ue(n?.block):void 0
return d&&l.push(`§7Mine with: §f${ce(d)}`),s&&l.push(`§7(Slot L${P(t)}/${o.maxStorageLevel})`),l.push(`§7Cash: §f${r(i(e))}`),n?.deleted&&l.push("§7This gen type has been retired."),l.join("\n")}export async function openGenMenu(e,t,n){const o=f(t,n),c=oe(t,n)
if(!c)return
A(c,o)
const l=Q(c.t),p=N(),d=s(e),$=!!c.o&&c.o===e.id,y=$||d,x=q(c,l),g=G(c),k=P(c),_=R(c),C=Y(c),O=e=>openGenMenu(e,t,n),X=e=>async t=>{await e(t),await O(t)},z=[],H=x?"Miner Speed":"Drop Speed"
y&&(x&&c.m&&z.push({text:D(c)?"§aAuto Miner: ON\n§7tap to switch off":"§cAuto Miner: OFF\n§7tap to switch on",icon:"textures/ui/hammer_l",run:X(e=>j(e,t,n))}),g<p.maxLevel?z.push({text:`§a${H} L${g+1}\n${pe(l,g,x,V(l,g),C)}`,icon:"textures/items/sugar",run:X(e=>w(e,t,n))}):z.push({text:`§7${H} MAX (${g}/${p.maxLevel})`,run:O}),F(c,p)?z.push({text:`§aEvolve to V${C+1}\n§7${r(U(l,C))}`,icon:"textures/items/experience_bottle",run:X(e=>async function(e,t,n){const o=oe(t,n)
if(!o)return u(e,"That gen is gone.")
const s=Q(o.t),c=N(),l=Y(o)
if(!F(o,c))return
const m=l+1,p=U(s,l),d=q(o,s)?`\n§7Auto Miner: every §f${I(s,G(o),l).toFixed(1)}s§7 → §a${I(s,G(o),m).toFixed(1)}s`:"",h=`Evolve this §f${E(o,s)}§r to §aV${m}§r for §f${r(p)}§r?\n\n§7Drops sell for §a${W(m)}§7 (now ${l>1?W(l):"+0%"})\n§7Auto Miner runs §a${W(m)}§7 faster${d}\n\n§7It stays the same gen: level, storage slot and Auto Miner are kept.`+(R(o)>0?"\n§7What is in storage now is claimed first.":"")+`\n\n§7Cash: §f${r(i(e))}`
await a(e,`Evolve to V${m}`,h,"Evolve")&&await S(e,t,n,{tier:l,cost:p})}(e,t,n))}):p.maxTier>1&&C>=p.maxTier&&z.push({text:`§7Tier MAX (V${C})`,run:O}),x&&(k<p.maxStorageLevel?z.push({text:`§aStorage L${k+1}\n§7${h(p.storageBase*Math.pow(2,k+1))} · ${r(B(l,k))}`,icon:"textures/ui/icon_book_writable",run:X(e=>b(e,t,n))}):z.push({text:`§7Storage MAX (L${k}/${p.maxStorageLevel})`,run:O}),c.m||z.push({text:`§aBuy Auto Miner\n§7${r(L(l))}`,icon:"textures/ui/hammer_l",run:X(e=>v(e,t,n))}))),$&&x&&z.push({text:"§aClaim Storage\n§7"+(_>0?`${h(_)} items`:"nothing yet"),icon:"textures/ui/icon_recipe_item",run:X(e=>M(e,t,n))}),y&&(z.push({text:"§cPick Up Generator",icon:"textures/ui/icon_trash",run:e=>T(e,t,n)}),z.push({text:"More...",icon:"textures/ui/settings_glyph_color_2x",run:e=>me(e,t,n,O)})),z.push({text:"Close"}),await m(e,{title:E(c,l),body:de(e,c,l,p),buttons:z})}n(o.GENS,t=>{if(!t.isFirstEvent)return!1
const n=t.itemStack
if(n&&(K(n)||n.typeId.startsWith("sg:gen_")))return!1
if(function(e){return!!e&&le.test(String(e.typeId).split(":").pop()??"")}(n)&&!t.player.isSneaking)return!1
const o=t.block.dimension,r=t.block.location
if(!oe(o,r))return!1
t.cancel=!0
const i=t.player,s=f(o,r)
return e.runTimeout(()=>{i.isValid&&!H(i.id,s)&&c(i,e=>openGenMenu(e,o,{x:r.x,y:r.y,z:r.z}))},4),!0},"gens.menu")
