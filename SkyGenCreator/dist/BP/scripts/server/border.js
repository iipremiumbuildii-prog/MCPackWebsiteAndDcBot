import{GameMode as e,system as r,world as t}from"@minecraft/server"
import{acExempt as o}from"../anticheat/movement_exempt.js"
import{command as n}from"../core/cmd.js"
import{Store as i}from"../core/db.js"
import{every as s,safe as a}from"../core/events.js"
import{isAdmin as d,requireAdmin as c}from"../core/perm.js"
import{err as m,menu as l,modal as u,ok as p}from"../core/ui.js"
import{commas as f,DIM_IDS as y,prettyId as h}from"../core/util.js"
import{intOr as b,oneLine as B}from"./common.js"
export const BORDER_DEFAULTS={message:"§cYou have reached the edge of the world."}
const g=1e6,x=new i("server_border",()=>({dims:{},message:BORDER_DEFAULTS.message})),v=new Map,k=new Map
export function getBorder(e){const r=x.data.dims[e]
return r?.on?r:void 0}export function setBorder(e,r,t,o=!0){const n=Math.max(10,Math.min(g,Math.floor(t)))
return x.data.dims[e]={on:o,cx:Math.floor(r.x)+.5,cz:Math.floor(r.z)+.5,r:n},x.save(),x.data.dims[e]}export function setBorderOn(e,r){const t=x.data.dims[e]
return!!t&&(t.on=!!r,x.save(),!0)}export function insideBorder(e,r){return Math.abs(r.x-e.cx)<=e.r&&Math.abs(r.z-e.cz)<=e.r}export function bypassesBorder(r){const t=r.getGameMode()
return d(r)&&(t===e.Creative||t===e.Spectator)}export function pushBack(e,t,n=x.data.message,i=!1){o(e,"move",20),e.teleport(function(e,r){const t=v.get(e.id)
if(t&&t.dim===e.dimension.id&&insideBorder(r,t))return{x:t.x,y:t.y,z:t.z}
const o=Math.min(1.5,r.r/2),n=(e,t)=>Math.max(t-r.r+o,Math.min(t+r.r-o,e)),i=e.location
return{x:n(i.x,r.cx),y:i.y,z:n(i.z,r.cz)}}(e,t),{dimension:e.dimension}),function(e,t,o=!1){e.onScreenDisplay.setActionBar(t)
const n=r.currentTick
!o&&n-(k.get(e.id)??-1e3)<60||(k.set(e.id,n),m(e,t))}(e,n||BORDER_DEFAULTS.message,i)}export function checkBorders(){for(const e of t.getAllPlayers()){const r=getBorder(e.dimension.id),t=e.location
r&&!insideBorder(r,t)?bypassesBorder(e)||pushBack(e,r):v.set(e.id,{dim:e.dimension.id,x:t.x,y:t.y,z:t.z})}}function w(e){const o=e.source
if(!o||"minecraft:player"!==o.typeId)return
let n
try{n=e.projectile?.typeId}catch{return}if("minecraft:ender_pearl"!==n)return
const i=getBorder(e.dimension.id)
if(!i||insideBorder(i,e.location))return
const s=t.getAllPlayers().find(e=>e.id===o.id)
s&&!bypassesBorder(s)&&r.runTimeout(a("server.border.pearl",()=>{if(!s.isValid)return
const e=getBorder(s.dimension.id)
e&&pushBack(s,e,"§cYour ender pearl landed outside the world border.",!0)}),1)}export function initBorder(){s(10,"server.border",checkBorders),t.afterEvents.projectileHitBlock.subscribe(a("server.border.pearlBlock",w)),t.afterEvents.projectileHitEntity.subscribe(a("server.border.pearlEntity",w)),t.afterEvents.playerLeave.subscribe(e=>{v.delete(e.playerId),k.delete(e.playerId)})}function M(e){const r=x.data.dims[e]
return r?`§f${h(e)}§7: ${r.on?"§aon":"§coff"}§7, radius §f${f(r.r)}§7 around §f${Math.floor(r.cx)}, ${Math.floor(r.cz)} §8(${f(2*r.r+1)} x ${f(2*r.r+1)} blocks)`:`§f${h(e)}§7: §8not set`}export function openBorderAdmin(e,r){if(!d(e))return m(e,"Admins only.")
const t=()=>openBorderAdmin(e,r)
return l(e,{title:"World Border",body:`${y.map(M).join("\n")}\n\n§7Players past the edge are put back inside with a warning. Admins in creative or spectator pass freely. Ender pearls that land outside are undone.\n§8Stand where the centre should be before editing a dimension.`,buttons:y.map(r=>({text:`${h(r)}\n§8${x.data.dims[r]?.on?"on":"off"}`,run:()=>async function(e,r,t){const o=x.data.dims[r],n=e.dimension.id===r,i=await u(e,{title:`Border: ${h(r)}`,fields:[{key:"on",type:"toggle",label:"Border on",value:o?.on??!0},{key:"radius",type:"text",label:"Radius in blocks from the centre (10 or more)",value:String(o?.r??500)},n&&{key:"centre",type:"toggle",label:"Move the centre to where I am standing now",value:!o},{key:"message",type:"text",label:"Warning shown when a player is pushed back",value:x.data.message}]})
if(!i)return t()
if(!c(e))return
const s=b(i.radius,NaN)
return!Number.isFinite(s)||s<10||s>g?m(e,`The radius must be between 10 and ${f(g)}.`):o||i.centre?(setBorder(r,i.centre?e.location:{x:o.cx,z:o.cz},s,!!i.on),x.data.message=B(i.message,200)||BORDER_DEFAULTS.message,x.save(),p(e,`Border saved. ${M(r)}`),t()):m(e,`Stand in the ${h(r)} and tick "move the centre" to place a new border.`)}(e,r,t)})),back:r})}n({name:"border",description:"World border for the dimension you are in (centre = where you stand)",permission:"admin",params:[{name:"action",type:"enum",values:["set","on","off","info"]},{name:"radius",type:"int",optional:!0}]},(e,r,t)=>{const o=e.player.dimension.id
return"info"===r?e.reply(y.map(M).join("\n")):"set"===r?void 0===t||t<10?e.fail("Usage: /border set <radius> (at least 10) - the centre is where you stand."):(setBorder(o,e.player.location,t,!0),p(e.player,`Border set. ${M(o)}`)):setBorderOn(o,"on"===r)?p(e.player,M(o)):e.fail("There is no border in this dimension yet - use /border set <radius> first.")})
