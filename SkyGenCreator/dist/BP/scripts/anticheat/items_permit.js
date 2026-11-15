import{GameMode as t,world as e}from"@minecraft/server"
import{withNamespace as r}from"../core/util.js"
export const CREATIVE_PASS="ac:creative_ok"
export const KEPT_ITEMS="ac:kept_items"
export const KEPT_MAX=300
export function permitGameMode(e,r){if(r===t.Creative)try{e.setDynamicProperty(CREATIVE_PASS,!0)}catch{}}export function hasCreativePass(t){try{return!0===t.getDynamicProperty(CREATIVE_PASS)}catch{return!1}}export function clearCreativePass(t){try{void 0!==t.getDynamicProperty(CREATIVE_PASS)&&t.setDynamicProperty(CREATIVE_PASS,void 0)}catch{}}const o=new Map
export function keptItems(t){let e=o.get(t.id)
if(e)return e
e=new Set
try{const r=t.getDynamicProperty(KEPT_ITEMS)
if("string"==typeof r)for(const t of JSON.parse(r))"string"==typeof t&&e.add(t)}catch{}return o.set(t.id,e),e}export function keepItems(t,e){const o=keptItems(t)
let n=!1
for(const t of e){if(!t||o.size>=300)continue
const e=r(t)
o.has(e)||(o.add(e),n=!0)}if(n)try{t.setDynamicProperty(KEPT_ITEMS,JSON.stringify([...o]))}catch{}}export function clearKeptItems(t){o.delete(t.id)
try{t.setDynamicProperty(KEPT_ITEMS,void 0)}catch{}}export function forgetKept(t){o.delete(t)}const n=/"([^"]*)"|(\S+)/g
export function keepCommandGive(t){const r=/(?:^|\s|\/)(give|replaceitem)\s+(.+)$/.exec(String(t??"").trim())
if(!r)return
const o=[...r[2].matchAll(n)].map(t=>t[1]??t[2]),[i,c]="give"===r[1]?[o[0],o[1]]:"entity"===o[0]?[o[1],o[4]]:[]
if(!i||!c||!/^[a-z0-9_.:-]+$/i.test(c))return
const s=e.getAllPlayers(),a=i.toLowerCase()
for(const t of i.startsWith("@")?s:s.filter(t=>t.name.toLowerCase()===a))keepItems(t,[c])}