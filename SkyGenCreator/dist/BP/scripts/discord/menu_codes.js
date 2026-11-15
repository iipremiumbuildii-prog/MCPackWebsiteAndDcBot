import{requireAdmin as e}from"../core/perm.js"
import{clip as o,confirm as t,info as r,menu as n,modal as s,ok as d}from"../core/ui.js"
import{codeStatus as i,describeCodeReward as a,findCode as c,listCodes as f,redeemCode as m,reportRedeem as p,revokeInGame as u}from"./codes.js"
import{now as l}from"./bridge.js"
export const LIST_MAX=40
export const CODE_BUTTONS={player:"Redeem Store Code\n§7from a Discord purchase",admin:e=>`Codes (${e})\n§7made with /generate`,revoke:"§cRevoke Code"}
const y={active:"§a","used up":"§7",expired:"§e",revoked:"§c"},$=(o,t)=>()=>e(o)?t():void 0
function h(e){return new Date(e).toISOString().slice(0,16).replace("T"," ")}export async function openRedeemScreen(e,o){const t=await s(e,{title:"Redeem Store Code",submit:"Redeem",fields:[{key:"code",type:"text",label:"§7Bought something on our store or Discord? Type the code the staff gave you.",placeholder:"SG-XXXX-XXXX"}]})
if(!t)return o?.()
p(e,m(e,t.code))}export function openCodesAdmin(s,i){const a=f(),m=()=>openCodesAdmin(s,i),p=a.filter(e=>"active"===e.status).length
return n(s,{title:"Redeem Codes",body:a.length?`§7Codes staff made on Discord with §f/generate§7. Players type §f/claimcode CODE§7.\n§7Active: §f${p}§7 of §f${a.length}${a.length>40?"§7 (newest 40 shown)":""}`:"§7No codes yet. Staff make them on Discord with §f/generate§7; players type §f/claimcode CODE§7 here.",buttons:a.slice(0,40).map(i=>({text:`${o(i.code)}\n${y[i.status]??"§7"}${o(`${i.status}, ${i.usedBy.length}/${i.uses} used`)}`,run:$(s,()=>function(o,s,i){const a=c(s)
if(!a)return r(o,"That code no longer exists."),i()
const{rec:f}=a
return n(o,{title:"Redeem Code",body:g(f),buttons:[!f.revoked&&{text:CODE_BUTTONS.revoke,run:$(o,async()=>(await t(o,"Revoke Code",`§7Cancel §f${f.code}§7? Nobody can redeem it after this. The Discord bot is told too.`,"Revoke","Keep it")&&e(o)&&u(s,o.name).ok&&d(o,`${f.code} is revoked.`),i()))}],back:i})}(s,i.code,m))})),back:i})}function g(e){const o=i(e,l()),t=[`§7Code: §f${e.code}§7 (${y[o]??"§7"}${o}§7)`,`§7Rewards: §f${e.rewards.map(a).join("§7, §f")}`,`§7For: §f${e.forPlayer?e.forPlayer.name??e.forPlayer.playerId:"anyone"}`,`§7Used: §f${e.usedBy.length}§7 of §f${e.uses}`,"§7Expires: §f"+(e.expiresAt?`${h(e.expiresAt)} UTC`:"never"),`§7Made by: §f${e.by}§7 on Discord, ${h(e.createdAt)} UTC`]
return e.note&&t.push(`§7Note: §f${e.note}`),e.revoked&&t.push(`§7Revoked by: §f${e.revokedBy??"staff"}`),e.log?.length&&t.push(`§7Redeemed by: §f${e.log.map(([e,o])=>`${e} (${h(o)})`).join("§7, §f")}`),t.join("\n")}