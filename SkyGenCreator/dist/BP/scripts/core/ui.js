import{system as t}from"@minecraft/server"
import{ActionFormData as e,FormCancelationReason as n,MessageFormData as o,ModalFormData as r}from"@minecraft/server-ui"
export const PREFIX="§8[§bSkyGen§8]§r "
export function ok(t,e){t.sendMessage(`${PREFIX}§a${e}`),sound(t,"random.orb")}export function info(t,e){t.sendMessage(`${PREFIX}§7${e}`)}export function err(t,e){t.sendMessage(`${PREFIX}§c${e}`),sound(t,"note.bass")}export function sound(t,e,n=1){try{t.playSound(e,{pitch:n})}catch{}}export const BUTTON_LINE_MAX=24
export const BUTTON_TRIM_AT=32
export const DARK_SWAPS={0:"7",8:"7",1:"9",4:"c",5:"d"}
export function visibleLength(t){return Array.from(String(t).replace(/§[\s\S]?/g,"")).length}export function darkText(t){return"string"!=typeof t?t:t.replace(/§([\s\S])/g,(t,e)=>DARK_SWAPS[e]?`§${DARK_SWAPS[e]}`:t).replace(/%/g,"%%")}export function clip(t,e=24){if(visibleLength(t=String(t))<=e)return t
const n=Array.from(t)
let o="",r=0
for(let t=0;t<n.length&&r<e-3;t++)o+=n[t],"§"===n[t]?o+=n[++t]??"":r++
return`${o.replace(/\s+$/,"")}...`}export function buttonText(t){return"string"!=typeof t?t:darkText(t.split("\n").map(t=>clip(t,32)).join("\n"))}const i=new Map
let c
export function formBusy(e,n=0){const o=i.get(e.id)
return!!o&&(o.open>0||t.currentTick-o.closedAt<n)}export function forgetForms(t){i.delete(t)}export function tryOnce(t,e){c=t.id
try{return e(t)}finally{c=void 0}}export async function show(e,o,r=200){const a=e.id
c===a&&(c=void 0,r=-1)
const s=i.get(a)??{open:0,closedAt:-1/0}
i.set(a,s),s.open++
const u=t.currentTick
try{for(;;){const i=await o.show(e)
if(i.cancelationReason!==n.UserBusy)return i
if(t.currentTick-u>r||!e.isValid)return i
await t.waitTicks(10)}}finally{s.open--,s.closedAt=t.currentTick}}export async function menu(t,{title:n,body:o,buttons:r,back:i,closeText:c,wait:a}){const s=r.filter(Boolean)
i?s.push({text:"§l« Back",icon:"textures/ui/arrow_left",run:i}):c&&s.push({text:c})
const u=(new e).title(darkText(n))
o&&u.body(darkText(o))
for(const t of s)u.button(buttonText(t.text),t.icon)
const l=await show(t,u,a)
if(l.canceled||void 0===l.selection)return
const f=s[l.selection]
return f?.run&&await f.run(t),f}export async function modal(t,{title:e,fields:n,submit:o}){const i=n.filter(Boolean),c=(new r).title(darkText(e))
for(const t of i){const e=darkText(t.label)
"toggle"===t.type?c.toggle(e,{defaultValue:!!t.value}):"slider"===t.type?c.slider(e,t.min,t.max,{valueStep:t.step??1,defaultValue:t.value??t.min}):"dropdown"===t.type?c.dropdown(e,t.options.map(darkText),{defaultValueIndex:t.value??0}):c.textField(e,darkText(t.placeholder??""),{defaultValue:String(t.value??"")})}o&&c.submitButton(buttonText(o))
const a=await show(t,c)
if(a.canceled||!a.formValues)return
const s={}
return i.forEach((t,e)=>{const n=a.formValues[e]
s[t.key]="text"===t.type||void 0===t.type?String(n??"").trim():n}),s}export async function confirm(t,e,n,r="Confirm",i="Cancel"){const c=(new o).title(darkText(e)).body(darkText(n)).button1(buttonText(i)).button2(buttonText(r)),a=await show(t,c)
return!a.canceled&&1===a.selection}export function flow(t,e){Promise.resolve().then(()=>e(t)).catch(e=>{if(!String(e).includes("PlayerQuit")&&t.isValid){console.warn(`[SkyGen] menu error: ${e}\n${e?.stack??""}`)
try{err(t,"That menu hit an error. Check the content log.")}catch{}}})}