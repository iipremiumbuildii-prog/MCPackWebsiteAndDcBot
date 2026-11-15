import{world as e}from"@minecraft/server"
import{fmtMoney as o}from"../core/money.js"
import{confirm as t,err as n,flow as r,info as s,menu as i,modal as a,ok as l}from"../core/ui.js"
import{commas as c,duration as p}from"../core/util.js"
import{claimStorageQuiet as d}from"../gens/actions.js"
import{storedOf as u}from"../gens/levels.js"
import{getGen as m,gensInBox as f}from"../gens/storage.js"
import{loadError as g,ownerOnly as y,requestSaveNow as h,requestUnload as v,sharedText as w,tpToPlot as b}from"./claim.js"
import{displayName as P,isPlotOwner as $,isTeamKey as k,plotKeyOf as T,teamOfKey as x}from"./keys.js"
import{confirmUpgrade as j,openClaimMenu as A}from"./menu_claim.js"
import{openPlotSettings as C,openVisit as S}from"./menu_settings.js"
import{goLoad as L,onTheWay as M}from"./nearplot.js"
import{hasSave as N,manifestOf as D}from"./saves.js"
import{deleteSummary as G,requestDeleteForever as U,requestReset as _,requestSurvey as B}from"./wipe.js"
import{cfg as O,plotName as Y,slotOf as E}from"./plots.js"
export{loadError}from"./claim.js"
export const TITLE_MAX=20
export function clipName(e){const o=String(e??"").replace(/§./g,"")
return o.length>20?`${o.slice(0,19)}…`:o}export const MENU_BUTTONS=["§aSave Plot\n§7Save your build now","§aTP to Plot\n§7Places it if packed away","§aClaim a Plot\n§7Pick a free space","§eLeave Plot\n§7Packs it away, not lost","§aClaim All Gens\n§7Collect all gen storage","§bPlot Settings\n§7Home, trust, closing","§6Upgrade Plot\n§7Owner: a bigger plot","§bVisit a Friend\n§7Tour a friend's plot","§cAbandon Plot\n§7Owner: reset to empty","§4Delete Plot Forever\n§7Owner: erase it for good","Close"]
export const UPGRADE_BUTTON=6
export function openPlotMenu(e,o){if(!1===O().enabled)return s(e,"Plots are turned off on this server.")
const t=()=>openPlotMenu(e),{title:n,body:r}=function(e){const o=T(e.id),t=x(o),n=E(o),r=n?`§e${Y(n)}§f — ${w(o)}`:N(o)?"§7packed away — TP to Plot places it.":"§7none yet — TP to Plot places a brand new one.",s=[]
return t&&s.push(`Team: §a${t.name}`),s.push(`§fPlot: ${r}`),{title:t?`§6[${clipName(t.name)}]`:"§6[My Plot]",body:s.join("\n")}}(e),a=[()=>doSave(e),()=>doTp(e),()=>A(e,t),()=>confirmLeave(e),()=>doClaimAll(e),()=>C(e,t),()=>j(e,t),()=>S(e,t),()=>startAbandon(e),()=>confirmDeleteForever(e),void 0],l=$(e.id,T(e.id)),c=MENU_BUTTONS.map((e,o)=>6!==o||l?{text:e,run:a[o]}:void 0)
return i(e,{title:n,body:r,buttons:c.filter(Boolean)})}export const openPlotsMenu=openPlotMenu
export function doSave(e,o=!1){if(!o&&M(e))return
const t=h(e,o=>{e.isValid&&(o.ok?l(e,"Plot saved."):n(e,g(o)))})
!o&&L(e,t,"save",()=>doSave(e,!0))||(t.ok?s(e,"Saving your plot…"):n(e,t.error))}export function doTp(e){const t=b(e)
if(!t.ok)return n(e,t.error)
t.loading&&s(e,`Placing your plot in §e${Y(t.slot)}§7 — you will be teleported when it is ready.`+(t.price>0?` Charged ${o(t.price)}.`:""))}export async function confirmLeave(e){const o=T(e.id)
if(!E(o))return n(e,"Your plot is not placed anywhere right now.")
const r=D(o),i=r?.savedAt?`§7Last save: §f${p((Date.now()-r.savedAt)/1e3)} ago§7.\n`:""
if(!await t(e,"Leave Plot?",`${i}§7It is saved first, then packed away and the space is freed${k(o)?" for the whole team":""}.\n§aThe build is kept§7 - TP to Plot brings it back any time. Nothing is lost.`,"Pack it away","Cancel"))return
const a=v(e,o=>{e.isValid&&(o.ok?l(e,"Your plot is saved and packed away."):n(e,g(o)))})
a.ok?s(e,"Saving your plot…"):n(e,a.error)}export function doClaimAll(t){const r=E(T(t.id))
if(!r)return n(t,"Your plot is packed away — TP to Plot first.")
const i=e.getDimension(r.dim)
let a,p=0,g=0,y=0,h=!1,v=0,w=!1
for(const e of f(r.dim,r.min,r.max)){const o=d(t,i,e.pos)
o.denied?v++:(o.error&&(a??=o.error),o.count>0&&(p++,g+=o.count,y+=o.money??0,o.items&&(h=!0)),u(m(i,e.pos))>0&&o.items&&(w=!0))}const b=v?` §7(${v} gen(s) here are not yours to claim.)`:""
if(g>0){const e=h?"":` for §f${o(y)}§a`,n=w?" §7Some stayed in storage - your inventory is full.":""
return l(t,`Claimed §f${c(g)}§a items from §f${p}§a gen(s)${e}.${n}${b}${a?` §c${a}`:""}`)}return a?n(t,a):s(t,`Nothing to claim yet - the gens on your plot are empty.${b}`)}export function startAbandon(e,o=!1){if(!o&&M(e))return
const t=B(e,o=>r(e,e=>confirmAbandon(e,o)))
return o||!L(e,t,"reset",()=>startAbandon(e,!0))?t.ok?s(e,"Counting what is on your plot…"):n(e,t.error):void 0}export function abandonBody(e){const o=e.gens,t=["§cYour plot is wiped back to an empty plot. It stays yours, in the same space.","§7Lost for ever:",`§f- ${c(e.blocks)} block(s)`,`§f- ${c(e.containers)} container(s) and the ${c(e.items)} item(s) in them §c(destroyed, not dropped)`]
return o.stored>0&&t.push(`§f- ${c(o.stored)} item(s) stored in its gens §7(Claim All Gens first to keep them)`),o.publicGens&&t.push(`§f- ${o.publicGens} public gen(s)`),t.push(`§7Given back: §f${o.owned}§7 gen(s) return to their owners as eggs.`),t.push("§7The save becomes the empty plot. There is no undo."),t.join("\n")}export async function confirmAbandon(e,o){return o?.ok?await t(e,"Abandon Plot?",abandonBody(o),"Wipe it","Cancel")?F(e):s(e,"Nothing was changed."):n(e,g(o??{}))}function F(e,o=!1){if(!o&&M(e))return
const t=_(e,o=>{if(e.isValid)return o.ok?void l(e,"Your plot was reset to empty."+(o.eggs?` ${o.eggs} gen egg(s) went back to their owners.`:"")):n(e,g(o))})
return o||!L(e,t,"reset",()=>F(e,!0))?t.ok?s(e,"Wiping your plot…"):n(e,t.error):void 0}export async function confirmDeleteForever(e){const o=y(e)
if(o)return n(e,o)
const r=G(e)
if(!r.exists)return n(e,"You have no plot to delete.")
const s=P(r.key,e.name),i=r.gens
if(!await t(e,"Delete Plot Forever?",`§cThe whole build of §f${s}§c and its save are erased for ever.\n§7Given back: §f${i.owned}§7 gen(s) return to their owners as eggs.\n`+(i.stored>0?`§7Lost: §f${c(i.stored)}§7 item(s) stored in them (Claim All Gens first).\n`:"")+"§cThere is no undo and no refund.","Continue","Cancel"))return
const l=await a(e,{title:"Really delete it?",fields:[{key:"name",type:"text",label:`§cLast chance.§r Type §f${s}§r to delete it for ever.`,placeholder:s}]})
if(!l)return
const p=e=>String(e??"").replace(/§./g,"").trim().toLowerCase()
return p(l.name)!==p(s)?n(e,"The name did not match - nothing was deleted."):V(e)}function V(e,o=!1){if(!o&&M(e))return
const t=U(e,o=>{if(e.isValid)return o.ok?void l(e,"The plot was deleted for ever."+(o.eggs?` ${o.eggs} gen egg(s) went back to their owners.`:"")):n(e,g(o))})
!o&&L(e,t,"delete",()=>V(e,!0))||(t.ok?t.queued&&s(e,"Deleting your plot…"):n(e,t.error))}export const plotsPlayerMenu={text:"Plots",icon:"textures/items/bed_red",group:"base",open:e=>openPlotMenu(e)}
