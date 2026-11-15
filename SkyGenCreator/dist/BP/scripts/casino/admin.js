import{fmtMoney as e}from"../core/money.js"
import{isAdmin as t,requireAdmin as n}from"../core/perm.js"
import{settings as a}from"../core/settings.js"
import{clip as i,confirm as o,err as r,menu as s,modal as l,ok as d}from"../core/ui.js"
import{compact as m,parseAmount as u}from"../core/util.js"
import{casinoCfg as c,gameCfg as f,getGame as p,listGames as b,RTP_MIN as y,setCasinoCfg as g,setGameCfg as $}from"./core.js"
import{casinoTotals as x,clearAllStats as h}from"./stats.js"
const k=t=>t>=1e3?`${a().currency}${m(t)}`:e(t)
function v(e){const t=f(e.id)
return e.external?(t.enabled?"§alisted":"§chidden")+"§7, set in Market":i(`${t.enabled?"§aon":"§coff"}§7 ${k(t.minBet)}-${k(t.maxBet)} ${t.rtp}%`)}export function openCasinoAdmin(a,m){if(!t(a))return r(a,"Admins only.")
const k=()=>openCasinoAdmin(a,m),C=e=>()=>n(a)?e():void 0,w=c(),B=x(),A=B.wagered>0?`${(B.paid/B.wagered*100).toFixed(1)}%`:"-"
return s(a,{title:"Casino Settings",body:[`§7Casino: ${w.enabled?"§aopen":"§cclosed"}§7. Idle rounds finish after §f${w.timeoutMin} min§7.`,`§7Big wins announced from: §f${w.broadcastAt>0?e(w.broadcastAt):"never"}`,`§7Rounds played: §f${B.played}`,`§7Wagered: §f${e(B.wagered)}§7, paid out: §f${e(B.paid)}§7 (${A})`,"§7House kept: "+(M=B.house,M>=0?`§a+${e(M)}`:`§c-${e(-M)}`),"","§7RTP is what a game pays back on average; the rest is the house edge (97% = 3%)."].join("\n"),buttons:[{text:"General\n§7open, alerts, timeout",icon:"textures/ui/settings_glyph_color_2x",run:C(()=>async function(e,t){const a=c(),i=await l(e,{title:"Casino: General",fields:[{key:"enabled",type:"toggle",label:"Casino open\n§7Off hides every game. Rounds in progress can still be finished.",value:a.enabled},{key:"broadcastAt",type:"text",label:"Announce a win to everyone from a profit of (0 = never; 100k, 1m...)",value:String(a.broadcastAt)},{key:"timeoutMin",type:"text",label:"Finish a round left idle after this many minutes (1 - 120)",value:String(a.timeoutMin)}]})
if(!i)return t()
if(!n(e))return
const o=g({enabled:!!i.enabled,broadcastAt:u(i.broadcastAt),timeoutMin:Number(i.timeoutMin)})
return o.ok?d(e,"Casino settings saved."):r(e,o.error),t()}(a,k))},...b().map(e=>({text:`${i(e.name)}\n${v(e)}`,icon:e.icon,run:C(()=>async function(e,t,a){const i=p(t)
if(!i)return a()
const o=f(t)
if(i.external){const r=await l(e,{title:i.name,fields:[{key:"enabled",type:"toggle",label:`Show ${i.name} in the Casino list\n§7Stakes, tax and on/off: Economy & Shop > Market.`,value:o.enabled}]})
if(!r)return a()
if(!n(e))return
return $(t,{enabled:!!r.enabled}),d(e,`${i.name} is ${r.enabled?"listed in":"hidden from"} the Casino.`),a()}const s=await l(e,{title:i.name,fields:[{key:"enabled",type:"toggle",label:`${i.name} is open`,value:o.enabled},{key:"minBet",type:"text",label:"Minimum bet (1.5k and 2m work)",value:String(o.minBet)},{key:"maxBet",type:"text",label:"Maximum bet",value:String(o.maxBet)},{key:"rtp",type:"text",label:`RTP % (${y} - 100): paid back on average. 97 = a 3% house edge.`,value:String(o.rtp)}]})
if(!s)return a()
if(!n(e))return
const m=$(t,{enabled:!!s.enabled,minBet:u(s.minBet),maxBet:u(s.maxBet),rtp:Number(String(s.rtp).replace("%","").trim())})
return m.ok?d(e,`${i.name} saved.`):r(e,m.error),a()}(a,e.id,k))})),{text:"§cClear casino stats",run:C(async()=>await o(a,"Clear casino stats","Wipe every player's casino stats and the casino totals? Money is not touched.","Clear")?n(a)?(h(),d(a,"Casino stats cleared."),k()):void 0:k())}],back:m})
var M}