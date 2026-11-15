import{world as o}from"@minecraft/server"
import{warnThrottled as e}from"../core/events.js"
import{addMoney as t,fmtMoney as r}from"../core/money.js"
import{addStat as s}from"../core/stats.js"
import{PREFIX as n,sound as a}from"../core/ui.js"
import{prettyId as i}from"../core/util.js"
import{classById as m}from"../classes/data.js"
import{dustStack as d}from"../classes/forge.js"
import{getClassId as c}from"../classes/state.js"
import{bossConfig as p}from"./config.js"
import{bossById as f,dustFor as l,MIN_PLAYER_DAMAGE as u,MIN_SHARE as h,moneyFor as y,pct as $,sharesOf as g,unpaidReason as v}from"./data.js"
import{rollBeginnerItems as M}from"./loot_data.js"
import{creditSlayer as j}from"./slayers.js"
const b={void:"fell into the void before it was beaten.",unearned:`was mostly beaten by something else (lava, golems...) - players must deal ${Math.round(100*u)}% of its damage.`}
export function dustStacks(o,e){const t=[]
for(let r=Math.max(0,Math.floor(e));r>0;r-=64)t.push(d(o,Math.min(r,64)))
return t}export function giveOrDrop(o,t){let r
try{r=o.getComponent("minecraft:inventory")?.container}catch{r=void 0}let s=0
for(const n of t){let t=n
if(r)try{t=r.addItem(n)}catch{t=n}if(t)try{o.dimension.spawnItem(t,o.location),s+=t.amount}catch(o){e("bosses.drop",o)}}return s}function k(o){const e="string"==typeof o.nameTag&&o.nameTag?o.nameTag:i(o.typeId)
return`§f${o.amount>1?`${o.amount}x `:""}${e}§r`}export function payFight(t){const r=f(t?.boss),s=r&&p(r.id)
if(!r||!s?.on)return[]
const a=g(t.dmg),i=function(){try{return new Map(o.getAllPlayers().map(o=>[o.id,o]))}catch{return new Map}}(),m=a.length,d=v(t),c=[]
for(const o of a){const t={id:o.id,rank:o.rank,share:o.share,dust:0,items:[],money:0,dropped:0}
c.push(t)
const a=i.get(o.id)
if(a?.isValid)if(d)t.skipped=d,a.sendMessage(`${n}${r.color}§l${r.name}§r§7 ${b[d]} No drops this time.`)
else try{w(a,r,s,o,m,t)}catch(o){e("bosses.payout.player",o)}else t.skipped="offline"}return c}export function lowPct(o){const e=Math.round(100*h),t=Math.min(Math.floor(100*(Number(o)||0)+1e-9),e-1)
return t<1?"<1%":`${t}%`}function w(o,i,d,p,f,u){const g=!(p.share>=h),v=`${n}${i.color}§l${i.name}§r§6 slain!§r §7Your damage: §f${g?lowPct(p.share):$(p.share)}§7 (#${p.rank} of ${f}).`
if(g)return u.skipped="low",void o.sendMessage(`${v} §7Under ${Math.round(100*h)}%, so no drops this time.`)
s(o,"bosskills",1)
try{j(o,i.id)}catch(o){e("bosses.slayers",o)}const b=c(o),w=b?m(b):void 0
if(!w){const e=y(d.money,p.share)
return e>0&&t(o,e),u.money=e,o.sendMessage(`${v}${e>0?` §7Reward: §a${r(e)}§7.`:""} §eChoose a class in §fMy Class§e and bosses drop class dust and gear for you.`),void a(o,"random.levelup")}u.classId=w.id
const I=l(d.pool,p.share),x=dustStacks(w.id,I),D=function(o,t){try{const e=M(o,t)
return(Array.isArray(e)?e:e?[e]:[]).filter(o=>o&&"string"==typeof o.typeId&&o.amount>0)}catch(o){return e("bosses.loot",o),[]}}(w.id,p.share)
u.dust=I,u.items=D.map(o=>o.typeId),u.dropped=giveOrDrop(o,[...x,...D])
const A=[`§f${I} ${w.color}${w.name} Dust§r`,...D.map(k)]
o.sendMessage(`${v} §7Drops: ${A.join("§7, ")}§7.${u.dropped?" §e(Inventory full - the rest is at your feet.)":""}`),a(o,"random.levelup")}