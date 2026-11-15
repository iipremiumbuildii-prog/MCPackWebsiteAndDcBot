import{BlockTypes as e,world as n}from"@minecraft/server"
import{command as t,usageOf as r}from"../core/cmd.js"
import{warnThrottled as o}from"../core/events.js"
import{flow as i,info as s,ok as a}from"../core/ui.js"
import{clamp as l,commas as m,parsePosKey as p,prettyId as c,vecStr as f,withNamespace as d}from"../core/util.js"
import{invalidateBlockCache as y}from"../eco/blocks.js"
import{myGens as g}from"./admin.js"
import{eggName as u}from"./eggs.js"
import{tierSuffix as h}from"../core/genitem.js"
import{baseTicks as $,fmtSecs as v,tierOf as b}from"./levels.js"
import{giveEggs as j}from"./place.js"
import{ensureBlockType as w,findBlockType as k,getGenType as x,getGenTypes as G,refuseReason as M}from"./registry.js"
import{addTrust as N,deleteGenByKey as L,genKeys as A,getGenByKey as D,gensOf as S,removeTrust as T}from"./storage.js"
function C(e,n){if(Math.abs(e.length-n.length)>3)return 99
let t=Array.from({length:n.length+1},(e,n)=>n)
for(let r=1;r<=e.length;r++){const o=[r]
for(let i=1;i<=n.length;i++)o[i]=Math.min(t[i]+1,o[i-1]+1,t[i-1]+(e[r-1]===n[i-1]?0:1))
t=o}return t[n.length]}export function suggestGenNames(n){const t=String(n??"").toLowerCase().replace(/^minecraft:/,"")
if(!t)return[]
const r=new Set(G().map(e=>e.id))
for(const n of e.getAll())M(n.id)||r.add(n.id.startsWith("minecraft:")?n.id.slice(10):n.id)
const o=[]
for(const e of r){const n=e.startsWith(t)?0:e.includes(t)?1:1+C(t,e)
n<=3&&o.push({n:e,score:n})}return o.sort((e,n)=>e.score-n.score||e.n.length-n.n.length||e.n.localeCompare(n.n)),o.slice(0,5).map(e=>e.n)}export function resolveGenName(n){const t=String(n??"").trim().toLowerCase(),r=x(t)
if(r&&!r.deleted)return{type:r}
const o=d(t)
if(!e.get(o)){const e=suggestGenNames(t)
return{error:`"§f${n}§c" is not a gen type or a block.${e.length?` Did you mean: §f${e.join("§c, §f")}§c?`:""}`}}const i=M(o)
if(i)return{error:i}
const s=!!k(o),a=w(o)
return a?(s||y(),{type:a,created:!s}):{error:`§f${c(o)}§c could not be made a gen.`}}function R(e){try{const{dimId:t,pos:r}=p(e),o=n.getDimension(t),i=o.heightRange
if(r.y<i.min||r.y>i.max)return!1
const s=o.getBlock(r)
return!(!s||s.isAir||(s.setType("minecraft:air"),0))}catch(e){return o("gens.clearBlock",e),!1}}t({name:"gens",description:"Your gens: how many, what kind and where."},e=>{e.player&&i(e.player,e=>g(e,void 0))}),t({name:"gentrust",description:"Let another player mine every gen you own.",params:[{name:"player",type:"player"}]},(e,n)=>{const t=e.player
if(!t)return
let r=0
for(const e of n??[])e.id!==t.id&&N(t.id,e.id,e.name)&&(r++,s(e,`§f${t.name}§7 trusted you with their gens.`))
r?a(t,`Trusted §f${r}§a player${1===r?"":"s"}.`):e.fail("Nobody new to trust there.")}),t({name:"genuntrust",description:"Stop another player from mining your gens.",params:[{name:"player",type:"player"}]},(e,n)=>{const t=e.player
if(!t)return
let r=0
for(const e of n??[])T(t.id,e.id)&&r++
r?a(t,`Removed §f${r}§a player${1===r?"":"s"} from your trust list.`):e.fail("They were not trusted. Offline players can be removed from /gens » Trusted players.")}),t({name:"givegen",description:"Give gen eggs: a gen type id, or any block name (it becomes a gen type).",permission:"admin",params:[{name:"type",type:"string"},{name:"amount",type:"int",optional:!0},{name:"player",type:"player",optional:!0}]},(e,n,t,o)=>{const i=o?.length?o:e.player?[e.player]:[]
if(!i.length)return e.fail(`${r("givegen")} - name a player when running from the console.`)
const a=resolveGenName(n)
if(a.error)return e.fail(a.error)
const m=a.type,p=l(Math.floor(t??1),1,64),c=u(m,m.id)
for(const e of i)e.isValid&&(j(e,m.id,p),s(e,`You received §f${p}x ${c}§7.`))
a.created&&e.reply(`Made §f${m.block}§7 a gen type: id §f${m.id}§7, miner time = the default, egg not sold in the shop yet (Admin > Gens > Make any block a gen to change that).`),e.reply(`Gave §f${p}x ${c}§7 to §f${i.length}§7 player(s).`)}),t({name:"gentypes",description:"List every gen type id.",permission:"admin"},e=>{const n=G().map(e=>{const n="drop"===e.mode?`${v(e.interval)}s drop`:`${v($(e))}s${e.defaultDelay?" default":""}`
return`§8- §f${e.id}§7 ${e.name} §8(${e.mode}, ${n}${e.enabled?"":", disabled"})`})
e.reply(`§f${n.length}§7 gen types:\n${n.join("\n")}`)}),t({name:"removegens",description:"Delete every gen a player owns.",permission:"admin",params:[{name:"player",type:"player"}]},(e,n)=>{let t=0,r=0
for(const e of n??[])for(const n of S(e.id))R(n.key)&&r++,L(n.key)&&t++
e.reply(`Removed §f${m(t)}§7 gens (§f${m(r)}§7 blocks were loaded and cleared).`)}),t({name:"gensnear",description:"List the gens around you.",permission:"admin",params:[{name:"radius",type:"int",optional:!0}]},(e,n)=>{const t=e.player
if(!t)return
const r=l(Math.floor(n??16),1,128),o=t.location,i=t.dimension.id,s=[]
for(const e of A()){const{dimId:n,pos:t}=p(e)
if(n!==i)continue
const a=t.x+.5-o.x,l=t.z+.5-o.z,m=t.y+.5-o.y,c=Math.sqrt(a*a+m*m+l*l)
if(c>r)continue
const f=D(e)
f&&s.push({dist:c,rec:f,pos:t})}if(s.sort((e,n)=>e.dist-n.dist),!s.length)return e.reply(`No gens within §f${r}§7 blocks.`)
const a=s.slice(0,25).map(e=>`§8- §f${x(e.rec.t)?.name??c(e.rec.t)}${h(b(e.rec))}§7 ${f(e.pos)} §8(${e.dist.toFixed(1)}m, ${e.rec.n??"public"})`)
e.reply(`§f${s.length}§7 gens within §f${r}§7 blocks:\n${a.join("\n")}${s.length>25?"\n§8...and more":""}`)})
