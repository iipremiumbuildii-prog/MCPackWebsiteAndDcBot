import{Store as t}from"../core/db.js"
import{MONEY_LIMIT as e}from"../core/util.js"
import{SLOTS as r}from"./ids.js"
export const ECHEST_DEFAULTS=Object.freeze({enabled:!0,start:3,base:1e3,growth:1.4,closeChest:!0})
export const LIMITS=Object.freeze({baseMin:1,baseMax:1e12,growthMin:1,growthMax:3})
const o=new t("echest_cfg",()=>({})),n="sg:echest_slots",s=(t,e,r,o)=>"number"==typeof t&&Number.isFinite(t)?Math.min(r,Math.max(e,t)):o
export function echestCfg(){const t={...ECHEST_DEFAULTS,...o.data}
return{enabled:!1!==t.enabled,start:Math.round(s(t.start,0,r,ECHEST_DEFAULTS.start)),base:Math.round(s(t.base,LIMITS.baseMin,LIMITS.baseMax,ECHEST_DEFAULTS.base)),growth:s(t.growth,LIMITS.growthMin,LIMITS.growthMax,ECHEST_DEFAULTS.growth),closeChest:!1!==t.closeChest}}export function setEchestCfg(t){for(const[e,r]of Object.entries(t))e in ECHEST_DEFAULTS&&(o.data[e]=r)
o.save()}export function resetEchestCfg(){o.data={}}export function nicePrice(t){if(!(t>0))return 0
if(t<1e3)return Math.round(t)
const r=10**(Math.floor(Math.log10(t))-2)
return Math.min(e,Math.round(t/r)*r)}export function slotPrice(t,e=echestCfg()){return t<=e.start||t>r?0:nicePrice(e.base*e.growth**(t-e.start-1))}export function priceTable(t=echestCfg()){const e=[]
for(let o=t.start+1;o<=r;o++)e.push({slot:o,price:slotPrice(o,t)})
return e}export function unlockedCount(t,e=echestCfg()){const o=t.getDynamicProperty(n),s="number"==typeof o&&Number.isFinite(o)?Math.round(o):0
return Math.min(r,Math.max(e.start,s))}export function setUnlockedCount(t,e){t.setDynamicProperty(n,void 0===e?void 0:Math.min(r,Math.max(0,Math.round(e))))}export function nextSlot(t,e=echestCfg()){const o=unlockedCount(t,e)
if(!(o>=r))return{slot:o+1,price:slotPrice(o+1,e)}}