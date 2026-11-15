import{FREE_CLASSES as t}from"./data_free.js"
import{PAID_CLASSES as o}from"./data_paid.js"
export const CLASSES=[...t,...o]
export const FREE_IDS=t.map(t=>t.id)
export const PAID_IDS=o.map(t=>t.id)
const p=new Map(CLASSES.map(t=>[t.id,t]))
export function classById(t){return p.get(t)}