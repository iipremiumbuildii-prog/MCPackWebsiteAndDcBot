import{world as t}from"@minecraft/server"
import{Store as e}from"../core/db.js"
import{every as n,warnThrottled as a}from"../core/events.js"
import{addMoney as o,fmtMoney as r,MAX_MONEY as s,takeMoney as i,withMoneyReason as l}from"../core/money.js"
import{info as u}from"../core/ui.js"
import{floorMoney as c,roundMoney as m}from"../core/util.js"
import{dayStart as f,now as d}from"../quests/clock.js"
import{getTeamById as b,onTeamChange as h,teamIdOf as p}from"./teams.js"
export const TEAM_BANK_DEFAULTS={tbOn:!0,tbThreshold:1e4,tbRate:3,tbHour:0}
export const TEAM_BANK_LIMITS={rate:[.01,100],hour:[0,23]}
export const CATCH_UP_DAYS=7
const k=new e("social_teambank_settings",()=>({})),y=new e("social_teambank",()=>({banks:{},owed:{}}))
export function teamBankSettings(){const t={...TEAM_BANK_DEFAULTS}
for(const e of Object.keys(TEAM_BANK_DEFAULTS)){const n=k.data[e]
typeof n!=typeof TEAM_BANK_DEFAULTS[e]||"number"==typeof n&&!Number.isFinite(n)||(t[e]=n)}return t.tbHour=Math.min(23,Math.max(0,Math.floor(t.tbHour))),t}export function setTeamBankSettings(t){settleAll()
for(const e of Object.keys(TEAM_BANK_DEFAULTS))e in t&&(k.data[e]=t[e])
k.flush()}export function lastPayoutAt(t=d(),e=teamBankSettings()){return f(t,e.tbHour).getTime()}export function nextPayoutAt(t=d(),e=teamBankSettings()){const n=f(t,e.tbHour)
return n.setDate(n.getDate()+1),n.getTime()}export function dailyInterest(t,e=teamBankSettings()){return e.tbOn&&t>0&&!(t<e.tbThreshold)?Math.max(0,c(t*e.tbRate/100)||0):0}function w(t,e){let n=y.data.banks[t]
return!n&&e&&(n=y.data.banks[t]={bal:0,p:0,last:lastPayoutAt(),open:!1,log:[]}),n&&(n.bal=Math.min(s,Math.max(0,m(n.bal)||0)),n.p=Math.min(n.bal,Math.max(0,m(n.p)||0)),Number.isFinite(n.last)||(n.last=lastPayoutAt()),Array.isArray(n.log)||(n.log=[])),n}function g(t,e,n,a){t.log.push([d(),String(e??"?").slice(0,24),n,a]),t.log.length>10&&t.log.splice(0,t.log.length-10)}function A(t,e=d(),n=teamBankSettings()){const a=lastPayoutAt(e,n)
if(!(a>t.last))return 0
const o=function(t,e,n){const a=f(e,n.tbHour).getTime(),o=f(t,n.tbHour)
let r=0
for(;r<7&&(o.setDate(o.getDate()+1),!(o.getTime()>a));)r++
return r}(t.last,e,n)
t.last=a
const r=dailyInterest(t.p,n)
if(!(o>0&&r>0))return 0
const i=Math.max(0,Math.min(m(r*o),m(s-t.bal)))
return i>0?(t.bal=m(t.bal+i),g(t,"Interest","int",i),i):0}function x(e){return t.getAllPlayers().find(t=>t.id===e)}function T(t,e,n){const a=b(t)
if(a)for(const t of a.members){if(t.id===n)continue
const a=x(t.id)
a&&u(a,e)}}export function settleAll(){const t=teamBankSettings(),e=d(),n=[]
for(const[a,o]of Object.entries(y.data.banks)){if(!b(a))continue
const o=A(w(a,!1),e,t)
o>0&&n.push([a,o])}n.length&&y.flush()
for(const[e,a]of n){const n=y.data.banks[e]
T(e,`Team bank interest: §a+${r(a)}§7 (${t.tbRate}% of the ${r(n.p)} deposited).`)}return n.reduce((t,[,e])=>m(t+e),0)}export function teamBankView(t){const e=teamBankSettings(),n=w(t,!1)
n&&A(n,d(),e)>0&&y.flush()
const a=n?.bal??0,o=n?.p??0
return{bal:a,principal:o,earned:m(a-o),open:!0===n?.open,next:nextPayoutAt(d(),e),amount:dailyInterest(o,e),log:n?n.log.slice():[],s:e}}export function teamBankBalance(t){return teamBankView(t).bal}export function canWithdraw(t){const e=b(p(t.id))
return!!e&&(e.ownerId===t.id||!0===y.data.banks[e.id]?.open)}const M=t=>({ok:!1,error:t})
function B(t){return b(p(t.id))||void 0}export function deposit(t,e){const n=B(t)
if(!n)return M("You are not in a team.")
const a=m(e)
if(!(a>0))return M("Enter an amount of money above $0 (cents are fine: 12.50).")
const o=w(n.id,!0)
return A(o),o.bal+a>s?(y.flush(),M("The team bank cannot hold that much.")):l("team bank deposit",()=>i(t,a))?(o.bal=m(o.bal+a),o.p=m(o.p+a),g(o,t.name,"dep",a),y.flush(),T(n.id,`${t.name} put ${r(a)} in the team bank.`,t.id),{ok:!0,amount:a,bal:o.bal}):(y.flush(),M("You do not have that much money."))}export function withdraw(t,e){const n=B(t)
if(!n)return M("You are not in a team.")
if(!canWithdraw(t))return M("Only the team owner can take money out (the owner can allow members to).")
const a=m(e)
if(!(a>0))return M("Enter an amount of money above $0 (cents are fine: 12.50).")
const s=w(n.id,!0)
return A(s),s.bal<a?(y.flush(),M(`The team bank only has ${r(s.bal)}.`)):(s.bal=m(s.bal-a),s.p=Math.min(s.p,s.bal),g(s,t.name,"wd",a),y.flush(),l("team bank withdraw",()=>o(t,a,!1)),T(n.id,`${t.name} took ${r(a)} out of the team bank.`,t.id),{ok:!0,amount:a,bal:s.bal})}export function setMembersMayWithdraw(t,e){const n=B(t)
if(!n)return M("You are not in a team.")
if(n.ownerId!==t.id)return M("Only the team owner can change who may withdraw.")
const a=w(n.id,!0)
return a.open=!0===e,y.flush(),T(n.id,e?"Every member can now take money out of the team bank.":"Only the owner can take money out of the team bank now.",t.id),{ok:!0,open:a.open}}function S(t){const e=y.data.owed[t.id]
if(!e)return 0
const n=m(e.m)||0
return delete y.data.owed[t.id],y.flush(),n>0&&(l("team bank payout",()=>o(t,n,!1)),u(t,`§a${r(n)}§7 from your disbanded team's bank was added to your balance.`)),n}export function owedPayouts(){return y.data.owed}export function forgetOwed(t){return!!y.data.owed[t]&&(delete y.data.owed[t],y.flush(),!0)}export function allTeamBanks(){const t=[]
for(const[e,n]of Object.entries(y.data.banks)){const a=b(e)
a&&n.bal>0&&t.push({id:e,name:a.name,tag:a.tag,bal:n.bal,principal:n.p})}return t.sort((t,e)=>e.bal-t.bal)}let _=!1
export function initTeamBank(){_||(_=!0,h(t=>{"disband"===t.type&&function(t){if(!y.data.banks[t.id])return
const e=w(t.id,!1)
A(e)
const n=e.bal
delete y.data.banks[t.id]
const a=t.ownerId,i=t.members.find(t=>t.id===a)?.name??"?"
if(!(n>0))return void y.flush()
const c=x(a)
if(c)y.flush(),l("team bank payout",()=>o(c,n,!1)),u(c,`The team bank's §a${r(n)}§7 was paid to you (the team was disbanded).`)
else{const t=y.data.owed[a]??={n:i,m:0}
t.n=i,t.m=Math.min(s,m((t.m||0)+n)),y.flush()}for(const e of t.members){if(e.id===a)continue
const t=x(e.id)
t&&u(t,`The team bank's ${r(n)} went to ${i}, the team owner.`)}}(t.team)}),t.afterEvents.playerSpawn.subscribe(t=>{try{t.initialSpawn&&S(t.player)}catch(t){a("social.teambank.join",t)}}),settleAll(),n(600,"social.teambank.interest",()=>{settleAll()
const e=y.data.owed
if(Object.keys(e).length)for(const n of t.getAllPlayers())e[n.id]&&S(n)}))}