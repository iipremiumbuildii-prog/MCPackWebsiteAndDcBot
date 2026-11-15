import{fmtMoney as e}from"../core/money.js"
import{commas as t,duration as n,prettyId as r}from"../core/util.js"
import{classById as o}from"./data.js"
export const OBJECTIVE_TYPES=["kill","mine","earn","sell","ability","visit_shrine","playtime","place_gen","bounty"]
export const LADDER=[["ability2"],["weapon","passive"],["title"]]
export const UNLOCK_IDS=["ability2","weapon","passive","title"]
const i={ability2:"2nd ability",weapon:"class weapon",passive:"passive",title:"class title"}
export const PERK_EFFECTS=["health_boost","resistance","strength","speed","haste","jump_boost","night_vision","fire_resistance","water_breathing"]
export const PERK_MAX_SECONDS=600
export const PERK_MAX_AMPLIFIER=1
const s=["I","II","III","IV","V"]
export function countOf(e){const t=Math.floor(Number(e?.count))
return Number.isFinite(t)&&t>0?t:1}export function needOf(e){return"playtime"===e?.type?60*countOf(e):countOf(e)}function a(e,t){const n=Math.max(0,Number(t)||0)
return"playtime"===e?.type?Math.floor(n/60):"earn"===e?.type?n:Math.floor(n)}function c(n,r){return"earn"===n?.type?e(r):t(r)}const l=(e,n,r)=>`${t(e)} ${1===e?n:r}`
export function goalText(n){const i=countOf(n),s=n?.target
switch(n?.type){case"kill":return"hostile"===s?`Slay ${l(i,"hostile mob","hostile mobs")}`:"player"===s?`Defeat ${l(i,"player","players")}`:s?`Kill ${t(i)}x ${r(s)}`:`Kill ${l(i,"mob","mobs")}`
case"mine":return"gen"!==s&&s?`Mine ${t(i)}x ${r(s)}`:`Mine ${l(i,"gen block","gen blocks")}`
case"earn":return`Earn ${e(i)}`
case"sell":return`Sell ${l(i,"item","items")}`
case"ability":return`Use class abilities ${l(i,"time","times")}`
case"visit_shrine":{const e=(a=s,o(a)?.shrine?.name??`the ${r(a??"hidden")} shrine`)
return`Visit ${/^the /i.test(e)?e:`the ${e}`}`}case"playtime":return`Play for ${l(i,"minute","minutes")}`
case"place_gen":return`Place ${l(i,"gen","gens")}`
case"bounty":return`Complete ${l(i,"bounty","bounties")}`
default:return"§8(unknown objective)"}var a}export function bar(e,t,n=20){const r=t>0?Math.max(0,Math.min(n,Math.floor(e/t*n))):n
return`§a${"|".repeat(r)}§8${"|".repeat(n-r)}`}export function progressLine(e,t){const n=needOf(e),r=Math.min(Math.max(0,Number(t)||0),n)
return`  ${bar(r,n)} §f${c(e,a(e,r))}§7/§f${c(e,a(e,n))}`}export function perkOf(e){const t=e?.perk,n=String(t?.effect??"").replace(/^minecraft:/,"")
if(PERK_EFFECTS.includes(n))return{effect:n,seconds:Math.min(600,Math.max(1,Math.floor(Number(t.seconds)||0))),amplifier:Math.min(1,Math.max(0,Math.floor(Number(t.amplifier)||0)))}}export function perkText(e){const t=e.seconds%60==0?e.seconds/60+" min":n(e.seconds)
return`${r(e.effect)} ${s[e.amplifier]??e.amplifier+1} for ${t}`}export function unlockText(e){return e.map(e=>i[e]??e).join(" + ")}export function rewardText(n,r=[]){const o=[],i=Number(n?.money)||0,s=Math.floor(Number(n?.xp)||0)
i>0&&o.push(`§a${e(i)}`),s>0&&o.push(`§b+${t(s)} class XP`)
const a=perkOf(n)
return a&&o.push(`§d${perkText(a)}`),r.length&&o.push(`§6unlocks ${unlockText(r)}`),o.join("§7, ")||"§7nothing"}export function unlocksFor(e,t,n){const r=new Set
if(UNLOCK_IDS.includes(e?.reward?.unlock)&&r.add(e.reward.unlock),n)for(const e of LADDER[t]??[])r.add(e)
return[...r]}export function actLabel(e){return`Act ${s[e]??e+1}`}export function flavourLine(e,t,n){const r=[`Far away, ${e?.shrine?.name??"the shrine"} hums as the deed is carved into its stone.`,`Another page of the ${e?.name??"class"} story is written in your hand.`,"The old oath stirs. Those who came before you would nod at this.",`${e?.name??"Your class"} ${e?.title??""}... the name fits you a little better now.`]
return r[(7*t+n)%r.length]}