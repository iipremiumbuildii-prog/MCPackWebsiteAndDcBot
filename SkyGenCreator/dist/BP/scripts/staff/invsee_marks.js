import{EquipmentSlot as t}from"@minecraft/server"
import{warnThrottled as e}from"../core/events.js"
import{isInvseeItem as n,MARK as r}from"./invsee_ids.js"
const o=`${Date.now().toString(36)}${Math.floor(46656*Math.random()).toString(36)}`
let i=0
function c(t){try{return t.maxAmount>1}catch{return!0}}function a(t){if(t&&!c(t))try{return t.getDynamicProperty(r)}catch{return}}export function markOf(t){const e=a(t)
return"string"==typeof e?e:void 0}const s=new Set
export function markable(t){return!(!t||n(t)||c(t)||s.has(t.typeId))}export function markedCopy(t){if(!markable(t))return{stack:t,tok:void 0}
try{const e=t.clone(),n=`${o}.${++i}`
return e.setDynamicProperty(r,n),{stack:e,tok:n}}catch(n){return s.add(t.typeId),e("invsee.mark",n),{stack:t,tok:void 0}}}export function clean(t){if(void 0===a(t))return t
const e=t.clone()
return e.setDynamicProperty(r,void 0),e}const m=[t.Head,t.Chest,t.Legs,t.Feet,t.Offhand]
export function stripCopies(t){try{const e=t.getComponent("minecraft:inventory")?.container
for(let t=0;e&&t<e.size;t++){const n=e.getItem(t)
void 0!==a(n)&&e.setItem(t,clean(n))}const n=t.getComponent("minecraft:equippable")
for(const t of m){const e=n?.getEquipment(t)
void 0!==a(e)&&n.setEquipment(t,clean(e))}return void 0!==a(t.getComponent("minecraft:cursor_inventory")?.item)}catch(t){return e("invsee.unmark",t),!1}}export function cleanDrop(t){try{if("minecraft:item"!==t?.typeId)return!1
const e=t.getComponent("minecraft:item")?.itemStack
if(void 0===a(e))return!1
const{dimension:n,location:r}=t,o=t.getTags()
t.remove()
const i=n.spawnItem(clean(e),r)
for(const t of o)i.addTag(t)
return!0}catch(t){return e("invsee.unmark.drop",t),!1}}