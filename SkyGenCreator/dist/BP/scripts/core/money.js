import{world as e}from"@minecraft/server"
import{every as t,warnThrottled as n}from"./events.js"
import{settings as o}from"./settings.js"
import{getStat as r,setBoardValue as i,setStat as a}from"./stats.js"
import{floorMoney as s,MONEY_LIMIT as c,moneyNum as f,roundMoney as u,toCents as y}from"./util.js"
const m="sg:bal"
export const MAX_MONEY=c
export{s as floorMoney,u as roundMoney,y as toCents}
const M=new Map
export function isValidAmount(e){return"number"==typeof e&&Number.isFinite(e)}export function getMoney(e){const t=e.getDynamicProperty(m)
return"number"==typeof t&&Number.isFinite(t)?Math.min(MAX_MONEY,Math.max(0,u(t))):0}const p=[]
let d
export function onMoneyChange(e){"function"==typeof e&&p.push(e)}export function withMoneyReason(e,t){const n=d
d=e
try{return t()}finally{d=n}}export function setMoney(e,t,o){const r=function(e){if(isValidAmount(e))return Math.min(MAX_MONEY,Math.max(0,u(e)))}(t)
if(void 0===r)return console.warn(`[SkyGen] refused to set ${e?.name}'s balance to ${t}`),getMoney(e)
const a=p.length?getMoney(e):void 0
return e.setDynamicProperty(m,r),i(e,"money",r),void 0!==a&&a!==r&&function(e,t,o,r){for(const i of p)try{i({player:e,before:t,after:o,reason:r})}catch(e){n("money.onMoneyChange",e)}}(e,a,r,o??d),r}export function addMoney(e,t,n=!0){if(!isValidAmount(t))return console.warn(`[SkyGen] refused to add ${t} to ${e?.name}'s balance`),getMoney(e)
const o=u(t)
return o>0&&n&&a(e,"earned",u((Number(r(e,"earned"))||0)+o)),setMoney(e,getMoney(e)+o)}export function takeMoney(e,t){if(!isValidAmount(t)||t<0)return!1
const n=u(t),o=getMoney(e)
return!(o<n||(setMoney(e,o-n),0))}export function canAfford(e,t){return isValidAmount(t)&&getMoney(e)>=u(t)}export function affordCount(e,t){const n=y(t),o=y(e)
return n>0&&o>0?Math.floor(o/n):0}export function fmtMoney(e){return o().currency+f(e)}function l(e,t,n){const o=M.get(t.id),r=function(e,t){try{return e.getScore(t)}catch{return}}(e,t)
n&&void 0!==o&&void 0!==r&&function(e,t,n){const o=t-n
0!==o&&setMoney(e,getMoney(e)+o,"scoreboard edit")}(t,r,o)
const i=Math.min(2147483647,Math.max(0,Math.floor(getMoney(t))))
r!==i&&e.setScore(t,i),M.set(t.id,i)}export function initMoney(){e.afterEvents.playerSpawn.subscribe(e=>{e.initialSpawn&&void 0===e.player.getDynamicProperty(m)&&setMoney(e.player,o().startingBalance,"starting balance")}),e.afterEvents.playerLeave.subscribe(e=>M.delete(e.playerId)),t(20,"money.mirror",()=>{const t=function(){const t=o().moneyObjective
if(t&&"off"!==o().moneyMirror)return e.scoreboard.getObjective(t)??e.scoreboard.addObjective(t,"Money")}()
if(!t)return
const n="two-way"===o().moneyMirror
for(const o of e.getAllPlayers())l(t,o,n)})}