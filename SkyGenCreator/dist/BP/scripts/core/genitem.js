export const GEN_LORE_PREFIX="§r§7§oFrom: §f§o"
const t=" Generator"
export const TIER_MAX=9
export const TIER_BONUS=.2
export function cleanTier(t){const e=Math.floor(Number(t))
return Number.isFinite(e)&&e>1?Math.min(9,e):1}export function tierFactor(t){return Math.round(100*(1+.2*(cleanTier(t)-1)))/100}export function tierSuffix(t){const e=cleanTier(t)
return e>1?` V${e}`:""}export function genTitle(e,n=1){return`${e}${t}${tierSuffix(n)}`}export function genLore(t,e=1){const n=`${GEN_LORE_PREFIX}${genTitle(t,e)}`
return n.length<=50||1===cleanTier(e)?n:`${GEN_LORE_PREFIX}${t}${tierSuffix(e)}`}export function isGenItem(t){if(!t)return!1
try{return t.getLore().some(t=>t.startsWith(GEN_LORE_PREFIX))}catch{return!1}}export function tagGenItem(t,e,n=1){return t.setLore([genLore(e,n)]),t}const e=/ V([2-9])$/
function n(n){if(n)try{const r=n.getLore().find(t=>t.startsWith(GEN_LORE_PREFIX))
return r?function(n){let r=n,o=1
const i=e.exec(r)
return i&&(o=cleanTier(i[1]),r=r.slice(0,-i[0].length)),r.endsWith(t)&&(r=r.slice(0,-10)),{name:r,tier:o}}(r.slice(16)):void 0}catch{return}}export function genNameOf(t){return n(t)?.name}export function genTierOf(t){return n(t)?.tier??1}let r=()=>{}
export function setGenProductResolver(t){"function"==typeof t&&(r=t)}export function taggedProductOf(t){const e=genNameOf(t)
if(e)try{return r(e)||void 0}catch{return}}