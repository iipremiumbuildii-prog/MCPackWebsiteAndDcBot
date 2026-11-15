const e=[{re:/_(helm|helmet)$/,slot:"Head"},{re:/_chestplate$/,slot:"Chest"},{re:/_leggings$/,slot:"Legs"},{re:/_boots$/,slot:"Feet"}],t={act1:"ability2",act2:"weapon",act3:"title"}
export function armorSlot(t){return e.find(e=>e.re.test(String(t)))?.slot}function r(e){const t="object"==typeof e?e?.spell:void 0
return t&&"object"==typeof t&&"string"==typeof t.id&&t.id&&Array.isArray(t.steps)&&t.steps.length?t:void 0}export function gearPieces(e){const t=[]
for(const n of Array.isArray(e?.gear)?e.gear:[])for(const e of n?.items??[]){const o="string"==typeof e?e:e?.id
if(!o)continue
const s="object"!=typeof e||"weapon"!==e.kind&&"armor"!==e.kind?armorSlot(o)?"armor":"weapon":e.kind,a="weapon"===s?r(e):void 0
t.push(a?{id:o,kind:s,at:n.at,spell:a}:{id:o,kind:s,at:n.at})}return t}export function gearSpellPiece(e,t){if(t)return gearPieces(e).find(e=>e.id===t&&e.spell)}export function gearSpellOf(e,t){return gearSpellPiece(e,t)?.spell}export function gearSpells(e){return gearPieces(e).filter(e=>e.spell)}const n={act1:"after Act I",act2:"after Act II",act3:"after Act III"}
export function rungText(e){const t=/^level:(\d+)$/.exec(String(e))
return n[e]??(t?`from level ${t[1]}`:String(e))}export function unlockText(e){const t=/^level:(\d+)$/.exec(String(e))
return t?`at class level ${t[1]}`:rungText(e)}export function gearSpellLines(e,t=void 0){return gearSpells(e).map(({id:e,at:r,spell:n})=>{const o=[`${n.cooldown??"?"}s cooldown`,!(t&&rungReached(r,t))&&rungText(r)].filter(Boolean)
return`§e${pieceName(e)} - ${n.name??n.id}§7: ${n.desc??""} (${o.join(", ")})`})}export function staffSpellsText(e,t=void 0){const r=gearSpellLines(e,t)
return r.length?`§6Staff spells:§r §7(sneak + use: the 2nd ability)\n${r.join("\n")}`:""}export function rungReached(e,r){if(!r)return!1
const n=t[e]
if(n)return!!r.unlocked?.[n]
const o=/^level:(\d+)$/.exec(String(e))
return!!o&&r.level>=Number(o[1])}export function isGearWeapon(e,t){return!!t&&gearPieces(e).some(e=>e.id===t&&"weapon"===e.kind)}const o={"sg:crusader_warhammer":"Brannoch's Warhammer","sg:km_staff":"Ember Staff","sg:km_staff2":"Runeflame Staff","sg:km_staff3":"Staff of the Unburnt","sg:sorc_blade":"Echoless","sg:sorc_bow":"Ashstring","sg:sorc_scythe":"Sevenfold Echo","sg:sorc_staff":"The Vesper Lamp","sg:sorc_axe":"Skyshear"}
export function pieceName(e){return o[e]?o[e]:String(e).replace(/^[a-z0-9_]+:/,"").split("_").map(e=>e.charAt(0).toUpperCase()+e.slice(1)).join(" ")}