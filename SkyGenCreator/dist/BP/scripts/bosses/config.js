import{Store as o}from"../core/db.js"
import{BOSSES as s,bossById as n,MONEY_MAX as e,POOL_MAX as t,POOL_MIN as r}from"./data.js"
const i=new o("bosses",()=>({v:1,bosses:{}}))
function m(o,s,n,e){const t=Math.round(Number(o))
return Number.isFinite(t)?Math.min(n,Math.max(s,t)):e}export function bossConfig(o){const s=n(o)
if(!s)return
const a=i.data.bosses?.[o]??{}
return{on:!1!==a.on,pool:m(a.pool,r,t,s.pool),money:m(a.money,0,e,s.money)}}export function setBossConfig(o,s){const n=bossConfig(o)
if(!n)return
const a={on:void 0===s.on?n.on:!!s.on,pool:void 0===s.pool?n.pool:m(s.pool,r,t,n.pool),money:void 0===s.money?n.money:m(s.money,0,e,n.money)},f=i.data
return f.bosses=f.bosses??{},f.bosses[o]=a,i.save(),a}export function resetBossConfig(){i.data.bosses={},i.save()}export function allBossConfigs(){return s.map(o=>({boss:o,cfg:bossConfig(o.id)}))}