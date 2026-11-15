import{err as e,info as t,ok as o}from"../core/ui.js"
import{CELL as r,isCellSlot as s}from"./cells.js"
import{isBusy as a,queueCaptureState as l,slotLoaded as n}from"./jobs.js"
import{freeStateOf as c,spacesWithoutState as i}from"./states.js"
import{legacySpaces as p}from"./migrate.js"
import{listPlots as d,plotAt as f,plotName as h}from"./plots.js"
export function spaceAround(e,t){const o=f(e,t)
if(o)return o
const s=Math.floor(t.x),a=Math.floor(t.z),l="string"==typeof e?e:e.id
return d().find(e=>e.dim===l&&e.cell&&s>=e.cell.x&&s<e.cell.x+r&&a>=e.cell.z&&a<e.cell.z+r)}function u(e){const t=e.slice(0,6).map(h).join(", ")
return e.length>6?`${t} +${e.length-6} more`:t}export function cellWarnings(){const e=[],t=p()
t.length&&e.push(`§c${t.length} space(s) are closer than 64 blocks to another one§7 (${u(t)}). They keep the old fixed box and cannot hold a full-cell save or grow. Delete them and place them again (64 apart) when they are free.`)
const o=i()
return o.length&&e.push(`§eNo unclaimed state saved for ${o.length} space(s)§7 (${u(o)}): a released plot is cleared to air + the template.`),e}export function stateProblem(e){return s(e)?e.ownerId||e.reserved?`${h(e)} is not free - a player's plot is in it.`:a(e.id)?`${h(e)} is busy — try again in a moment.`:n(e)?void 0:`${h(e)}'s chunks are not loaded - go closer to it.`:`${h(e)} is closer than 64 blocks to another space (legacy).`}export const KIND_TEXT={cell:"unclaimed cell",area:"unclaimed plot area"}
export function saveStateOf(r,s,a="cell"){const n=stateProblem(s)
if(n)return e(r,n)
const i=!!c(s,a),p=l(s,t=>{r.isValid&&(t.ok?o(r,`${h(s)}'s ${KIND_TEXT[a]} is ${i?"updated":"saved"} (${t.slabs} slab(s) with blocks).`):e(r,`Could not save ${h(s)}'s ${KIND_TEXT[a]}: ${t.error??t.reason}.`))},a)
return p.ok?t(r,`Saving ${"area"===a?"its plot area (the base area in the middle of the cell)":"its whole 64x64 cell"} as ${h(s)}'s ${KIND_TEXT[a]}…`):e(r,p.error)}export function saveStateHere(t,o="cell"){const r=spaceAround(t.dimension,t.location)
return r?saveStateOf(t,r,o):e(t,"Stand inside a plot space's 64x64 cell first.")}export function saveStateAll(e,r="cell"){let a=0
const n=[]
let c=0,i=0
for(const t of d())!s(t)||t.ownerId||t.reserved||(stateProblem(t)?n.push(t):l(t,t=>{t.ok?c++:i++,c+i===a&&e.isValid&&o(e,`The ${KIND_TEXT[r]} is saved for ${c} free space(s).${i?` §c${i} failed.`:""}`)},r).ok?a++:n.push(t))
if(!a&&!n.length)return t(e,"There are no free cell spaces to save.")
const p=n.length?` §e${n.length} skipped (not loaded or busy): ${u(n)}.`:""
return t(e,`Saving the ${KIND_TEXT[r]} of ${a} free space(s)…${p}`)}