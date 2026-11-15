import{system as e}from"@minecraft/server"
import{warnThrottled as t}from"../core/events.js"
import{fmtMoney as o}from"../core/money.js"
import{confirm as r,err as n,flow as i,info as c,modal as a,ok as l}from"../core/ui.js"
import{parseAmount as s,vecStr as f}from"../core/util.js"
import{getSelection as p,outlinePoints as d}from"../we/selection.js"
import{getZoneSelection as u,giveZoneWandIfMissing as m}from"../world/zonewand.js"
import{areaPlan as h,createFromSelection as x,createSpaceAt as $,heightProblem as y,overlapsExisting as w,spaceBoundsAt as v}from"./grid.js"
import{cfg as k,plotName as g,plotSize as P}from"./plots.js"
export const PREVIEW_TICKS=200
const z=new Map
export function groundUnder(e){const t=e.location
return{x:Math.floor(t.x),y:Math.floor(t.y)-1,z:Math.floor(t.z)}}function b(e,t){const o=y(e,t)
if(o)return`A plot space does not fit here: ${o}.`
const r=w(e.id,t)
return r?`A space here would overlap ${g(r)}. Move further away.`:void 0}export function startPlaceHere(a,s){const p=a.dimension,u=groundUnder(a),m=v(u,p.id),h=b(p,m)
if(h)return n(a,h),s?.()
const x={}
z.set(a.id,x)
const y=P()
c(a,`§7The outline shows the §f64x64§7 cell the space would own (build area §f${y.x}x${y.z}§7 in its middle). You will be asked to confirm in 10 seconds.`)
let w=200
const j=()=>{if(z.get(a.id)===x&&a.isValid){!function(e,t){const o=t.cell?{x:t.cell.x,y:t.groundY-6,z:t.cell.z}:t.min,r=t.cell?{x:t.cell.x+63,y:t.groundY+4,z:t.cell.z+63}:t.max
try{for(const t of d(o,r))e.spawnParticle("minecraft:endrod",t)}catch{}}(a,m)
try{a.onScreenDisplay.setActionBar(`§ePlot space preview §7- confirm in §f${Math.ceil(w/20)}s`)}catch(e){t("plots.place.actionbar",e)}w-=10,w>0?e.runTimeout(j,10):(z.delete(a.id),i(a,e=>async function(e,t,i,a,s){const p=P()
if(!await r(e,"Place it?",`§7A plot space with its own §f64x64§7 cell (build area §f${p.x}x${p.z}§7), the outline you just saw:\n§7from §f${f(a.min)}§7 to §f${f(a.max)}§7.\n§7Ground level is the block under your feet; the plot keeps §f6§7 layers under it and everything above.\n§7Price to claim: §f${o(k().defaultPrice)}`,"Place it","Cancel"))return c(e,"Nothing was placed."),s?.()
const d=$(t,i,k().defaultPrice)
return d.ok?l(e,`${g(d.plot)} placed: §f${f(d.plot.min)}§a → §f${f(d.plot.max)}§a.`):n(e,d.error),s?.()}(e,p,u,m,s)))}}
j()}export function markedArea(e){return u(e)??p(e)}export const MARK_HELP="Mark the area with the §fZone Wand§c first: left-click one corner, right-click the opposite corner."
export async function startFill(e,t,i){const f=markedArea(e)
if(!f){const o=m(e)
return n(e,MARK_HELP+(o?" §7A Zone Wand was put in your inventory.":"")),t?.()}const p=i??0
let d=k().defaultPrice
if(void 0===i){const o=await a(e,{title:"Fill with plot spaces",fields:[{key:"price",type:"text",label:"Price to claim one",value:String(k().defaultPrice)}]})
if(!o)return t?.()
if(d=s(o.price),!Number.isFinite(d)||d<0)return n(e,`"${o.price}" is not a valid price.`),t?.()}const u=h({x:f.min.x,y:f.min.y,z:f.min.z},{x:f.max.x,y:f.min.y,z:f.max.z},p,f.dimension.id)
if(!u.ok)return n(e,u.error),t?.()
const $=u.boxes.filter(e=>!b(f.dimension,e)).length
if(!$){const o=y(f.dimension,u.boxes[0])
return n(e,o?`No plot space fits there: ${o}.`:"Every space in that area would overlap an existing space or not fit."),t?.()}const w=u.count-$,v=P()
if(!await r(e,"Fill this area?",`§f${$}§7 plot space(s) fit, one §f64x64§7 cell each with a §f${v.x}x${v.z}§7 build area (${u.countX} x ${u.countZ}`+(w?`, §e${w} skipped§7 - they overlap a space or do not fit`:"")+").\n"+`§7Ground level: §fy ${u.groundY}§7 · price: §f${o(d)}§7 each.`,"Place them","Cancel"))return c(e,"Nothing was placed."),t?.()
const g=x(f,p,d)
return g.ok?l(e,`Created §f${g.plots.length}§a space(s) (${g.countX} x ${g.countZ}).`+(g.skipped?` §7${g.skipped} skipped (overlap).`:"")):n(e,g.error),t?.()}