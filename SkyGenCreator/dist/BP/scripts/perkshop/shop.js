import{fmtMoney as e,getMoney as o}from"../core/money.js"
import{confirm as t,err as n,menu as r,ok as s}from"../core/ui.js"
import{duration as a}from"../core/util.js"
import{getRank as i}from"../eco/ranks.js"
import{sellMultiplier as u}from"../eco/sell.js"
import{levelPrice as l,PERKS as f,perkCfg as c,perkDef as m,roman as p,SELL_BOOST as $}from"./catalog.js"
import{buyLevel as h,buyPass as d,passProblem as b,rankAllowed as y,rankNames as x}from"./buy.js"
import{syncEffects as k}from"./effects.js"
import{activeLevel as w,activePass as v,isSwitchedOn as P,ownedLevel as B,passSecondsLeft as j,perkLevel as O,setSwitchedOn as S}from"./perks.js"
function g(e,o){return e.max>1?`${e.name} ${p(o)}`:e.name}export const PERK_SHOP_BUTTONS={buyLevel:(o,t,n)=>`§2Buy ${o.max>1?`Level ${p(t)}`:"it"}\n§8${e(n)}`,buyPass:(o,t)=>`§2${o.hours}h pass${t.max>1?` - Level ${p(o.level)}`:""}\n§8${e(o.price)}`,switchOff:"§cSwitch off",switchOn:"§aSwitch on"}
const L=PERK_SHOP_BUTTONS
export function cardButton(o,t){const n=m(t),r=c(t),s=B(o,t),i=O(o,t),u=v(o,t)
let f
f=i>0&&!P(o,t)?"§coff":u&&u.l>s?`§bpass: ${a(j(u))} left`:s>=r.maxLevel?s>0?"§aowned":"§8not for sale":`§8${s?"next":"from"}: ${e(l(r,s+1))}`
const $=i>0?` §a${n.max>1?p(i):"*"}`:""
return`§l${n.name}§r${$}\n${f}`}export function openPerkShop(t,n){const s=()=>openPerkShop(t,n),a=f.filter(e=>c(e.id).enabled)
return r(t,{title:"§lPerk Shop",body:`§7Balance: §a${e(o(t))}\n§7Perks work the moment you buy them. Tap one to see it, buy the next level, or switch it off.\n§8Timed passes count down in real time - also while you are offline.`,buttons:a.length?a.map(e=>({text:cardButton(t,e.id),icon:e.icon,run:()=>openPerkCard(t,e.id,s)})):[{text:"§8No perks on sale now",run:s}],back:n})}function T(o,t,n){return 1===o.max?`§7${o.levels[0]}`:o.levels.map((o,r)=>{const s=r+1,a=s<=t?"§a":s===t+1?"§f":"§8",i=s>n.maxLevel?" §8(not for sale)":s>t?` §8- ${e(l(n,s))}`:""
return`${a}${p(s)}: ${o}${i}`}).join("\n")}function Y(t,n,r){const s=B(t,n.id),l=O(t,n.id),f=v(t,n.id),c=[`§f${n.about}`,"",T(n,s,r),""]
return c.push(s?`§7You own: §a${g(n,s)}§7, for good.`:"§7You do not own this perk yet."),f&&c.push(`§7Pass: §b${g(n,f.l)}§7, §f${a(j(f))}§7 left. §8It counts down in real time, also while you are offline.`),l>0&&c.push(P(t,n.id)?"§7Status: §aON":"§7Status: §cOFF §7- switch it on below."),r.ranks.length&&c.push(`§7Only these ranks can buy it: §f${x(r.ranks)} §8(you are ${i(t).name})`),"sellboost"===n.id&&c.push(function(e){const o=w(e,"sellboost"),t=u(e),n=Math.min(3,B(e,"sellboost")+1),r=t/($[o]??1)*$[n]
let s=`\n§7Your total sell multiplier now: §f${t.toFixed(2)}x §8(rank x boosters x events x this perk)`
return n>B(e,"sellboost")&&(s+=`\n§7With Level ${p(n)}: §f${r.toFixed(2)}x`),s}(t)),c.push(`\n§7Balance: §a${e(o(t))}`),c.join("\n")}export function openPerkCard(a,i,u){const f=()=>openPerkCard(a,i,u),p=m(i),$=c(i)
if(!p||!$.enabled)return n(a,"That perk is not for sale right now."),u?.()
const x=B(a,i),w=x+1,v=y(a,$),j=P(a,i)
return r(a,{title:p.name,body:Y(a,p,$),buttons:[v&&w<=$.maxLevel&&{text:L.buyLevel(p,w,l($,w)),run:()=>async function(r,a,i,u,l){if(!await t(r,`Buy ${a.name}`,`Buy §f${g(a,i)}§r for §a${e(u)}§r?\n\n§7${a.levels[i-1]}\n\n§7You have §a${e(o(r))}§7. It is yours for good.`,"Buy"))return l()
const f=h(r,a.id,i,u)
return f.ok?(k(r),s(r,`You bought §f${g(a,i)}§a for ${e(u)}!`),l()):(n(r,f.reason),l())}(a,p,w,l($,w),f)},...$.passes.map((r,i)=>v&&r.level>x&&{text:L.buyPass(r,p),run:()=>async function(r,a,i,u,l){const f=b(r,a.id,u)
if(f)return n(r,f),l()
if(!await t(r,`${a.name} pass`,`Buy a §f${u.hours}h ${g(a,u.level)}§r pass for §a${e(u.price)}§r?\n\n§7It runs on real time: the clock keeps going while you are offline. A second pass of the same level adds its time on top.\n\n§7You have §a${e(o(r))}§7.`,"Buy"))return l()
const c=d(r,a.id,i,u)
return c.ok?(k(r),s(r,`You bought a ${u.hours}h §f${g(a,u.level)}§a pass!`),l()):(n(r,c.reason),l())}(a,p,i,r,f)}),O(a,i)>0&&{text:j?L.switchOff:L.switchOn,run:()=>(S(a,i,!j),k(a),s(a,`${p.name} is now ${j?"§coff":"§aon"}§a.`),f())}],back:u})}