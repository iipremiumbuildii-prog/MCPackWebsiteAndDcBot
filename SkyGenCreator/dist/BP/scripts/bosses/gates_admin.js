import{requireAdmin as e}from"../core/perm.js"
import{confirm as t,err as o,menu as n,modal as a,ok as r}from"../core/ui.js"
import{fmtMoney as s}from"../core/money.js"
import{bossById as i}from"./data.js"
import{arenaLine as l,openArenaAdmin as c}from"./gates_arena_admin.js"
import{bossOf as d,COOLDOWN_MAX as p,COST_MAX as u,forwardOf as h,GATES as f,gateOfBoss as g}from"./gates_data.js"
import{REMOVE_RADIUS as m,removeAllGates as b,removeGate as y,removeNearest as $}from"./gates_remove.js"
import{allGates as w,allowMore as v,costOf as x,defaultPrice as k,gateById as _,gateEntity as G,gatesOfBoss as A,placeGate as R,setAllowMore as C,setGateCost as N}from"./gates_store.js"
export const GATE_ICON="textures/items/ender_eye"
const j={"minecraft:overworld":"Overworld","minecraft:nether":"Nether","minecraft:the_end":"The End"},E={"0,1":"south","0,-1":"north","1,0":"east","-1,0":"west"},M=e=>`${Math.floor(e.x)}, ${Math.floor(e.y)}, ${Math.floor(e.z)}`,P=e=>{const t=h(e)
return E[`${Math.round(t.x)},${Math.round(t.z)}`]??`${Math.round(e)} degrees`},S=e=>{const t=x(e).price
return t>0?s(t):"free"}
export function openGatesAdmin(a,s){const i=()=>openGatesAdmin(a,s),l=t=>()=>e(a)?t():void 0,c=v()
return n(a,{title:"Boss Gates",body:"§7A boss gate is a big, unkillable shrine. Players tap it for the boss's lore, health, drops and top slayers, and can §fChallenge§7 it for the gate's price in money: they are teleported to that boss's §farena§7 and the boss comes out there after a short countdown. Class drops, the 3% floor and the void / lava rules work as for any boss.\n\n§fSet up a boss:§7 pick it, then §fArena§7 - stand where players should land and tap Set arena spawn here, then stand where the boss should appear and tap Set boss spawn here.\n§fPlace a gate:§7 pick the boss, look the way it should stand, tap §fPlace Here§7 - it appears a few blocks in front of you, facing you.\n§fRemove a gate:§7 tap it and pick Remove Gate, or stand next to it and use Remove Nearest.\n\n§fMore gates per boss: "+(c?"§aon":"§coff"),buttons:[...f.map(e=>{const t=A(e.boss).length,o=d(e)
return{text:`${o.name}\n§7${t?`${t} placed`:"not placed yet"}`,icon:o.icon,run:l(()=>openBossGates(a,e,i))}}),{text:`Remove Nearest\n§7within ${m} blocks`,icon:"textures/ui/trash_default",run:l(()=>{const e=$(a)
return e.ok?r(a,`Removed the ${e.name}.`):o(a,e.msg),i()})},{text:"Remove All Gates\n§7every gate, for good",icon:"textures/ui/trash_default",run:l(async()=>{const o=`Remove EVERY boss gate (${w().length} placed, and any other gate entity that is loaded)? Arenas, prices and slayer counts are kept.`
if(!await t(a,"Remove All Gates",o,"Remove All"))return i()
if(!e(a))return
const n=b()
return r(a,`Removed ${n.records} gate${1===n.records?"":"s"} (${n.entities} more gate entit${1===n.entities?"y":"ies"} cleared). Gates in unloaded places go when they load.`),i()})},{text:`More Gates: ${c?"on":"off"}\n§7${c?"tap: one per boss":"tap: allow several"}`,icon:"textures/ui/color_plus",run:l(()=>{const e=C(!c)
return r(a,e?"Several gates per boss are allowed now.":"One gate per boss again (gates already placed stay)."),i()})}],back:s})}export function openBossGates(t,a,i){const d=()=>openBossGates(t,a,i),p=o=>()=>e(t)?o():void 0,u=A(a.boss),h=u.length>0&&!v(),f=u.map(e=>`§f${e.id}§7 at ${M(e)} (${j[e.dim]??e.dim}), facing ${P(e.rot)} - ${S(e)}, ${x(e).cooldown}s cooldown`)
return n(t,{title:a.name,body:`§7${a.lore}\n\n§fArena: ${l(a.boss)}\n§fDefault price: §7${s(k(a.boss))}\n\n${f.length?f.join("\n"):"§7No gate placed yet."}`,buttons:[{text:"Arena\n§7where the fight happens",icon:"textures/ui/world_glyph_color",run:p(()=>c(t,a.boss,d))},{text:h?"Place Here\n§7one is placed already":"Place Here\n§7in front of you",icon:"textures/ui/color_plus",run:p(()=>{const e=R(t,a.boss)
if(!e.ok)return o(t,e.msg)
r(t,`The ${a.name} stands at ${M(e.gate)}, facing you. Players tap it to open it.`)})},...u.map(e=>({text:`Gate ${e.id}\n§7${M(e)}`,icon:GATE_ICON,run:p(()=>openGateEdit(t,e,d))}))],back:i})}export function openGateEdit(d,h,f){const m=_(h?.id)
if(!m)return o(d,"That gate is gone."),f?.()
const b=g(m.boss),$=()=>openGateEdit(d,m,f),w=t=>()=>e(d)?t():void 0,v=x(m),A=!!G(m)
return n(d,{title:`${b.name} (${m.id})`,body:`§7At §f${M(m)}§7 in the ${j[m.dim]??m.dim}, facing ${P(m.rot)}.\n§7Challenge price: §f${S(m)}\n§7Cooldown: §f${v.cooldown}s\n§7Bring nearby players: §f${v.bring?"on":"off"}\n§7Arena: ${l(m.boss)}\n`+(A?"§aThe gate is standing.":"§eThe gate is not loaded (or missing): it is put back when a player comes near."),buttons:[{text:"Price & Cooldown\n§7money, bring players",icon:"textures/ui/settings_glyph_color_2x",run:w(()=>async function(t,n,l){const c=g(n.boss),d=x(n),h=await a(t,{title:`${c.name}: price`,fields:[{key:"price",type:"text",label:`Challenge price in money (0-${u})\n§7Paid once per challenge, given back if the fight can't start. 0 = free. Default ${s(k(n.boss))}.`,placeholder:String(k(n.boss)),value:String(d.price)},{key:"cooldown",type:"text",label:`Cooldown between challenges, seconds (0-${p})\n§7Counted from each challenge, for everyone.`,placeholder:"60",value:String(d.cooldown)},{key:"bring",type:"toggle",label:"Bring nearby players\n§7Others who tap this gate during the fight can Join Fight for free.",value:d.bring}],submit:"Save"})
if(!h)return l()
if(!e(t))return
const f=""===h.price?void 0:Number(h.price),m=""===h.cooldown?void 0:Number(h.cooldown),b=N(n.id,{price:Number.isFinite(f)?f:void 0,cooldown:Number.isFinite(m)?m:void 0,bring:!!h.bring})
if(!b)return void o(t,"That gate is gone.")
const y=i(n.boss)
return r(t,`${y?.name??c.name}'s gate: a challenge costs ${S(n)}, ${b.cooldown}s cooldown, bring nearby players ${b.bring?"on":"off"}.`),l()}(d,m,$))},{text:"Arena\n§7where the fight happens",icon:"textures/ui/world_glyph_color",run:w(()=>c(d,m.boss,$))},{text:"Remove Gate\n§7takes it away",icon:"textures/ui/trash_default",run:w(async()=>await t(d,b.name,`Remove the ${b.name} at ${M(m)}? It is taken away for good.`,"Remove")?e(d)?(y(m.id),r(d,`Removed the ${b.name}.`),f?.()):void 0:$())}],back:f})}