import{system as e,world as t}from"@minecraft/server"
import{seedPrices as n}from"../classes/prices.js"
import{safe as o}from"../core/events.js"
import{requireAdmin as r}from"../core/perm.js"
import{confirm as s,err as a,ok as i}from"../core/ui.js"
import{duration as d}from"../core/util.js"
import{findChatRank as c,rankDisplay as p,seedChatRank as m}from"../social/chatranks.js"
import{addLog as u}from"../staff/logs.js"
import{getKit as f,listKits as l,saveKit as h}from"../world/kits.js"
import{captureOf as k}from"../world/kits_presets.js"
import{CLASS_PRICE as g,DONOR_KITS as $,DONOR_PACKAGES as y,DONOR_PACKAGES_V2 as P,DONOR_PRESET_FLAG as w,DONOR_PRESET_VERSION as D,DONOR_PRESET_VERSION_KEY as j,DONOR_RANKS as b,donorCopy as T}from"./donor_presets_data.js"
import{getPackage as x,installPackages as N,listPackages as A,PACKAGE_ABOUT_MAX as v,updatePackage as S}from"./packages.js"
import{cap as O,plain as _}from"./protocol.js"
export const AUTO_DELAY_TICKS=220
export const DONOR_PRESET_BUTTON="§bAdd Donation Presets"
const I=`v${D}`,R=e=>String(e??"").replace(/§./g,"").trim().toLowerCase(),U=e=>!!(c(e.id)??c(e.name)),E=e=>!!f(e.name)||l().some(t=>R(t.name)===R(e.name)),V=e=>!!x(e.id)||A().some(t=>R(t.name)===R(e.name))
function C(e){const t=b.find(t=>t.id===e)
return c(e)?.id??(t&&c(t.name)?.id)??e}export function missingDonorPresets(){return{ranks:b.filter(e=>!U(e)),kits:$.filter(e=>!E(e)),packages:y.filter(e=>!V(e))}}export function installDonorPresets(){const e={ranks:[],kits:[],packages:[]}
for(const t of b)!U(t)&&m(t)&&e.ranks.push(t.id)
for(const t of $){const n=E(t)?void 0:k(T(t))
n&&(h(t.name,n,{cost:t.cost,cooldown:t.cooldown,oneTime:!1,chatRanks:t.chatRanks.map(C)}),e.kits.push(t.id))}const t=T(y.filter(e=>!V(e)))
for(const e of t)e.ranks=e.ranks.map(C)
return e.packages=N(t).added,e}const F=e=>e.ranks.length+e.kits.length+e.packages.length
function J(e){return Array.isArray(e)?`[${e.map(J).join(",")}]`:e&&"object"==typeof e?`{${Object.keys(e).sort().map(t=>`${JSON.stringify(t)}:${J(e[t])}`).join(",")}}`:JSON.stringify(e??null)}const L=e=>J({name:e.name,about:e.about,rewards:e.rewards??[],ranks:[...new Set(e.ranks??[])].sort()})
function B(e){return{name:_(e.name),about:O(_(e.about??""),v),rewards:T(e.rewards??[]),ranks:[...new Set((e.ranks??[]).map(C))]}}const K=(e,t)=>L(e)===L(B(t))
export function donorPresetsVersion(){const e=t.getDynamicProperty(j)
return"number"==typeof e&&Number.isFinite(e)?e:!0===t.getDynamicProperty(w)?2:0}export function outdatedDonorPresets(){return y.filter(e=>{const t=x(e.id)
return t&&!K(t,e)})}function Y(e){const t=B(e)
return S(e.id,{name:t.name,about:t.about,rewards:t.rewards,ranks:t.ranks})}export function upgradeDonorPresets(){const e={upgraded:[],kept:[]}
for(const t of outdatedDonorPresets()){const n=x(t.id)
P.some(e=>e.id===t.id&&K(n,e))&&Y(t).ok?e.upgraded.push(t.id):e.kept.push(t.id)}return e}export function updateDonorPresets(e){const t={done:[],failed:[]}
for(const n of outdatedDonorPresets().filter(t=>e.includes(t.id))){const e=Y(n)
e.ok?t.done.push(n.id):t.failed.push(`${n.name}: ${e.error}`)}return t}export function autoInstallDonorPresets(){const e=donorPresetsVersion()
if(e>=D)return!1
t.setDynamicProperty(w,!0),t.setDynamicProperty(j,D)
const o=upgradeDonorPresets(),r=e>0?0:F(installDonorPresets()),s=n(g)
if(o.upgraded.length||o.kept.length){const t=o.kept.length?`; edited, left alone: ${o.kept.join(", ")}`:""
u("mod","Donation presets",`v${e} to ${I}: updated ${o.upgraded.join(", ")||"none"}${t}`)}return r+o.upgraded.length+s.length>0}export function scheduleDonorAutoInstall(){const t=donorPresetsVersion()
if(t>=D)return
const n=o("discord.donorPresets",()=>autoInstallDonorPresets())
t>0?n():e.runTimeout(n,220)}export async function donorPresetsFlow(e,t){const n=missingDonorPresets(),o=outdatedDonorPresets()
return F(n)||o.length?F(n)&&!await async function(e,t){const n=F(t),o=[...t.ranks.map(e=>`§7- chat rank ${p(e)}§7${e.nick?", may /nick":""}`),...t.kits.map(e=>`§7- kit §f${e.name}§7: free every ${d(e.cooldown)} for ${e.chatRanks.join(" / ")} - ${e.about}`),...t.packages.map(e=>`§7- package §f${e.name}§7 (${e.id}): ${e.about}`)]
if(!await s(e,"Add Donation Presets",`Add ${n} ready-made donation preset${1===n?"":"s"}?\n\n${o.join("\n")}\n\n§7The Discord store sells the packages by these ids. Nothing you already have is changed; edit any rank, kit or package like any other afterwards. No crate keys and no money: only Perk Shop passes, ender chest slots, weekly kits for the rank, and the paid-class unlocks.`,"Add"))return!0
if(!r(e))return!1
const c=installDonorPresets()
return F(c)?i(e,`Added ${c.ranks.length} chat rank(s), ${c.kits.length} kit(s) and ${c.packages.length} package(s).`):a(e,"Nothing was added - those presets appeared in the meantime."),!0}(e,n)||o.length&&!await async function(e,t){const n=1===t.length,o=t.map(e=>`§7- package §f${e.name}§7 (${e.id})`)
if(!await s(e,`Donation Presets ${I}`,`§7${n?"This preset differs":"These presets differ"} from ${I}. ${n?"It was":"They were"} edited in this world, so the automatic ${I} update left ${n?"it":"them"} alone:\n\n${o.join("\n")}\n\n§7Update to ${I} puts the ${I} name, description, rewards and ranks back (your edits are lost). The Discord store describes these ids with the ${I} contents.`,`Update to ${I}`))return!0
if(!r(e))return!1
const d=updateDonorPresets(t.map(e=>e.id))
return d.done.length&&(u("mod",e.name,`updated donation presets to ${I}: ${d.done.join(", ")}`),i(e,`Updated to ${I}: ${d.done.join(", ")}.`)),d.failed.length&&a(e,`Not updated: ${d.failed.join("; ")}`),d.done.length||d.failed.length||a(e,"Nothing to update - those presets changed in the meantime."),!0}(e,o)?void 0:t():(i(e,`Every donation preset is already here (same id or name) and at ${I}. Nothing was changed.`),t())}