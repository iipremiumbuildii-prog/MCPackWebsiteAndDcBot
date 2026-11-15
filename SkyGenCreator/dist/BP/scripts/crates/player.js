import{fmtMoney as e}from"../core/money.js"
import{isAdmin as t}from"../core/perm.js"
import{describeReward as r}from"../core/rewards.js"
import{menu as o}from"../core/ui.js"
import{openCrateAdmin as n}from"./admin.js"
import{BUY_AMOUNTS as i,buyButtonText as a,buyFlow as s}from"./buy.js"
import{buyKeysFlow as u,crateKeysForSale as c,KEYSHOP_BUTTONS as p,openKeyShop as d}from"./keyshop.js"
import{chancePercent as m,MULTI_MAX as l,openVirtual as y}from"./open.js"
import{enterCode as h}from"./redeem.js"
import{acceptsCodes as f,acceptsKeys as w,displayName as E,getCrate as T,getVirtualKeys as b,keyName as k,keysForSale as O,listCrates as $,virtualKeys as v}from"./store.js"
export const PREVIEW_BUTTONS={openOne:e=>`§aOpen with a virtual key\n§8${e} left`,openMany:e=>`§aOpen ${e} virtual keys`,buy:a,enterCode:"§bEnter a code",edit:"§6Edit this crate",close:"Close"}
export function rewardLines(e){return e.rewards.length?e.rewards.map(t=>{return`§8- §r${r(t)} §8(${o=m(e,t),`${o<10?o.toFixed(1):Math.round(o)}%`})`
var o}).join("\n"):"§7No rewards yet."}function x(e,t){const r=[]
return w(e)&&r.push(t?"§7Hold a key and use it on this crate to open it.":"§7Hold a key and use it on the crate to open it."),f(e)&&r.push(`§7Have a code? Enter it here, or type §f/crate redeem ${e.id}§7.`),r}export function openPreview(r,a,{at:c,back:d}={}){const m=T(a)
if(!m)return
const b=m.comingSoon,$=w(m),P=$?v(r,m.id):0,j=!!c||m.remoteOpen,g=()=>openPreview(r,a,{at:c,back:d}),C=[b?"§eComing soon! §7Here is what it will give:\n":null,"§6Rewards",rewardLines(m),"",$?`§7Your virtual ${k(m)}s: §f${P}`:null,$&&P>0&&!j&&!b?"§7Open them at the crate.":null,O(m)?`§7Keys cost §a${e(m.keyPrice)}§7 each.`:null,...b?[]:x(m,c),"",$?"§6How to get keys":"§6How to get codes",`§7${m.howTo}`],N=Math.min(l,P),S=m.keyPrice,R=[!b&&f(m)&&{text:PREVIEW_BUTTONS.enterCode,run:()=>h(r,m.id,c)},!b&&j&&P>=1&&{text:PREVIEW_BUTTONS.openOne(P),run:()=>y(r,m.id,1,c)},!b&&j&&P>=2&&{text:PREVIEW_BUTTONS.openMany(N),run:()=>y(r,m.id,N,c)},...O(m)?i.map(e=>({text:PREVIEW_BUTTONS.buy(e,S),run:async()=>(await s(r,m.id,e,S),g())})):[],O(m)&&{text:p.fromCrate,run:async()=>(await u(r,m.id),g())},t(r)&&{text:PREVIEW_BUTTONS.edit,run:()=>n(r,m.id)},!d&&{text:PREVIEW_BUTTONS.close}]
return o(r,{title:E(m),body:C.filter(e=>null!==e).join("\n"),buttons:R,back:d})}export function openCratesPlayerMenu(e,t){const r=$(),n=Object.values(b(e)).reduce((e,t)=>e+(Number(t)||0),0),i=()=>openCratesPlayerMenu(e,t)
return o(e,{title:"Crates",body:r.length?`§7Tap a crate to see what it can give. Your virtual keys: §f${n}`:"§7There are no crates on this server yet.",buttons:[...r.map(t=>{const r=v(e,t.id),o=t.comingSoon?"§8Coming soon":w(t)?`§8${r} virtual key${1===r?"":"s"}`:"§8Opens with a code"
return{text:`${E(t)}\n${o}`,run:()=>openPreview(e,t.id,{back:i})}}),c().length>0&&{text:p.open,run:()=>d(e,i)}],back:t})}