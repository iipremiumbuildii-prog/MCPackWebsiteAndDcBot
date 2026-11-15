import{confirm as n,info as o,menu as e,modal as t}from"../core/ui.js"
import{keyName as r}from"../crates/store.js"
import{linkState as i}from"./bridge.js"
import{dailyActive as c,dailyCrate as a,dailyKeyCount as s}from"./daily.js"
import{linkOf as d,NOT_SET_UP as u,removeLink as y,requestLink as f}from"./links.js"
export const PLAYER_BUTTONS={enter:"Enter My Code\n§8from /connect on Discord",unlink:"§cUnlink\n§8disconnect from Discord"}
export function openLinkScreen(l,k){const m=d(l.id),p=i(),D=()=>openLinkScreen(l,k),g=c()?a():void 0
let h
var T
return m?h=`§7Your account is linked to Discord as §f${m.tag}§7 (since ${T=m.at,new Date(T).toISOString().slice(0,10)}).\n\n`+(g?`§aYou get a free daily crate key§7 (§f${s()}x ${r(g)}§7) every day you play.\n\n`:"")+"§7Anything the staff send you from Discord arrives here - even while you are offline, it waits for your next join.\n\n§7Not your Discord account? Tap §cUnlink§7.":(h=(g?`§aLink to get a free daily crate key!§7 (§f${s()}x ${r(g)}§7 every day you play)\n\n`:"")+"§7Link your Minecraft account to your Discord account:\n\n§f1.§7 On our Discord server, type §f/connect§7.\n§f2.§7 The bot gives you a 6-character code. It works for 10 minutes.\n§f3.§7 Type §f/link CODE§7 in chat here, or tap §fEnter My Code§7.\n\n§eOnly use a code you got yourself.§7 A code from someone else links your account to THEIR Discord.",p.present?p.ok||(h+="\n\n§eThe Discord bot can't be reached right now - try again later."):h+=`\n\n§c${u}`),e(l,{title:"Link Discord",body:h,buttons:[!m&&p.present&&{text:PLAYER_BUTTONS.enter,run:()=>async function(n,o){const e=await t(n,{title:"Link Discord",submit:"Link",fields:[{key:"code",type:"text",label:"Your code from /connect on Discord",placeholder:"ABC123"}]})
return e?void f(n,e.code):o()}(l,D)},m&&{text:PLAYER_BUTTONS.unlink,run:()=>async function(e,t){const r=d(e.id)
if(!r)return t()
return await n(e,"Unlink Discord",`§7Disconnect your account from §f${r.tag}§7?\n\nYou can link again any time with a new code.`,"Unlink")?(y(e.id,e.name)&&o(e,"Your account is no longer linked to Discord."),t()):t()}(l,D)}],back:k,closeText:k?void 0:"Close"})}