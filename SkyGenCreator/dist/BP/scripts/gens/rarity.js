import{DEFAULT_GEN_TYPES as r}from"./defaults.js"
export const RARITIES=[{id:"common",name:"Common",color:"§f"},{id:"uncommon",name:"Uncommon",color:"§a"},{id:"rare",name:"Rare",color:"§b"},{id:"epic",name:"Epic",color:"§d"},{id:"legendary",name:"Legendary",color:"§6"},{id:"mythic",name:"Mythic",color:"§c"},{id:"secret",name:"Secret",color:"§5"}]
const o=new Map(RARITIES.map(r=>[r.id,r]))
export function isRarity(r){return o.has(r)}export function rarityInfo(r){return o.get(r)??RARITIES[0]}let t
export function rarityForPrice(o){let i=RARITIES[0].id
for(const e of(t||(t=RARITIES.map(o=>{const t=r.filter(r=>r.rarity===o.id&&r.price>0).map(r=>r.price)
return{id:o.id,from:t.length?Math.min(...t):1/0}})),t))o>=e.from&&(i=e.id)
return i}export function rarityOf(r){return r&&isRarity(r.rarity)?r.rarity:rarityForPrice(Math.max(0,Number(r?.price)||0))}export function rarityColor(r){return rarityInfo(rarityOf(r)).color}