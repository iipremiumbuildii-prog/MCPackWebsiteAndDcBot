import{genLore as e}from"../core/genitem.js"
import{prettyId as n}from"../core/util.js"
const t="Liquids cannot be gens - they flow away and cannot be mined.",r="Fire cannot be a gen - it burns out and cannot be mined.",o="Portal blocks cannot be gens.",a="Piston internals are not real blocks and cannot be gens.",i="is two blocks big, and a gen can only regrow one block.",c=new Map([["minecraft:air","Air cannot be a gen - there is nothing to mine."],["minecraft:water",t],["minecraft:flowing_water",t],["minecraft:lava",t],["minecraft:flowing_lava",t],["minecraft:bubble_column",t],["minecraft:fire",r],["minecraft:soul_fire",r],["minecraft:portal",o],["minecraft:end_portal",o],["minecraft:end_gateway",o],["minecraft:moving_block",a],["minecraft:piston_arm_collision",a],["minecraft:sticky_piston_arm_collision",a],["minecraft:bed",i],["minecraft:tall_grass",i],["minecraft:large_fern",i],["minecraft:sunflower",i],["minecraft:lilac",i],["minecraft:rose_bush",i],["minecraft:peony",i],["minecraft:tall_seagrass",i],["minecraft:pitcher_plant",i],["minecraft:pitcher_crop",i],["minecraft:big_dripleaf",i],["minecraft:small_dripleaf_block",i]]),l=/(^|_)(door|bed)$/
export function refuseReason(e){const t=String(e??"")
if(t.startsWith("sg:genblock_"))return"That is a generator block - make a gen of the normal block instead."
const r=c.get(t),o=t.split(":").pop()??""
return r===i||!r&&l.test(o)?`${n(t)} ${i}`:r}export const NAME_MAX=50-e("").length
export function nameProblem(e){const n=String(e??"")
return n.trim()?n.length>NAME_MAX?`"${n}" is ${n.length} characters - a gen name can be at most ${NAME_MAX} (it goes on every item the gen produces).`:void 0:"The name cannot be empty."}export function withoutBlock(e){const n=String(e??""),t=n.replace(/\s+Block$/i,"")
return t.trim()?t:n}export function genNameFor(e){let t=withoutBlock(n(e)).split(" ").filter(Boolean)
for(;t.length>1&&t.join(" ").length>NAME_MAX;)t=t.slice(1)
return(t.join(" ")||"Block").slice(0,NAME_MAX)}export const TYPE_ID_MAX=40
export function cleanTypeId(e){return String(e??"").toLowerCase().replace(/[^a-z0-9_]/g,"_").replace(/_+/g,"_").replace(/^_+|_+$/g,"").slice(0,40).replace(/_+$/g,"")}export function typeIdFor(e){const n=String(e??"")
return cleanTypeId(n.startsWith("minecraft:")?n.slice(10):n.replace(":","_"))||"block"}export function freeTypeId(e,n){if(!n(e))return e
for(let t=2;t<1e3;t++){const r=`_${t}`,o=`${e.slice(0,40-r.length).replace(/_+$/g,"")}${r}`
if(!n(o))return o}}