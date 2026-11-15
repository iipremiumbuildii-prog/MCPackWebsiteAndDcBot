export const BOSSES=[{id:"demon_lord",name:"Demon King",color:"§c",icon:"textures/bosses/items/invocar_boss",pool:12,money:1200,fight:["tnt:lord_demon","tnt:lord_demon_v2"],between:["tnt:lord_demon_trasformar"],props:["tnt:lord_demon_morte"],sealed:["tnt:lord_demon_selado"]},{id:"shadow_golem",name:"Shadow Golem",color:"§9",icon:"textures/bosses/items/invocar_boss_golem_shadow",pool:24,money:2400,fight:["tnt:golem_shadow"],between:[],props:["tnt:golem_shadow_morte"],sealed:["tnt:golem_shadow_selado"]},{id:"ender_warlord",name:"Ender Warlord",color:"§d",icon:"textures/bosses/items2/portal",pool:40,money:4e3,fight:["tnt:boss_enderman","tnt:boss_enderman_martelo","tnt:boss_enderman_lanca","tnt:boss_enderman_foice","tnt:boss_enderman_luva"],between:["tnt:boss_trocar_arma_2","tnt:boss_trocar_arma_3","tnt:boss_trocar_arma_4","tnt:boss_trocar_arma_5","tnt:boss_trocar_arma_6"],props:["tnt:bau"],sealed:["tnt:pedra","tnt:pedra_1","tnt:pedra_2","tnt:pedra_3","tnt:pedra_4","tnt:pedra_5","tnt:pedra_6"]},{id:"hollow_wraith",name:"Hollow Wraith",color:"§5",icon:"textures/items/bosses_new/summon_wraith",pool:44,money:4400,fight:["sg:boss_wraith"],between:[],props:[],sealed:[]},{id:"seedstone_colossus",name:"Seedstone Colossus",color:"§6",icon:"textures/items/bosses_new/summon_colossus",pool:50,money:5e3,fight:["sg:boss_colossus"],between:[],props:["sg:colossus_death"],sealed:[]}]
export const BOSS_IDS=BOSSES.map(o=>o.fight[o.fight.length-1])
export const MIN_SHARE=.03
export const LINK_RADIUS=48
export const TRANSFORM_RADIUS=6
export const DEATH_GRACE_TICKS=60
export const FIGHT_TTL_TICKS=18e3
export const CLOSED_KEEP_TICKS=2400
export const POOL_MIN=1
export const POOL_MAX=200
export const MONEY_MAX=1e6
export const MIN_MONEY=25
export const MIN_PLAYER_DAMAGE=.5
export function chainOf(o){const e=[]
return o.fight.forEach((t,n)=>{e.push(t),o.between[n]&&e.push(o.between[n])}),[...o.sealed,...e,...o.props]}const o=new Map
for(const e of BOSSES){const t=e.fight[e.fight.length-1],n=(n,s)=>o.set(n,{boss:e,kind:s,final:"fight"===s&&n===t,entry:"fight"===s&&n===e.fight[0]})
for(const r of e.fight)n(r,"fight")
for(const a of e.between)n(a,"between")
for(const d of e.props)n(d,"prop")
for(const _ of e.sealed)n(_,"sealed")
const s=chainOf(e)
s.forEach((e,t)=>Object.assign(o.get(e),{prev:s[t-1],next:s[t+1]}))}export function formOf(e){return o.get(e)}export function bossById(o){return BOSSES.find(e=>e.id===o)}export function sharesOf(o){const e=[...o instanceof Map?o:Object.entries(o??{})].map(([o,e])=>({id:o,damage:Number(e)||0})).filter(o=>o.damage>0),t=e.reduce((o,e)=>o+e.damage,0)
return e.sort((o,e)=>e.damage-o.damage||String(o.id).localeCompare(String(e.id))),e.map((o,e)=>({...o,share:t>0?o.damage/t:0,rank:e+1}))}export function dustFor(o,e){return e>=.03?Math.max(1,Math.round((Number(o)||0)*e)):0}export function moneyFor(o,e){return e>=.03&&o>0?Math.max(25,Math.round(o*e)):0}export function unpaidReason(o){if(o?.voided)return"void"
const e=sharesOf(o?.dmg).reduce((o,e)=>o+e.damage,0),t=Math.max(0,Number(o?.other)||0)
return e+t>0&&e<.5*(e+t)?"unearned":void 0}export function pct(o){const e=Math.round(100*o)
return e<1&&o>0?"<1%":`${e}%`}