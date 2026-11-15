import{Store as e}from"../core/db.js"
export const PVP_DEFAULTS={duelsEnabled:!0,duelMaxWager:1e6,duelCountdownSeconds:5,duelTimeLimitSeconds:300,duelRequestSeconds:30,bountiesEnabled:!0,bountyMinimum:100,bountyTaxPercent:0}
const n=new e("pvp",()=>({}))
let t
export function pvp(){return t||(t={...PVP_DEFAULTS,...n.data}),t}export function setPvp(e,t){pvp()[e]=t,n.data[e]=t,n.save()}