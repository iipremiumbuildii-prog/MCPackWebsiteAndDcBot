import{isAdmin as t,requireAdmin as e}from"../core/perm.js"
import{fmtMoney as n,getMoney as o,MAX_MONEY as a}from"../core/money.js"
import{err as r,menu as i,modal as s,ok as m}from"../core/ui.js"
import{duration as u,parseAmount as l}from"../core/util.js"
import{clockText as d,now as c}from"../quests/clock.js"
import{allTeamBanks as b,canWithdraw as p,deposit as f,setMembersMayWithdraw as h,setTeamBankSettings as y,TEAM_BANK_LIMITS as $,teamBankSettings as k,teamBankView as T,withdraw as x}from"./teambank.js"
import{getTeamById as w,teamIdOf as g}from"./teams.js"
function v(t){return`${e=t,String(e).padStart(2,"0")}:00`
var e}function B(t){return t.tbOn?`§7Interest: §f${t.tbRate}%§7 of the money members PUT IN, every day at §f${v(t.tbHour)}§7 (server time), while at least §f${n(t.tbThreshold)}§7 is deposited. Interest never earns interest, and taking money out uses up the interest first.`:"§7Interest: §coff on this server."}const N={dep:"put in",wd:"took out",int:""}
export function openTeamBank(t,e){const a=g(t.id),d=w(a)
if(!d)return r(t,"You are not in a team."),e?.()
const b=()=>openTeamBank(t,e),y=T(d.id),$=d.ownerId===t.id,k=p(t),v=`§7Team bank: §a${n(y.bal)}\n§7Deposited: §f${n(y.principal)}§7   Interest in it: §f${n(y.earned)}\n§7Your wallet: §f${n(o(t))}\n\n${B(y.s)}\n${function(t){const e=t.s
if(!e.tbOn)return""
const o=u(Math.max(0,Math.ceil((t.next-c())/1e3)))
if(t.amount>0)return`§7Next payout in §f${o}§7: §a+${n(t.amount)}`
const a=Math.max(0,e.tbThreshold-t.principal)
return`§7Next payout in §f${o}§7: §7nothing - deposit ${n(a)} more to reach ${n(e.tbThreshold)}.`}(y)}\n\n§7Taking money out: §f`+(y.open?"every member":"the owner only")+((A=y.log).length?`\n\n§7Recent:\n${A.slice(-5).reverse().map(([,t,e,o])=>"int"===e?`§7- interest §a+${n(o)}`:`§7- ${t} ${N[e]??e} §f${n(o)}`).join("\n")}`:"")
var A
return i(t,{title:"Team Bank",body:v,buttons:[{text:"§aDeposit...",run:()=>async function(t,e){const a=await s(t,{title:"Team Bank: Deposit",fields:[{key:"amount",type:"text",label:`Amount (wallet: ${n(o(t))}; 1.5k and 12.50 work)`,placeholder:"1000"}]})
if(!a)return e()
const i=l(a.amount)
return!Number.isFinite(i)||i<=0?r(t,`"${a.amount}" is not an amount (at most 2 decimals, e.g. 12.50).`):j(t,f(t,i),"Deposited"),e()}(t,b)},{text:"§aDeposit All",run:()=>(j(t,f(t,o(t)),"Deposited"),b())},k&&{text:"Withdraw...",run:()=>async function(t,e){const o=g(t.id),a=await s(t,{title:"Team Bank: Withdraw",fields:[{key:"amount",type:"text",label:`Amount (team bank: ${n(T(o).bal)})`,placeholder:"1000"}]})
if(!a)return e()
const i=l(a.amount)
return!Number.isFinite(i)||i<=0?r(t,`"${a.amount}" is not an amount (at most 2 decimals, e.g. 12.50).`):j(t,x(t,i),"Withdrew"),e()}(t,b)},k&&{text:"Withdraw All",run:()=>(j(t,x(t,T(d.id).bal),"Withdrew"),b())},$&&{text:"Members Withdraw: "+(y.open?"§aON":"§cOFF"),run:()=>{const e=h(t,!y.open)
return e.ok?m(t,e.open?"Every member can now take money out.":"Only you can take money out now."):r(t,e.error),b()}}],back:e})}function j(t,e,o){e.ok?m(t,`${o} ${n(e.amount)}. The team bank has ${n(e.bal)}.`):r(t,e.error)}export function openTeamBankAdmin(o,u){if(!t(o))return r(o,"Admins only.")
const p=()=>openTeamBankAdmin(o,u),f=k()
return i(o,{title:"Team Bank",body:`${B(f)}\n\n§7A disbanded team's bank is paid to its owner (on their next join if offline).`,buttons:[{text:"Interest Settings",run:()=>e(o)?async function(t,o){const i=k(),[u,b]=$.rate,p=await s(t,{title:"Team Bank Settings",fields:[{key:"on",type:"toggle",label:"Pay team bank interest",value:i.tbOn},{key:"threshold",type:"text",label:"Deposited money needed to earn (at least)",value:String(i.tbThreshold)},{key:"rate",type:"text",label:`Interest % per day of the deposited money (${u}-${b})`,value:String(i.tbRate)},{key:"hour",type:"slider",label:`Payout hour, server clock (it is ${d(c())} now)`,min:0,max:23,value:i.tbHour}]})
if(!p)return o()
if(!e(t))return
const f=l(p.threshold),h=Number(String(p.rate).replace("%","").trim()),T=[!(Number.isFinite(f)&&f>=0&&f<=a)&&"the deposit needed",!(Number.isFinite(h)&&h>=u&&h<=b)&&`the interest % (${u}-${b})`].filter(Boolean)
if(T.length)return r(t,`Nothing saved - check ${T.join(" and ")}.`),o()
const x=Math.min(23,Math.max(0,Math.floor(Number(p.hour)||0)))
y({tbOn:!!p.on,tbThreshold:f,tbRate:Math.round(100*h)/100,tbHour:x})
const w=k()
return m(t,w.tbOn?`Team banks: ${w.tbRate}% a day at ${v(w.tbHour)} from ${n(w.tbThreshold)} deposited.`:"Team bank interest is off."),o()}(o,p):void 0},{text:"Team Balances",run:()=>function(t,e){const o=b(),a=o.length?o.map(t=>`§f[${t.tag}] ${t.name}§7: §a${n(t.bal)}§7 (deposited ${n(t.principal)})`).join("\n"):"§7No team has money in its bank yet."
return i(t,{title:"Team Banks",body:a,buttons:[],back:e})}(o,p)}],back:u})}