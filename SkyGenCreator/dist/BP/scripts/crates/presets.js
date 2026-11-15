import{system as e,world as r}from"@minecraft/server"
import{safe as t}from"../core/events.js"
import{fmtMoney as s}from"../core/money.js"
import{requireAdmin as n}from"../core/perm.js"
import{confirm as o,err as a,ok as i}from"../core/ui.js"
import{syncLabels as d}from"./labels.js"
import{PRESET_CRATES as c,PRESET_FLAG as m,presetById as p}from"./presets_data.js"
import{displayName as l,getCrate as u,installCrate as h,listCrates as f,plainName as y,stripColour as g}from"./store.js"
export const AUTO_DELAY_TICKS=200
export const PRESET_BUTTON="§bAdd Preset Crates"
function P(e){const r=g(e).trim().toLowerCase()
return f().some(e=>y(e).toLowerCase()===r)}export function missingPresets(){return c.filter(e=>!u(e.id)&&!P(e.name))}export function installPresets(){const e=[],r=[]
for(const t of c)u(t.id)||P(t.name)?r.push(t.id):h(p(t.id))?e.push(t.id):r.push(t.id)
return e.length&&d(),{added:e,skipped:r}}export function autoInstallPresets(){return!0!==r.getDynamicProperty(m)&&(r.setDynamicProperty(m,!0),installPresets().added.length>0)}export function scheduleAutoInstall(){!0!==r.getDynamicProperty(m)&&e.runTimeout(t("crates.presets",()=>autoInstallPresets()),200)}export async function presetsFlow(e,r){const t=missingPresets()
if(!t.length)return i(e,"Every preset crate is already here (same id or name). Nothing was changed."),r()
const d=t.map(e=>`§7- ${e.colour}${e.name}§7: ${e.rewards.length} rewards, ${e.keyPrice>0?`keys ${s(e.keyPrice)}`:"keys not sold"}`)
if(!await o(e,"Add Preset Crates",`Add ${t.length} ready-made crate${1===t.length?"":"s"}?\n\n${d.join("\n")}\n\n§7Crates you already have are never changed. Afterwards, make a block each crate (Add crate block), and change any reward, chance or key price like any other crate.`,"Add"))return r()
if(!n(e))return
const{added:c}=installPresets()
return c.length?i(e,`Added ${c.map(e=>l(u(e))).join("§a, ")}§a. Now place their blocks.`):a(e,"Nothing was added - those crates appeared in the meantime."),r()}