export const VIEW_TYPE="sg:invsee_view"
export const VIEW_TAG="sginv"
export const MARK="sg:invsee_copy"
export const UI_ITEMS=Object.freeze({filler:"sg:invsee_filler",info:"sg:invsee_info",helmet:"sg:invsee_helmet",chestplate:"sg:invsee_chestplate",leggings:"sg:invsee_leggings",boots:"sg:invsee_boots",offhand:"sg:invsee_offhand",locked:"sg:invsee_locked",prev:"sg:invsee_prev",next:"sg:invsee_next",ender:"sg:invsee_ender",inventory:"sg:invsee_inv",close:"sg:invsee_close"})
export const UI_ITEM_IDS=Object.freeze(Object.values(UI_ITEMS))
const e=new Set(UI_ITEM_IDS)
export function isInvseeItem(s){const n="string"==typeof s?s:s?.typeId
return e.has(n)}