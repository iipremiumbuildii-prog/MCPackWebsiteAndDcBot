import{confirm as e,err as t,info as n,menu as i,modal as s,ok as l}from"../core/ui.js"
import{baseTicks as a,fmtSecs as o,genOpts as r,parseSeconds as u}from"./levels.js"
import{defaultDelayTicks as f,getGenType as m,getGenTypes as c,MAX_DELAY_TICKS as d,MIN_DELAY_TICKS as h,setDefaultDelay as y,setTypeDelay as w,useDefaultDelayEverywhere as p}from"./registry.js"
const $=`${o(h)} - ${o(d)} seconds, decimals allowed`
function g(){return c().filter(e=>"block"===e.mode)}export function typeRowText(e){return`${e.name}\n§8${o(a(e))}s${e.defaultDelay?" (default)":""}`}function b(){const e=f(),t=r(),n=g(),i=n.filter(e=>e.defaultDelay).length,s=(Math.max(h,e)/20*t.autoMinerSlowdown).toFixed(1)
return[`§7Default miner time: §f${o(e)}s§7 - §f${i}§7 of §f${n.length}§7 gen types follow it, and every block type made from now on starts on it.`,"","§7Mined gens respawn instantly. This time only sets the auto miner's pace:",`§7the auto miner works §f${t.autoMinerSlowdown}x§7 slower than mining by hand (on the default: one batch every §f${s}s§7 at level 0).`,`§7Each Miner Speed level multiplies it by x${t.speedFactor}.`,"",'§8Drop machines (only while "Allow gens that pop items out" is on in Gen settings) keep their own drop interval - this section does not change them.'].join("\n")}export async function respawnMenu(a,r){const c=e=>respawnMenu(e,r),d=g(),h=d.filter(e=>!e.defaultDelay).length
await i(a,{title:"Miner Times",body:b(),buttons:[{text:`Default miner time\n§8${o(f())}s`,icon:"textures/ui/settings_glyph_color_2x",run:e=>async function(e,n){const i=await s(e,{title:"Default miner time",submit:"Save",fields:[{key:"secs",type:"text",label:`Base seconds for the auto miner (${$})`,value:o(f())}]})
if(!i)return n?.(e)
const a=u(i.secs)
if(Number.isNaN(a))return t(e,`"${i.secs}" is not a time between ${$.replace(", decimals allowed","")}.`),n?.(e)
y(a)
const r=g().filter(e=>e.defaultDelay).length
return l(e,`Default miner time is now §f${o(a)}s§a - §f${r}§a gen types follow it.`),n?.(e)}(e,c)},{text:`Default for all types\n§8${h} use their own time`,icon:"textures/ui/world_glyph_color",run:t=>async function(t,i){const s=g().filter(e=>!e.defaultDelay)
if(!s.length)return n(t,"Every gen type already uses the default miner time."),i?.(t)
if(!await e(t,"Default for all types",`§f${s.length}§r gen type${1===s.length?"":"s"} will switch to the default miner time (§f${o(f())}s§r), including the built-in ones with tuned times. Drop machines are not affected.`,`Change ${s.length}`,"Cancel"))return i?.(t)
const a=p()
return l(t,`§f${a}§a gen type${1===a?" now uses":"s now use"} the default miner time.`),i?.(t)}(t,c)},...d.map(e=>({text:typeRowText(e),run:n=>async function(e,n,i){const a=m(n)
if(!a||a.deleted)return t(e,"That gen type is gone."),i?.(e)
const r=await s(e,{title:`${a.name}: miner time`,submit:"Save",fields:[{key:"useDefault",type:"toggle",label:`Use the default miner time (§f${o(f())}s§r)`,value:a.defaultDelay},{key:"secs",type:"text",label:`Its own miner time when the toggle is off (${$})`,value:o(a.delay)}]})
if(!r)return i?.(e)
if(r.useDefault)return w(n,"default"),l(e,`§f${a.name}§a follows the default miner time (§f${o(f())}s§a).`),i?.(e)
const c=u(r.secs)
return Number.isNaN(c)?(t(e,`"${r.secs}" is not a time between ${$.replace(", decimals allowed","")}.`),i?.(e)):(w(n,c),l(e,`§f${a.name}§a miner time is now §f${o(c)}s§a.`),i?.(e))}(n,e.id,c)}))],back:r})}