export const RELICS={"sg:sorc_blade":{cls:"hushblade",kind:"backstab",name:"Backstab",extra:.4,cone:60,blindSeconds:2,targetCooldown:6},"sg:sorc_bow":{cls:"gapwalker",kind:"skyburst",name:"Skyburst",damage:3,radius:2.5,cooldown:1.5},"sg:sorc_scythe":{cls:"hollowborn",kind:"reap",name:"Reap",witherSeconds:3,witherAmplifier:0,targetCooldown:6,killHeal:6,healCooldown:20},"sg:sorc_staff":{cls:"starwright",kind:"mend",name:"Starlight Mend",heal:2,radius:6,cooldown:5},"sg:sorc_axe":{cls:"galeborn",kind:"tempest",name:"Tempest",hits:4,window:8,damage:3,radius:3,levitateSeconds:1,cooldown:6}}
const e=e=>`${e/2} heart${2===e?"":"s"}`
export function relicText(o){switch(o?.kind){case"backstab":return`A hit from behind deals +${Math.round(100*o.extra)}% damage and ${o.blindSeconds}s of Blindness (once per target every ${o.targetCooldown}s).`
case"skyburst":return`Its arrows burst where they hit: ${o.damage} damage to other enemies within ${o.radius} blocks (${o.cooldown}s cooldown).`
case"reap":return`Hits wither the enemy for ${o.witherSeconds}s (once per target every ${o.targetCooldown}s); a kill heals you ${e(o.killHeal)} (${o.healCooldown}s cooldown).`
case"mend":return`A hit heals you and your allies within ${o.radius} blocks by ${e(o.heal)} (${o.cooldown}s cooldown).`
case"tempest":return`Every ${o.hits}th hit on enemies within ${o.window}s sends a shockwave: ${o.damage} damage and ${o.levitateSeconds}s of Levitation within ${o.radius} blocks (${o.cooldown}s cooldown).`
default:return""}}export function relicFor(e){const o=RELICS[e?.weapon?.id]
return o&&o.cls===e.id?o:void 0}export function relicLine(e){const o=relicFor(e)
return o?`\n§5Relic power - §d${o.name}§7: ${relicText(o)}`:""}