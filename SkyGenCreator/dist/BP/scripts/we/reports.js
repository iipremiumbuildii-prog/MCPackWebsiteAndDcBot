import{err as t,info as e}from"../core/ui.js"
import{runEdit as n}from"./ops.js"
import{parseMask as o}from"./pattern.js"
import{getSelection as i}from"./selection.js"
import{cuboidPoints as s}from"./shapes.js"
import{volumeOf as r}from"./struct.js"
function c(e){const n=i(e)
if(n)return n
t(e,"Make a selection first with the wand.")}export function doCount(i,m){const a=c(i)
if(!a)return!1
let f
try{f=o(m)}catch(e){return t(i,String(e?.message??e)),!1}let u=0
return n(i,{label:"Count",dimension:a.dimension,bounds:a,history:!1,estimate:r(a.min,a.max),plan:function*(t){for(const e of s(a.min,a.max)){if(t.canceled)return
const n=t.blockAt(e)
t.visited++,t.since++,n&&f.matches(n)&&u++,t.due()&&(yield)}},onDone:()=>e(i,`§f${u}§7 block(s) match §f${f.text}§7 in the selection.`)})}export function doDistr(t){const e=c(t)
if(!e)return!1
const o=new Map
return n(t,{label:"Distribution",dimension:e.dimension,bounds:e,history:!1,estimate:r(e.min,e.max),plan:function*(t){for(const n of s(e.min,e.max)){if(t.canceled)return
const e=t.blockAt(n)
t.visited++,t.since++,e&&o.set(e.typeId,(o.get(e.typeId)??0)+1),t.due()&&(yield)}},onDone:()=>{const e=[...o.values()].reduce((t,e)=>t+e,0)||1,n=[...o.entries()].sort((t,e)=>e[1]-t[1]).slice(0,15).map(([t,n])=>`§f${(n/e*100).toFixed(1)}%§7 §8(${n}) §b${t.replace("minecraft:","")}`)
t.sendMessage(`§8--- §bBlocks in selection §8---\n${n.join("\n")}`)}})}