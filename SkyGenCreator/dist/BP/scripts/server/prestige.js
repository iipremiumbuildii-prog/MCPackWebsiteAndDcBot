import{world as e}from"@minecraft/server"
import{command as t}from"../core/cmd.js"
import{getPlayerData as r,setPlayerData as n,Store as o}from"../core/db.js"
import{fmtMoney as i,getMoney as s,setMoney as a}from"../core/money.js"
import{isAdmin as l,requireAdmin as p}from"../core/perm.js"
import{confirm as u,err as g,flow as f,menu as m,modal as c,ok as d}from"../core/ui.js"
import{clamp as b,floorMoney as x,template as k}from"../core/util.js"
import{addNameTagPart as P,applyPrefix as v,getRank as y,listRanks as h,setPlayerRank as $}from"../eco/ranks.js"
import{addSellMultiplierSource as N}from"../eco/sell.js"
import{intOr as S,oneLine as L}from"./common.js"
export const PRESTIGE_DEFAULTS={enabled:!0,max:10,bonus:.1,keep:0,prefix:"§d[P{level}]§r "}
const E=new o("server_prestige",()=>({})),M=new Map
export function prestigeCfg(){return{...PRESTIGE_DEFAULTS,...E.data}}export function prestigeLevel(e){let t=M.get(e.id)
if(void 0===t){const n=Number(r(e,"prestige",0))
t=Number.isFinite(n)?Math.max(0,Math.floor(n)):0,M.set(e.id,t)}return t}export function setPrestigeLevel(e,t){const r=Math.max(0,Math.floor(Number(t)||0))
return n(e,"prestige",r),M.set(e.id,r),v(e),r}export function prestigeMultiplier(e){const t=prestigeLevel(e)
if(!t)return 1
const r=Number(prestigeCfg().bonus)
return 1+(Number.isFinite(r)&&r>0?r:0)*t}export function prestigeTag(e){const t=prestigeLevel(e)
return t>0?k(prestigeCfg().prefix,{level:String(t)}):""}export function prestigeCheck(e){const t=prestigeCfg()
if(!t.enabled)return{ok:!1,error:"Prestige is turned off on this server."}
const r=h()
if(r.length<2)return{ok:!1,error:"The rank ladder needs at least two ranks before anyone can prestige."}
const n=r[r.length-1]
if(y(e).id!==n.id)return{ok:!1,error:`Reach ${n.name}§r (the top rank) to prestige.`}
const o=Math.max(0,Math.floor(Number(t.max)||0))
return o>0&&prestigeLevel(e)>=o?{ok:!1,error:`You are already at the highest prestige (P${o}).`}:{ok:!0,next:prestigeLevel(e)+1}}export function doPrestige(t){const r=prestigeCheck(t)
if(!r.ok)return r
const n=b(Number(prestigeCfg().keep)||0,0,100),o=x(s(t)*n/100)
a(t,o,"prestige"),$(t,h()[0].id)
const i=setPrestigeLevel(t,r.next)
return e.sendMessage(`§d§l[PRESTIGE]§r §f${t.name}§7 reached §dPrestige ${i}§7!`),{ok:!0,level:i,kept:o}}N(prestigeMultiplier),P(e=>{const t=prestigeTag(e)
return t?{before:t}:void 0})
export function initPrestige(){e.afterEvents.playerLeave.subscribe(e=>M.delete(e.playerId))}function T(e){return"x"+Math.round(100*e)/100}export function openPrestige(e,t){const r=prestigeCfg(),n=prestigeLevel(e),o=prestigeCheck(e),a=Math.max(0,Number(r.bonus)||0),l=h()[0],p=["§7Your prestige: §d"+(n?`P${n}`:"none yet"),`§7Prestige sell bonus: §f${T(1+a*n)}`,o.ok?`§7After prestiging: §dP${o.next}§7, sell bonus §f${T(1+a*o.next)}`:`§c${o.error}`,"",`§7Prestiging puts you back to §f${l?.name??"the first rank"}§7 and your money to §f${r.keep}%§7 (${i(x(s(e)*b(Number(r.keep)||0,0,100)/100))} of ${i(s(e))}). The bonus and the tag are permanent.`].join("\n")
return m(e,{title:"Prestige",body:p,buttons:[o.ok&&{text:`§d§lPrestige to P${o.next}`,icon:"textures/items/nether_star",run:async()=>{if(!await u(e,"Prestige",`Reset your rank to ${l?.name??"the first rank"}§r and your money to ${r.keep}% for Prestige ${o.next}?`,"Prestige"))return t?.()
const n=doPrestige(e)
return n.ok?(d(e,`You are now Prestige ${n.level}!`),t?.()):g(e,n.error)}}],back:t})}export function openPrestigeAdmin(t,r){if(!l(t))return g(t,"Admins only.")
const n=prestigeCfg(),o=()=>openPrestigeAdmin(t,r),i=h(),s=i[i.length-1]
return m(t,{title:"Prestige",body:`§7Status: ${n.enabled?"§aon":"§coff"}§7 · unlocked at §f${s?.name??"?"}§7 · max §f${n.max>0?`P${n.max}`:"none"}\n§7Bonus: §f+${n.bonus}§7 sell multiplier per level · money kept: §f${n.keep}%\n§7Players use §f/prestige§7 or the menu (Economy). Scoreboard value: §f{prestige}`,buttons:[{text:"Settings",icon:"textures/ui/settings_glyph_color_2x",run:()=>async function(t,r){const n=prestigeCfg(),o=await c(t,{title:"Prestige Settings",fields:[{key:"enabled",type:"toggle",label:"Prestige on (unlocked at the top rank)",value:n.enabled},{key:"max",type:"slider",label:"Highest prestige level (0 = no limit)",min:0,max:100,value:b(Number(n.max)||0,0,100)},{key:"bonus",type:"text",label:"Sell multiplier added per level (0.1 = +10% each)",value:String(n.bonus)},{key:"keep",type:"slider",label:"% of money kept when prestiging",min:0,max:100,value:b(Number(n.keep)||0,0,100)},{key:"prefix",type:"text",label:"Name-tag prefix ({level}; colour codes allowed)",value:n.prefix}]})
if(!o)return r()
if(!p(t))return
const i=parseFloat(String(o.bonus).replace(",","."))
if(!Number.isFinite(i)||i<0||i>100)return g(t,"The bonus per level must be between 0 and 100.")
var s
s={enabled:!!o.enabled,max:o.max,bonus:i,keep:o.keep,prefix:L(o.prefix,32)||PRESTIGE_DEFAULTS.prefix},Object.assign(E.data,s),E.save()
for(const t of e.getAllPlayers())v(t)
return d(t,"Prestige settings saved."),r()}(t,o)},...e.getAllPlayers().map(e=>({text:`${e.name}\n§8P${prestigeLevel(e)}`,run:()=>async function(e,t,r){const n=await c(e,{title:`${t.name}: Prestige`,fields:[{key:"level",type:"text",label:"Prestige level (0 removes it)",value:String(prestigeLevel(t))}]})
if(!n)return r()
if(!p(e))return
const o=S(n.level,NaN)
return!Number.isFinite(o)||o<0||o>1e3?g(e,"Enter a level from 0 to 1000."):t.isValid?(setPrestigeLevel(t,o),d(e,`${t.name} is now P${o}.`),r()):g(e,"That player left.")}(t,e,o)}))],back:r})}export const prestigePlayerMenu={text:"Prestige",icon:"textures/items/nether_star",group:"economy",open:openPrestige}
t({name:"prestige",description:"Prestige: restart from the first rank for a permanent sell bonus"},e=>f(e.player,e=>openPrestige(e,void 0)))
