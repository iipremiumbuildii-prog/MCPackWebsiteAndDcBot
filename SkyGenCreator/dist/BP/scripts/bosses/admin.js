import{requireAdmin as e}from"../core/perm.js"
import{confirm as o,menu as s,modal as t,ok as n}from"../core/ui.js"
import{fmtMoney as r}from"../core/money.js"
import{allBossConfigs as a,bossConfig as l,resetBossConfig as i,setBossConfig as p}from"./config.js"
import{FORGE_COSTS as m}from"../classes/forge_data.js"
import{dustFor as f,MIN_MONEY as d,MIN_SHARE as u,moneyFor as c,MONEY_MAX as y,POOL_MAX as g,POOL_MIN as h}from"./data.js"
import{GATE_ICON as b,openGatesAdmin as v}from"./gates_admin.js"
export const BOSS_ICON="textures/items/nether_star"
export function openBossesAdmin($,S){const x=()=>openBossesAdmin($,S)
return s($,{title:"Bosses",body:`§7Bosses drop no loot of their own. When one dies, every player who damaged it gets drops for §fTHEIR OWN class§7, shared by damage: the class's Upgrade Dust (a share of the pool below) plus class beginner items. Under ${Math.round(100*u)}% of the damage gets nothing. Classless players get a little money and a hint to pick a class. Every class gets the same dust and the same number of item rolls; paid classes' items are never stronger than free ones.`,buttons:[...a().map(({boss:o,cfg:s})=>({text:`${o.name}\n${s.on?`§7${s.pool} dust a fight`:"§cdrops off"}`,icon:o.icon??BOSS_ICON,run:()=>e($)?async function(o,s,a){const i=l(s.id),u=await t(o,{title:s.name,fields:[{key:"on",type:"toggle",label:"Class drops on\n§7Off: this boss pays nothing at all.",value:i.on},{key:"pool",type:"text",label:`Dust pool for one fight (${h}-${g})\n§7Split by damage. Now: solo kill §f${f(i.pool,1)}§7, each of 4 equal players §f${f(i.pool,.25)}§7. Forge levels cost ${m.join("/")}.`,placeholder:String(s.pool),value:String(i.pool)},{key:"money",type:"text",label:`Money pool for classless players (0-${y})\n§7Split by damage. Solo §f${r(c(i.money,1))}§7, 4 equal §f${r(c(i.money,.25))}§7 each. Min §f${r(d)}§7 per player, so payouts can top the pool.`,placeholder:String(s.money),value:String(i.money)}],submit:"Save"})
if(!u)return a()
if(!e(o))return
const b=""===u.pool?void 0:Number(u.pool),v=""===u.money?void 0:Number(u.money),$=p(s.id,{on:u.on,pool:Number.isFinite(b)?b:void 0,money:Number.isFinite(v)?v:void 0})
return n(o,`${s.name}: drops ${$.on?"on":"off"}, ${$.pool} dust a fight, ${r($.money)} for classless players.`),a()}($,o,x):void 0})),{text:"Boss Gates\n§7place, costs, remove",icon:b,run:()=>e($)?v($,x):void 0},{text:"Defaults\n§7every boss as shipped",icon:"textures/ui/refresh_light",run:async()=>{if(e($)){if(await o($,"Bosses","Put every boss's drops, dust pool and money pool back to the defaults?","Reset")){if(!e($))return
i(),n($,"Every boss is back to its default drops.")}return x()}}}],back:S})}