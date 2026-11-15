export const LAYOUTS=Object.freeze({grid5:"§c§g§6§r",grid4:"§c§g§7§r",grid3:"§c§g§3§r",table:"§c§t§b§r",grid9:"§c§g§9§r"})
export function casinoTitle(r,o){const t=LAYOUTS[r]
if(!t)throw new Error(`casino/look.js: unknown layout "${r}"`)
return t+o}