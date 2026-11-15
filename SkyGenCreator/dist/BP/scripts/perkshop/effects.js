import{system as e,world as t}from"@minecraft/server"
import{every as o,safe as r,warnThrottled as s}from"../core/events.js"
import{info as f}from"../core/ui.js"
import{addSellMultiplierSource as c}from"../eco/sell.js"
import{PERKS as n,perkDef as p,SELL_BOOST as i}from"./catalog.js"
import{activeLevel as a,expirePasses as l}from"./perks.js"
export const SWEEP_TICKS=100
export const EFFECT_TICKS=300
export const NIGHT_VISION_TICKS=600
const m=n.filter(e=>e.effect),u=new Map
function d(e){return"night_vision"===e?600:300}function E(e,t,o){const r=d(t),s=e.getEffect(t)
s&&(s.amplifier>o||s.amplifier===o&&s.duration>r)||e.addEffect(t,r,{amplifier:o,showParticles:!1})}function h(e,t,o){const r=e.getEffect(t)
!r||r.amplifier!==o||r.duration>d(t)||e.removeEffect(t)}export function syncEffects(e){if(!e?.isValid)return
const t=u.get(e.id)??new Map,o=new Map
for(const t of m){const r=a(e,t.id)
r>0&&o.set(t.effect,r-1)}for(const[r,f]of[...t])if(o.get(r)!==f){try{h(e,r,f)}catch(e){s("perkshop.effects.strip",e)}t.delete(r)}for(const[r,f]of o)try{E(e,r,f),t.set(r,f)}catch(e){s("perkshop.effects.apply",e)}t.size?u.set(e.id,t):u.delete(e.id)}function y(e){for(const t of l(e))f(e,`Your §f${p(t)?.name??t}§7 pass has run out. §8(/perks to get another)`)}export function perkSweep(){for(const e of t.getAllPlayers())try{y(e),syncEffects(e)}catch(e){s("perkshop.sweep",e)}}export function startEffects(){o(100,"perkshop.sweep",perkSweep)}t.afterEvents.playerSpawn.subscribe(r("perkshop.effects.spawn",t=>{const o=t.player
e.run(()=>{o.isValid&&(y(o),syncEffects(o))})})),t.afterEvents.playerLeave.subscribe(e=>u.delete(e.playerId)),c(e=>i[a(e,"sellboost")]??1)
