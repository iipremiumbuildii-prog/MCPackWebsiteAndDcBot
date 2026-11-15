import{world as e}from"@minecraft/server"
import{fmtMoney as t}from"../core/money.js"
import{requireAdmin as s}from"../core/perm.js"
import{confirm as r,err as o,menu as n,modal as l,ok as a}from"../core/ui.js"
import{parseAmount as i}from"../core/util.js"
import{echestCfg as c,LIMITS as f,priceTable as h,resetEchestCfg as u,setEchestCfg as m,setUnlockedCount as p,unlockedCount as d}from"./config.js"
import{SLOTS as b}from"./ids.js"
import{syncPlayer as y}from"./slots.js"
export function syncAll(){const t=c()
for(const s of e.getAllPlayers())y(s,t)}export function priceTableText(e=c()){let s=0
const r=h(e).map(({slot:e,price:r})=>(s+=r,`§fSlot ${e}: §a${t(r)}`))
return r.push(`§7All ${b-e.start} slots: ${t(s)}`),r}export function parseGrowth(e){const t=String(e??"").trim().toLowerCase(),s=/^(\d+(?:\.\d+)?)\s*%$/.exec(t)
if(s)return 1+Number(s[1])/100
const r=/^(\d+(?:\.\d+)?)\s*x?$/.exec(t)
return r?Number(r[1]):NaN}export function openEchestAdmin(h,g){if(!s(h))return
const x=()=>openEchestAdmin(h,g),w=c(),k=[w.enabled?"§aLocked slots are ON.":"§cLocked slots are OFF - every slot is open.",`§fPlayers start with §e${w.start}§f slots; the rest cost ${t(w.base)} rising x${w.growth} a slot.`,"",...priceTableText(w)].join("\n")
return n(h,{title:"Ender Chest Slots",body:k,buttons:[{text:"Settings\n§8on/off, start, prices",icon:"textures/ui/settings_glyph_color_2x",run:()=>async function(e,r){const n=c(),h=await l(e,{title:"Ender Chest Settings",fields:[{key:"enabled",type:"toggle",label:"§fLocked slots on\n§7Off = every slot open, all lock items removed (no items lost)",value:n.enabled},{key:"start",type:"slider",label:"§fStarting slots",min:0,max:b,value:n.start},{key:"base",type:"text",label:"§fPrice of the first slot to buy",placeholder:"1000",value:String(n.base)},{key:"growth",type:"text",label:"§fEach next slot costs x times the last\n§71.4 = +40%, 1 = all the same price",placeholder:"1.4",value:String(n.growth)},{key:"closeChest",type:"toggle",label:"§fClicking a lock closes the ender chest\n§7Off = the confirm waits until they close it",value:n.closeChest}],submit:"Save"})
if(!h||!s(e))return r()
const u=i(h.base),p=parseGrowth(h.growth)
return!Number.isFinite(u)||u<f.baseMin||u>f.baseMax||u!==Math.round(u)?(o(e,`The first price must be a whole amount from ${t(f.baseMin)} to ${t(f.baseMax)}.`),r()):!Number.isFinite(p)||p<f.growthMin||p>f.growthMax?(o(e,`The growth must be from ${f.growthMin} to ${f.growthMax} (like 1.4).`),r()):(m({enabled:!!h.enabled,start:h.start,base:u,growth:p,closeChest:!!h.closeChest}),syncAll(),a(e,h.enabled?"Ender chest settings saved.":"Locked slots are OFF - every lock item was taken out."),r())}(h,x)},{text:"Set a Player's Slots\n§8online players",icon:"textures/ui/permissions_member_star",run:()=>async function(t,r){const n=e.getAllPlayers()
if(!n.length)return r()
const i=c(),f=await l(t,{title:"Set a Player's Slots",fields:[{key:"who",type:"dropdown",label:"§fPlayer (online)",options:n.map(e=>`${e.name} (${d(e,i)})`),value:0},{key:"n",type:"slider",label:`§fUnlocked slots\n§7Never fewer than the ${i.start} starting slots`,min:i.start,max:b,value:i.start}],submit:"Set"})
if(!f||!s(t))return r()
const h=n[f.who]
return h?.isValid?(p(h,f.n),y(h),a(t,`${h.name} now has ${d(h)}/${b} ender chest slots.`),r()):(o(t,"That player left."),r())}(h,x)},{text:"Reset to Defaults\n§8$1,000 x1.4, 3 slots",icon:"textures/ui/refresh_light",run:async()=>{if(await r(h,"Reset Settings","Back to the default prices and 3 starting slots? Players keep the slots they bought.","Reset")){if(!s(h))return
u(),syncAll(),a(h,"Ender chest settings are back to the defaults.")}return x()}}],back:g})}