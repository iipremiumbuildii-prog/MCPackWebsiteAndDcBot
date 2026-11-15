import{settings as o}from"./settings.js"
const t=o=>String.fromCharCode(o)
export const PLATFORM_ICONS=Object.freeze({Console:t(58624),Desktop:t(58625),Mobile:t(58626)})
const n=new RegExp(`[${t(58624)}-${t(58879)}]`,"g")
export function platformIconsOn(){return!1!==o().platformIcons}export function platformIcon(o){try{return PLATFORM_ICONS[o?.clientSystemInfo?.platformType]??""}catch{return""}}export function shownPlatformIcon(o){return platformIconsOn()?platformIcon(o):""}export function stripPlatformIcons(o){return String(o??"").replace(n,"")}