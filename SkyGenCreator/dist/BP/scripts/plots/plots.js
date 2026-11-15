import{Store as e}from"../core/db.js"
import{DIM_IDS as t,dimIndex as n,roundMoney as o}from"../core/util.js"
import{addOwner as r,createRegion as i,deleteRegion as a,getRegion as s,listRegions as c,redefineRegion as l,removeOwner as u,setFlag as d,setPriority as f}from"../world/regions.js"
import{areaBox as m,CELL as x,centredArea as p,clipToWorld as g,isCellSlot as h,levelOf as w}from"./cells.js"
const y=new e("plots",()=>({nextId:1,list:[]})),z=new e("plotcfg",()=>({}))
export const CFG_DEFAULTS={enabled:!0,size:{x:6,y:15,z:6},layersBelowClick:4,gap:4,defaultPrice:0,autosaveSeconds:120,autoLoadOnJoin:!1,saveEntities:!0,priority:50,cornerBlock:"",visitsEnabled:!0,defaultVisitors:!0}
let v
export function cfg(){return v||(v={...CFG_DEFAULTS,...z.data}),v}export function setCfg(e,t){cfg()[e]=t,z.data[e]=t,z.save()}export function plotSize(){const e=cfg().size??CFG_DEFAULTS.size
return{x:Math.max(1,Math.floor(e.x)),y:Math.max(1,Math.floor(e.y)),z:Math.max(1,Math.floor(e.z))}}export function sameSize(e,t){return!!e&&!!t&&e.x===t.x&&e.y===t.y&&e.z===t.z}export function sizeOfSlot(e){return{x:e.max.x-e.min.x+1,y:e.max.y-e.min.y+1,z:e.max.z-e.min.z+1}}export function sizeKey(e){return`${e.x}x${e.y}x${e.z}`}let b=!0,M=[],P=new Map,I=[]
export function touch(){b=!0,y.save()}function S(){b&&function(){M=t.map(()=>[]),I=t.map(()=>{}),P=new Map
for(const e of y.data.list){const t=n(e.dim)
M[t].push(e)
const o=I[t]
if(o)for(const t of["x","y","z"])o.min[t]=Math.min(o.min[t],e.min[t]),o.max[t]=Math.max(o.max[t],e.max[t])
else I[t]={min:{...e.min},max:{...e.max}}
if(e.ownerId){const t=P.get(e.ownerId)
t?t.push(e):P.set(e.ownerId,[e])}}b=!1}()}export function inBox(e,t){return t.x>=e.min.x&&t.x<=e.max.x&&t.y>=e.min.y&&t.y<=e.max.y&&t.z>=e.min.z&&t.z<=e.max.z}export function boxesOverlap(e,t){return!(e.max.x<t.min.x||e.min.x>t.max.x||e.max.y<t.min.y||e.min.y>t.max.y||e.max.z<t.min.z||e.min.z>t.max.z)}export function plotsIn(e){return S(),M[n(e)]??[]}export function plotAt(e,t){S()
const o=n(e),r=I[o],i={x:Math.floor(t.x),y:Math.floor(t.y),z:Math.floor(t.z)}
if(r&&inBox(r,i))for(const e of M[o])if(inBox(e,i))return e}export function getPlotsOf(e){return S(),[...P.get(e)??[]]}export function slotOf(e){return getPlotsOf(e)[0]}export function listPlots(){return y.data.list}export function freePlots(){return y.data.list.filter(e=>!e.ownerId&&!e.noClaim)}export function getPlot(e){const t=Math.trunc(Number(e))
if(Number.isFinite(t))return y.data.list.find(e=>e.id===t)}export function plotName(e){return e.label?e.label:e.field&&e.num?`Plots ${e.field} #${e.num}`:`Space #${e.id}`}function F(e){let t=0
for(const n of y.data.list)n.field===e&&n.num>t&&(t=n.num)
return t+1}export function newField(){const e=y.data.list.reduce((e,t)=>Math.max(e,t.field??0),0),t=Math.max(y.data.nextField??1,e+1)
return y.data.nextField=t+1,t}export function assignFields(){const e=y.data.list.filter(e=>!e.field||!e.num).sort((e,t)=>e.id-t.id)
if(!e.length)return 0
for(const t of e)t.field=1,t.num=F(1)
return touch(),e.length}export function nextPlotId(){return y.data.nextId}export function isTrusted(e,t){return(e.trusted??[]).some(e=>e.id===t)}export function slotState(e){return e.pending?"pending":e.ownerId?"loaded":"free"}let O={members:e=>[{id:e,name:void 0}],noPvp:e=>{}}
export function setSlotPolicy(e){O={...O,...e}}function C(e){d(e.region,"build",!1),f(e.region,cfg().priority)}function A(e,t){const n=!(e.ownerId&&!0===O.noPvp(e.ownerId))&&void 0
return t.flags.pvp!==n&&(d(e.region,"pvp",n),!0)}export function syncPvp(e){const t=s(e.region)
return!!t&&A(e,t)}export function syncAllPvp(){const e=new Map(c().map(e=>[e.name.toLowerCase(),e]))
let t=0
for(const n of y.data.list){const o=e.get(String(n.region).toLowerCase())
o&&A(n,o)&&t++}return t}export function syncRegionOwners(e){const t=s(e.region)
if(!t)return
syncPvp(e)
const n=new Map
if(e.ownerId)for(const t of O.members(e.ownerId))n.set(t.id,t.name??e.ownerName??"?")
for(const t of e.trusted??[])n.set(t.id,t.name)
for(const o of[...t.owners])n.has(o)||u(e.region,o)
for(const[o,i]of n)t.owners.includes(o)||r(e.region,o,i)}export function renameRegionOwner(e,t,n){const o=s(e.region)
o&&o.owners.includes(t)&&(u(e.region,t),r(e.region,t,n))}export function createPlot(e,t,n,r,c=1,l=void 0){const u=y.data.nextId,d=`plot_${u}`
s(d)&&a(d)
const f=i(d,e,t,n)
if(!f.ok)return{ok:!1,error:f.error}
y.data.nextId=u+1
const m={id:u,field:c,num:F(c),region:d,dim:"string"==typeof e?e:e.id,min:{...f.region.min},max:{...f.region.max},price:Math.max(0,o(r??cfg().defaultPrice)||0),trusted:[],clean:!1}
return l&&(m.cell={x:l.cell.x,z:l.cell.z},m.groundY=l.groundY,m.level=0,m.legacy=!1),y.data.list.push(m),C(m),touch(),{ok:!0,plot:m}}export function deletePlot(e){const t=y.data.list,n=t.indexOf(e)
return!(n<0||(t.splice(n,1),a(e.region),touch(),0))}export function setPlotPrice(e,t){e.price=Math.max(0,o(t)||0),touch()}export function setHolder(e,t,n,o,r){e.ownerId=t,e.ownerName=n,e.trusted=o?o.map(e=>({id:e.id,name:e.name})):[],e.home=r?{...r}:void 0,e.since=Date.now(),e.pending=!1,e.savedForUnload=!1,e.dirty=!1,syncRegionOwners(e),touch()}export function clearHolder(e){h(e)&&e.clean&&setBuildArea(e,baseArea(e),0),e.ownerId=void 0,e.ownerName=void 0,e.trusted=[],e.since=void 0,e.home=void 0,e.pending=!1,e.savedForUnload=!1,e.dirty=!1,e.lastSave=void 0,syncRegionOwners(e),touch()}export function reconcileRegions(){const e=new Set(c().map(e=>e.name.toLowerCase()))
let t=0
for(const n of y.data.list)e.has(n.region.toLowerCase())||i(n.region,n.dim,n.min,n.max).ok&&(C(n),syncRegionOwners(n),t++)
return t&&console.warn(`[SkyGen] plots: re-created ${t} missing space region(s).`),t}export function baseWidthOf(e){const t=Math.floor(Number(e?.baseWidth)),n=plotSize()
return Number.isFinite(t)&&t>=1&&t<=x?{x:t,z:t}:{x:n.x,z:n.z}}export function baseArea(e){const t=baseWidthOf(e)
return p(t.x,t.z)}export function setBaseWidth(e,t){const n=Math.floor(Number(t))
e.baseWidth=Number.isFinite(n)&&n>=1&&n<=x?n:void 0,!h(e)||e.ownerId||e.reserved||setBuildArea(e,baseArea(e),0),touch()}export function setPlotLabel(e,t){const n=String(t??"").replace(/§./g,"").trim().slice(0,20)
e.label=n||void 0,touch()}export function setClaimable(e,t){e.noClaim=!t||void 0,touch()}export function setBuildArea(e,t,n){void 0!==n&&(e.level=w(n))
const o=m(e,t,e.level),r=g(o,e.dim)??o
e.min=r.min,e.max=r.max,s(e.region)&&l(e.region,e.dim,r.min,r.max),touch()}