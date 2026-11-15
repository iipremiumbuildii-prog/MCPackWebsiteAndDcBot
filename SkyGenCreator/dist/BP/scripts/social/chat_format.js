export const CHAT_MAX=512
const e=e=>String.fromCharCode(e),t=new RegExp(`[${e(58624)}-${e(58879)}]`,"g")
export function cleanChatText(e,n=512){return String(e??"").replace(/§./g,"").replace(/§/g,"").replace(t,"").replace(/\s+/g," ").trim().slice(0,n)}export function formatChatLine(e,t){const r=e??{}
return`${n(r.before)}${n(r.prefix)}${r.team?`§8[§b${r.team}§8]§r `:""}${r.icon?`§f${r.icon} `:""}§f${r.name??"?"}§r§7: §f${t}`}export function plainChatLine(e,t){return`§f${e}§r§7: §f${t}`}function n(e){const t=String(e??"")
return t.replace(/§./g,"").trim()?/\s$/.test(t)?t:`${t} `:""}export const VANISH_CONFIRM_TICKS=300
export function vanishCheck(e,t,n,r,o=300){const a=e.get(t)
return a&&a.text===n&&r-a.tick<=o?(e.delete(t),"send"):(e.set(t,{text:n,tick:r}),"hold")}export const VANISH_HOLD_NOTE="§7You are vanished, so that message was §cnot§7 sent - it would show everyone you are here. Send the same message again within 15 seconds to post it anyway, use §f/sc§7 for staff chat, or §f/vanish§7 to reappear."
