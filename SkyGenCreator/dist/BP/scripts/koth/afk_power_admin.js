import{requireAdmin as e}from"../core/perm.js"
import{fmtMoney as o}from"../core/money.js"
import{err as t,menu as n,modal as r,ok as i}from"../core/ui.js"
import{listCrates as a,plainName as s}from"../crates/store.js"
import{afkDestination as l,setAfkDestination as m}from"./afk_cmd.js"
import{KEY_SLOTS as y,keyValuer as f,oddsAt as u,pctText as p,POWER_LIMITS as c,powerCfg as d,PRIZES as h,RARITIES as k,rarityOdds as b,setPowerCfg as x}from"./afk_power.js"
import{listAfkZones as M}from"./store.js"
function $(e,o){const t=b(e,o)
return`§7Power §f${e}§7: ${k.map((e,o)=>`${e.colour}${e.name} ${p(t[o])}`).join("§7, ")}`}function g(e){const t=f(),n=new Set,r=[]
for(const i of y){const s=e.keys[i.id]
s&&!n.has(s)&&a().some(e=>e.id===s)&&(n.add(s),r.push(`${w(s)} §a${o(Math.round(t(s)))}§7`))}return r.join(", ")||"§7no key prizes"}function w(e){if(!e)return"§7none (money)"
const o=a().find(o=>o.id===e)
return o?`§f${s(o)}`:`§c"${e}" missing (money)`}export function openPowerAdmin(l,m){const f=()=>openPowerAdmin(l,m),b=d(),M=u(0,b).map(e=>`${k[e.prize.rarity].colour}${e.prize.name}§7 ${p(e.pct)}`).join("§7, "),v=[`§7Lucky roll: ${b.enabled?"§aON":"§cOFF"}§7 - every AFK payout also rolls one prize; a higher power score (rank, rebirth, gens) makes rarer prizes likelier.`,`§7Money prize: gen income x interval x §f${b.moneyMult}§7, between §f${o(b.minMoney)}§7 and §f${o(b.maxMoney)}§7.`,`§7Max odds shift: §f${b.maxShift}§7 (each rarity step x${Math.round(100*(1+b.maxShift))/100} at power 100).`,`§7Key cap: §fx${b.keyAfford}§7 - a key prize has its full chance only once ${b.keyAfford} x the player's money prize covers what its keys are worth; below that its chance shrinks in proportion and the rest goes to the money prizes, so keys never swamp a small income. Worth per key now: ${g(b)}. The odds below are before the cap (late game).`,`§7Prizes at power 0: ${M}`,$(0,b),$(50,b),$(100,b),`§7Keys: ${y.map(e=>`${e.label.replace(" prize","")}: ${w(b.keys[e.id])}`).join("§7; ")}`].join("\n")
return n(l,{title:"AFK Lucky Roll",body:v,buttons:[{text:"Settings\n§7on/off, money, odds",icon:"textures/ui/gear",run:()=>async function(o,n){const a=d(),s=await r(o,{title:"Lucky Roll Settings",fields:[{key:"enabled",type:"toggle",label:"Lucky roll on every AFK payout",value:a.enabled},{key:"moneyMult",type:"text",label:"Money prize = gen income for one interval x this (0 - 20)",value:String(a.moneyMult)},{key:"minMoney",type:"text",label:"Smallest money prize",value:String(a.minMoney)},{key:"maxMoney",type:"text",label:"Biggest money prize (Bonus Pay / Jackpot multiply it)",value:String(a.maxMoney)},{key:"shift",type:"slider",label:"Max odds shift x10 (10 = each rarity x2 at power 100, 0 = none)",min:0,max:50,value:Math.round(10*a.maxShift)},{key:"keyAfford",type:"text",label:"Key cap: full key chance once this x the money prize covers the key (default 2, 0 = none)",value:String(a.keyAfford)}]})
if(!s)return n()
if(!e(o))return
const l=z(s.moneyMult),m=z(s.minMoney),y=z(s.maxMoney),f=z(s.keyAfford),u=(e,o)=>Number.isFinite(e)&&e>=o[0]&&e<=o[1]
return u(l,c.moneyMult)?!u(m,c.minMoney)||!u(y,c.maxMoney)||y<m?(t(o,"The money prize limits must be numbers, and the biggest must not be below the smallest."),n()):u(f,c.keyAfford)?(x({enabled:!0===s.enabled,moneyMult:Math.round(100*l)/100,minMoney:Math.round(100*m)/100,maxMoney:Math.round(100*y)/100,maxShift:Math.min(5,Math.max(0,Math.round(Number(s.shift)||0)/10)),keyAfford:Math.round(100*f)/100}),i(o,"Lucky roll settings saved."),n()):(t(o,`The key cap must be a number from 0 to ${c.keyAfford[1]}.`),n()):(t(o,"The money multiplier must be a number from 0 to 20."),n())}(l,f)},{text:"Key prizes\n§7which crate each",icon:"textures/blocks/chest_front",run:()=>async function(o,t){const n=a(),l=d(),m=["None - pay money instead",...n.map(e=>s(e))],f=await r(o,{title:"Key Prizes",fields:y.map(e=>{const o=n.findIndex(o=>o.id===l.keys[e.id]),t=h.filter(o=>o.key===e.id).map(e=>e.name).join(", ")
return{key:e.id,type:"dropdown",label:`${e.label} §7(${t})`,options:m,value:o<0?0:o+1}})})
if(!f)return t()
if(!e(o))return
const u={}
for(const e of y){const o=Math.floor(Number(f[e.id])||0)
u[e.id]=o>0&&n[o-1]?n[o-1].id:""}return x({keys:u}),i(o,"Key prizes saved."),t()}(l,f)}],back:m})}function z(e){const o=parseFloat(String(e??"").replace(/[$,\s]/g,"").replace(/^x/i,""))
return Number.isFinite(o)?o:NaN}export async function openAfkDestination(o,n){const a=M()
if(!a.length)return t(o,"Make an AFK zone first."),n()
const s=l(),y=await r(o,{title:"/afk goes to",fields:[{key:"zone",type:"dropdown",label:"The AFK zone /afk teleports players to",options:a.map(e=>e.name),value:Math.max(0,a.indexOf(s))}]})
if(!y)return n()
if(!e(o))return
const f=a[Math.floor(Number(y.zone)||0)]
return f?(m(f.id),i(o,`/afk now goes to "${f.name}".`),n()):n()}