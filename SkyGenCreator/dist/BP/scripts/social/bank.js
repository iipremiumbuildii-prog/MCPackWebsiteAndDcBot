import{world as t}from"@minecraft/server"
import{getPlayerData as e,setPlayerData as n,Store as o}from"../core/db.js"
import{every as r,warnThrottled as a}from"../core/events.js"
import{addMoney as i,fmtMoney as s,getMoney as u,MAX_MONEY as l,takeMoney as c,withMoneyReason as m}from"../core/money.js"
import{isAdmin as f,requireAdmin as k}from"../core/perm.js"
import{err as p,info as y,menu as b,modal as h,ok as d}from"../core/ui.js"
import{duration as B,floorMoney as g,moneyNum as x,parseAmount as w,roundMoney as N}from"../core/util.js"
const S="sg:bank"
export function getBank(t){const e=t.getDynamicProperty(S)
return"number"==typeof e&&Number.isFinite(e)?Math.min(l,Math.max(0,N(e))):0}const M=[]
export function onBankChange(t){"function"==typeof t&&M.push(t)}export function setBank(t,e,n){if("number"!=typeof e||!Number.isFinite(e))return console.warn(`[SkyGen] refused to set ${t?.name}'s bank to ${e}`),getBank(t)
const o=v(t),r=getBank(t),i=Math.min(l,Math.max(0,N(e)))
return t.setDynamicProperty(S,i),i<o.low&&(o.low=i,A(t,o)),i!==r&&function(t,e,n,o){for(const r of M)try{r({player:t,before:e,after:n,reason:o})}catch(t){a("bank.onBankChange",t)}}(t,r,i,n),i}export function deposit(t,e){const n=N(e)
return n>0?getBank(t)+n>l?{ok:!1,error:"The bank cannot hold that much."}:m("bank deposit",()=>c(t,n))?(setBank(t,getBank(t)+n,"deposit"),{ok:!0}):{ok:!1,error:"You do not have that much money."}:{ok:!1,error:"Enter a valid amount."}}export function withdraw(t,e){const n=N(e)
return n>0?getBank(t)<n?{ok:!1,error:"You do not have that much in the bank."}:(setBank(t,getBank(t)-n,"withdraw"),m("bank withdraw",()=>i(t,n,!1)),{ok:!0}):{ok:!1,error:"Enter a valid amount."}}export const INTEREST_DEFAULTS={intOn:!0,intMin:1e4,intRate:.5,intMinutes:30,intMaxPay:25e3}
export const INTEREST_LIMITS={minutes:[1,1440],rate:[.001,100]}
const T=new o("social_bank_settings",()=>({}))
export function interestSettings(){const t={...INTEREST_DEFAULTS}
for(const e of Object.keys(INTEREST_DEFAULTS)){const n=T.data[e]
typeof n!=typeof INTEREST_DEFAULTS[e]||"number"==typeof n&&!Number.isFinite(n)||(t[e]=n)}return t}export function setInterestSettings(t){for(const e of Object.keys(INTEREST_DEFAULTS))e in t&&(T.data[e]=t[e])
T.save()}function $(t){return Math.round(60*Math.min(INTEREST_LIMITS.minutes[1],Math.max(INTEREST_LIMITS.minutes[0],t.intMinutes)))}export function interestFor(t,e=interestSettings()){return e.intOn&&t>0&&!(t<e.intMin)?Math.max(0,Math.min(e.intMaxPay,g(t*e.intRate/100))):0}const I="bank_int",E=new Map
function v(t){let n=E.get(t.id)
var o
return n||(n=((o=e(t,I,void 0))&&Number.isFinite(o.e)&&o.e>=0&&Number.isFinite(o.low)&&o.low>=0?{e:o.e,low:o.low}:void 0)??{e:0,low:getBank(t)},E.set(t.id,n)),n}function A(t,e){n(t,I,{e:e.e,low:e.low})}export function resetBank(t){setBank(t,0,"reset"),E.delete(t.id),n(t,I,void 0)}function P(t,e,n){const o=interestFor(e.low,n)
let r=getBank(t)
return o>0&&(r=setBank(t,r+o,"interest"),y(t,`Bank interest: §a+${s(o)}`)),e.e=0,e.low=r,A(t,e),o}function R(){const e=interestSettings()
if(!e.intOn)return
const n=$(e)
for(const o of t.getAllPlayers()){const t=v(o),r=getBank(o)
r<t.low&&(t.low=r),t.e+=1,t.e>=n&&P(o,t,e)}}function F(){for(const e of t.getAllPlayers()){const t=E.get(e.id)
t&&A(e,t)}}export function interestPreview(t){const e=interestSettings(),n=v(t),o=Math.min(n.low,getBank(t))
return{on:e.intOn,amount:interestFor(o,e),low:o,left:Math.max(0,$(e)-n.e),s:e}}export function initBank(){r(20,"social.bank.interest",R),r(1200,"social.bank.save",F),t.beforeEvents.playerLeave.subscribe(t=>{try{const e=E.get(t.player.id)
e&&A(t.player,e)}catch(t){a("social.bank.leave",t)}E.delete(t.player.id)})}export function hud(t){const e=interestPreview(t)
return{bank:x(getBank(t)),interest:x(e.amount),interesttime:e.on?B(e.left):"off"}}function L(t){return`${Number(t.intRate.toFixed(3))}%`}function _(t){const e=interestPreview(t)
if(!e.on)return"§7Interest: §8off"
const n=e.s,o=[`§7Interest: §f${L(n)}§7 every §f${B($(n))}§7 you are online, when you keep at least §f${s(n.intMin)}§7 in the bank (at most §f${s(n.intMaxPay)}§7 a payout).`]
return e.amount>0?o.push(`§7Next payout in §f${B(e.left)}§7: §a+${s(e.amount)}`):o.push(`§7Next payout in §f${B(e.left)}§7: §8nothing yet - your lowest balance this time was ${s(e.low)}.`),o.push("§8It is paid on your LOWEST bank balance since the last payout, so money you put in now starts earning from the next one."),o.join("\n")}export function openBank(t,e){return b(t,{title:"Bank",body:`§7Wallet: §f${s(u(t))}\n§7Bank: §f${s(getBank(t))}\n\n${_(t)}`,buttons:[{text:"Deposit...",run:()=>async function(t,e){const n=await h(t,{title:"Deposit",fields:[{key:"amount",type:"text",label:`Amount (wallet: ${s(u(t))})`,placeholder:"100"}]})
if(!n)return openBank(t,e)
const o=w(n.amount),r=deposit(t,o)
return r.ok?d(t,`Deposited ${s(o)}.`):p(t,r.error),openBank(t,e)}(t,e)},{text:"§7Deposit All",run:()=>{const n=deposit(t,u(t))
return n.ok?d(t,"Deposited everything."):p(t,n.error),openBank(t,e)}},{text:"Withdraw...",run:()=>async function(t,e){const n=await h(t,{title:"Withdraw",fields:[{key:"amount",type:"text",label:`Amount (bank: ${s(getBank(t))})`,placeholder:"100"}]})
if(!n)return openBank(t,e)
const o=w(n.amount),r=withdraw(t,o)
return r.ok?d(t,`Withdrew ${s(o)}.`):p(t,r.error),openBank(t,e)}(t,e)},{text:"§7Withdraw All",run:()=>{const n=withdraw(t,getBank(t))
return n.ok?d(t,"Withdrew everything."):p(t,n.error),openBank(t,e)}}],back:e})}export const bankPlayerMenu={text:"Bank",icon:"textures/items/emerald",group:"economy",open:openBank}
function D(t,e){return()=>k(t)?e():void 0}function O(t,e,n,o=w){const r=o(t)
return Number.isFinite(r)&&r>=e&&r<=n?r:NaN}function j(e,n){const o=t.getAllPlayers()
return o.length?b(e,{title:"Set Player Bank Balance",buttons:o.map(t=>({text:`${t.name} (${s(getBank(t))})`,run:D(e,()=>async function(t,e,n){const o=await h(t,{title:`${e.name}'s Bank`,fields:[{key:"amount",type:"text",label:"New balance",value:String(getBank(e))}]})
if(!o)return j(t,n)
if(!k(t))return
const r=w(o.amount)
return!Number.isFinite(r)||r<0||r>l?(p(t,"Balance must be a number."),j(t,n)):e.isValid?(setBank(e,r,"admin"),d(t,`${e.name}'s bank balance is now ${s(r)}.`),j(t,n)):(p(t,"That player left."),j(t,n))}(e,t,n))})),back:n}):p(e,"No players online.")}export function openBankAdmin(t,e){if(!f(t))return p(t,"Admins only.")
const n=()=>openBankAdmin(t,e),o=interestSettings(),r=o.intOn?`${L(o)} / ${B($(o))}, ${s(o.intMin)}+`:"off"
return b(t,{title:"Bank",buttons:[{text:`Interest Settings\n§8${r}`,run:D(t,()=>async function(t,e){const n=interestSettings(),[o,r]=INTEREST_LIMITS.minutes,a=await h(t,{title:"Bank Interest",fields:[{key:"on",type:"toggle",label:"Pay bank interest",value:n.intOn},{key:"min",type:"text",label:"Minimum bank balance that earns interest",value:String(n.intMin)},{key:"rate",type:"text",label:"Interest % per payout (0.5 = half a percent)",value:String(n.intRate)},{key:"minutes",type:"text",label:`Minutes ONLINE between payouts (${o}-${r})`,value:String(n.intMinutes)},{key:"max",type:"text",label:"Most one payout can be",value:String(n.intMaxPay)}]})
if(!a)return e()
if(!k(t))return
const i=O(a.min,0,l),u=O(a.rate,INTEREST_LIMITS.rate[0],INTEREST_LIMITS.rate[1],Number),c=O(a.minutes,o,r,t=>Math.floor(Number(t))),m=O(a.max,1,l),f=[Number.isNaN(i)&&"the minimum balance",Number.isNaN(u)&&`the interest % (above 0, at most ${INTEREST_LIMITS.rate[1]})`,Number.isNaN(c)&&`the minutes (${o}-${r})`,Number.isNaN(m)&&"the most per payout (at least 1)"].filter(Boolean)
return f.length?(p(t,`Nothing saved - check ${f.join(", ")}.`),e()):(setInterestSettings({intOn:!!a.on,intMin:i,intRate:u,intMinutes:c,intMaxPay:m}),d(t,a.on?`Bank interest: ${u}% every ${c}m online, from ${s(i)}, at most ${s(m)}.`:"Bank interest is off."),e())}(t,n))},{text:"Set a Player's Balance",run:D(t,()=>j(t,n))}],back:e})}export const bankAdminMenu={text:"Bank",icon:"textures/items/emerald",open:openBankAdmin}
