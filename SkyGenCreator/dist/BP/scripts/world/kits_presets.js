import{system as e,world as t}from"@minecraft/server"
import{safe as r,warnThrottled as n}from"../core/events.js"
import{fmtMoney as o}from"../core/money.js"
import{requireAdmin as s}from"../core/perm.js"
import{confirm as i,err as a,ok as c}from"../core/ui.js"
import{duration as d}from"../core/util.js"
import{getGenType as m,makeGenEgg as p}from"../gens/registry.js"
import{getKit as u,listKits as f,saveKit as l,setKitPresetsFlow as g,snapshotItem as h}from"./kits.js"
import{KIT_PRESET_FLAG as y,PRESET_KITS as w,presetKitById as P}from"./kits_presets_data.js"
export const AUTO_DELAY_TICKS=200
export const KIT_PRESET_BUTTON="§bAdd Preset Kits"
const k=e=>String(e??"").replace(/§./g,"").trim().toLowerCase()
function K(e){if(u(e.id)||u(e.name))return!0
const t=new Set([k(e.id),k(e.name)])
return f().some(e=>t.has(k(e.name)))}export function missingKitPresets(){return w.filter(e=>!K(e))}function j(e){if(e.egg){const t=m(e.egg)
if(!t||t.deleted)throw new Error(`gen type "${e.egg}" no longer exists`)
return h(p(e.egg,e.amount))}return{typeId:e.typeId,amount:e.amount,nameTag:void 0,lore:[],enchants:e.enchants??[]}}export function presetCapture(e){const t=P(e)
return t?captureOf(t):void 0}export function captureOf(e){try{const t={}
for(const[r,n]of Object.entries(e.armor??{}))t[r]=j(n)
return{items:e.items.map(j),armor:t}}catch(t){return void n(`kits.presets.${e.id}`,t)}}export function installKitPresets(){const e=[],t=[]
for(const r of w){const n=K(r)?void 0:presetCapture(r.id)
n?(l(r.name,n,{cost:r.cost,cooldown:r.cooldown,oneTime:!1}),e.push(r.id)):t.push(r.id)}return{added:e,skipped:t}}export function autoInstallKitPresets(){return!0!==t.getDynamicProperty(y)&&(t.setDynamicProperty(y,!0),installKitPresets().added.length>0)}export function scheduleKitAutoInstall(){!0!==t.getDynamicProperty(y)&&e.runTimeout(r("kits.presets",()=>autoInstallKitPresets()),200)}export async function kitPresetsFlow(e,t){const r=missingKitPresets()
if(!r.length)return c(e,"Every preset kit is already here (same id or name). Nothing was changed."),t()
const n=r.map(e=>`§7- §f${e.name}§7: ${e.cost>0?o(e.cost):"free"}, every ${d(e.cooldown)} - ${e.about}`)
if(!await i(e,"Add Preset Kits",`Add ${r.length} ready-made kit${1===r.length?"":"s"}?\n\n${n.join("\n")}\n\n§7Each is priced just under what its items cost in the shops. Kits you already have are never changed; change any kit's items, cost or cooldown like any other kit afterwards.`,"Add"))return t()
if(!s(e))return
const{added:m}=installKitPresets()
return m.length?c(e,`Added ${m.map(e=>u(w.find(t=>t.id===e).name).name).join(", ")}.`):a(e,"Nothing was added - those kits appeared in the meantime."),t()}g(kitPresetsFlow)
