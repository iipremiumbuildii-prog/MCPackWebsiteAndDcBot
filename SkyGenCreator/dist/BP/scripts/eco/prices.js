import{Store as e}from"../core/db.js"
import{settings as t,setSetting as r}from"../core/settings.js"
import{roundMoney as o}from"../core/util.js"
import*as i from"./price_history.js"
import{DEFAULT_PRICES as c}from"./price_table.js"
export{c as DEFAULT_PRICES}
export*from"./price_history.js"
const n=new e("eco_prices",()=>({...c}))
export function getPrice(e){if(!e)return 0
const t=n.data[e]
return"number"==typeof t&&t>0&&o(t)||0}export function setPrice(e,t){o(t)>0?n.data[e]=o(t):delete n.data[e],n.save()}export function listPrices(){return Object.entries(n.data).map(([e,t])=>({id:e,price:t})).sort((e,t)=>t.price-e.price)}const s="econV6Migrated",a=Object.values(i)
export function migrateEconomy(){if(!0===t()[s])return 0
let e=0
for(const[t,r]of Object.entries(c)){const o=n.data[t]
o!==r&&(void 0===o||a.some(e=>o===e[t]))&&(n.data[t]=r,e++)}return e&&n.save(),r(s,!0),e}export const migrateEconomyV2=migrateEconomy
const p="econDroppedV1Removed"
export function migrateDroppedPrices(){if(!0===t()[p])return 0
let e=0
for(const[t,r]of Object.entries(i.DROPPED_DEFAULT_PRICES??{})){const o=n.data[t]
void 0===c[t]&&void 0!==o&&(o===r||a.some(e=>o===e[t]))&&(delete n.data[t],e++)}return e&&n.save(),r(p,!0),e}