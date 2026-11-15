import{gearPieces as o}from"./gear_pieces.js"
export const DUST_ID=o=>`sg:dust_${o}`
export const FORGE_COSTS=[4,8,16,32,64]
export const ASSUMED_KILL_DUST=12
export const SHARPNESS="minecraft:sharpness"
export const POWER="minecraft:power"
export const PROTECTION="minecraft:protection"
export const ENCH_MAX={[SHARPNESS]:5,[POWER]:5,[PROTECTION]:4}
export const ENCH_NAME={[SHARPNESS]:"Sharpness",[POWER]:"Power",[PROTECTION]:"Protection"}
const e=new Set(["sg:sorc_bow"]),r=["","I","II","III","IV","V","VI","VII","VIII","IX","X"]
export function roman(o){return r[o]??String(o)}export function enchantFor(o,r){if("armor"===r?.kind)return PROTECTION
const t=r?.id===o?.weapon?.id?String(o?.weapon?.base??"").replace(/^minecraft:/,""):""
return"crossbow"!==t?e.has(r?.id)||"bow"===t?POWER:SHARPNESS:void 0}export function forgeMax(o,e=1/0){return Math.max(0,Math.min(ENCH_MAX[o]??0,e,FORGE_COSTS.length))}export function forgeCost(o){return FORGE_COSTS[o-1]}export function forgeCostRange(o,e){let r=0
for(let t=o+1;t<=e;t++)r+=forgeCost(t)??0
return r}export function forgePieces(e){const r=new Map
if(!e)return r
e.weapon?.id&&r.set(e.weapon.id,{id:e.weapon.id,kind:"weapon"})
for(const t of o(e))r.has(t.id)||r.set(t.id,{id:t.id,kind:t.kind})
for(const o of r.values())o.enchant=enchantFor(e,o)
return r}const t=o=>String(o??"").replace(/§./g,""),n=/^Forged \+(\d+)/
export function forgedLevelOf(o){for(const e of o??[]){const o=n.exec(t(e))
if(o)return Number(o[1])}return 0}export function forgeLore(o,e,r,s){const c=`${e.color}${e.name} only`
return[...(o??[]).filter(o=>!n.test(t(o))&&t(o)!==`${e.name} only`).slice(0,18),`§6Forged +${r}§7 (${ENCH_NAME[s]??"?"} ${roman(r)})`,c]}export function dustLore(o){return["§7Class Forge upgrades",`${o.color}${o.name} only`]}export function forgeText(o){return`§6Class Forge:§7 bosses drop ${o.color}${o.name} Dust§7 - spend it in My Class to forge your class gear a level at a time: weapons up to Sharpness V (bows Power V), armour up to Protection IV, for ${FORGE_COSTS.join("/")} dust a level.`}