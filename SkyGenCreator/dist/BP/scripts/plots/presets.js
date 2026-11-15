import{Store as e}from"../core/db.js"
import{warnThrottled as t}from"../core/events.js"
import{safeDelete as r}from"../we/struct.js"
import{captureSlabsSteps as n,tilesFit as s}from"./blockops.js"
import{cellBox as o,isCellSlot as i,sizeOfBox as p}from"./cells.js"
import{listPlots as c,touch as l}from"./plots.js"
export const PRESET_PREFIX="sgplotpre:"
export const NAME_MAX=24
const f=new e("plotpresets",()=>({next:1,list:{}}))
function a(){const e=f.data
return e.list||(e.list={}),Number.isInteger(e.next)||(e.next=1),e}export function presetTileId(e,t,r){return`sgplotpre:p${e}_g${t}_${r}`}function u(e,t){const r=[]
for(let n=0;n<Math.max(1,t?.tiles?.length??0);n++)r.push(presetTileId(e,t.gen,n))
return r}export function cleanName(e){return String(e??"").replace(/§./g,"").trim().slice(0,24)}export function listPresets(){return Object.entries(a().list).filter(([,e])=>e?.gen).map(([e,t])=>({...t,id:e})).sort((e,t)=>e.name.localeCompare(t.name))}export function getPreset(e){if(null==e)return
const t=a().list[String(e)]
return t?.gen?{...t,id:String(e)}:void 0}export function presetByName(e){const t=cleanName(e).toLowerCase()
return listPresets().find(e=>e.name.toLowerCase()===t)}export function presetFits(e,t){return!!t&&i(e)&&s(o(e),t.tiles)}export function presetOf(e){if(void 0===e?.preset)return
const t=getPreset(e.preset)
return presetFits(e,t)?t:void 0}export function spacesUsing(e){return c().filter(t=>void 0!==t.preset&&String(t.preset)===String(e))}export function setPresetOf(e,t){void 0===t?delete e.preset:e.preset=String(t),l()}export function*capturePreset(e,s,c){if(!i(e))return{ok:!1,error:"that space is closer than 64 blocks to another one (legacy)"}
const l=cleanName(c)
if(!l)return{ok:!1,error:"a preset needs a name"}
const d=a(),m=presetByName(l),g=m?m.id:String(d.next),x=(m?.gen??0)+1,h=o(e),P=[]
try{yield*n(s,h,e=>presetTileId(g,x,e),!1,P)}catch(e){for(const e of P)r(e.id)
return t("plots.capturePreset",e),{ok:!1,error:`${e}`}}m||(d.next+=1)
const S=m?m.name:l,j=P.map(e=>({off:e.off,size:e.size}))
if(d.list[g]={name:S,gen:x,tiles:j,size:p(h),savedAt:Date.now()},f.flush(),m)for(const e of u(g,m))r(e)
return{ok:!0,id:g,name:S,slabs:P.length,updated:!!m}}export function deletePreset(e){const t=getPreset(e)
if(!t)return-1
const n=spacesUsing(t.id)
for(const e of n)delete e.preset
n.length&&l(),delete a().list[t.id],f.flush()
for(const e of u(t.id,t))r(e)
return n.length}export function initPresets(e){const t=new Set
for(const e of listPresets())for(const r of u(e.id,e))t.add(r)
let n=0
for(const s of e)s.startsWith("sgplotpre:")&&!t.has(s)&&(r(s),n++)
return n}