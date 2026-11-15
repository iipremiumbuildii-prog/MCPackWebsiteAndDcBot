export const GATE_TYPES=Object.freeze(["sg:gate_demon_king","sg:gate_ender_warlord","sg:gate_shadow_golem","sg:gate_wraith","sg:gate_colossus"])
const t=new Set(GATE_TYPES)
export const GATE_FAMILY="sg_boss_gate"
export function isBossGateType(e){return t.has(e)}const e=new Map
export function noteGateTap(t,s){e.set(t,s)}export function lastGateTap(t){return e.get(t)}export function isBossGate(e){try{return t.has(e?.typeId)}catch{return!1}}