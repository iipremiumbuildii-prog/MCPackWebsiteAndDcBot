import{ItemStack as t}from"@minecraft/server"
import{getGenTypes as e}from"../gens/registry.js"
import{snapshotItem as n}from"../world/kits.js"
import{MAX_MONEY as r}from"./money.js"
import{requireAdmin as o}from"./perm.js"
import{chanceOf as a,describeReward as i,itemRewardFromHand as u,rewardTypes as m}from"./rewards.js"
import{clip as c,confirm as d,err as s,menu as l,modal as h,ok as f}from"./ui.js"
import{commas as y,parseAmount as p,parseCount as g}from"./util.js"
export const WEIGHT_MIN=1
export const WEIGHT_MAX=1e3
export const DEFAULT_WEIGHT=10
export const MAX_REWARDS=100
export const REWARD_EDITOR_BUTTONS={addMoney:"§2Add money",addHand:"§2Add the item in my hand",addHotbar:"§2Add my whole hotbar",addEggs:"§2Add gen eggs",addCommand:"§2Add a command",addType:t=>`§2Add ${t}`,amount:"Change amount",chance:"Change chance",up:"Move up",down:"Move down",remove:"§cDelete"}
const w=REWARD_EDITOR_BUTTONS
function b(t){return JSON.parse(JSON.stringify(Array.isArray(t)?t:[]))}function x(t){return Math.max(0,t.weight??1)}function $(t){return t.reduce((t,e)=>t+x(e),0)}export async function editRewards(t,{title:e,rewards:n,withChance:r=!1,save:o,back:a}){return N(t,{title:e??"Rewards",withChance:!!r,save:o,back:a,read:"function"==typeof n?n:void 0,list:b("function"==typeof n?n():n)})}function A(t){return t.read&&(t.list=b(t.read())),t.list}function T(t,e,n){return!!o(t)&&(e.list=b(n),e.save(b(n)),!0)}function k(t,e){return()=>o(t)?e():void 0}function v(t,e){if(!e.length)return"§7No rewards yet. Add some below."
const n=`§7${e.length} reward${1===e.length?"":"s"}.`
return t.withChance?`${n} §7One is rolled per opening: its chance is its weight divided by the total weight (§f${y($(e))}§7). Tap a reward to change it.`:`${n} §7A player gets every one of them. Tap a reward to change it.`}function N(t,o){const d=A(o),f=d.map((e,n)=>({text:o.withChance?`${c(i(e))}\n§8${a(d,e)} chance`:c(i(e)),run:k(t,()=>E(t,o,n))}))
return f.push({text:w.addMoney,run:k(t,()=>async function(t,e){const n=await h(t,{title:"Add money",fields:[{key:"amount",type:"text",label:"Amount (1500, 2.5k, 1m, 0.50)",placeholder:"1000"}]})
if(!n)return N(t,e)
const o=p(n.amount)
return!Number.isFinite(o)||o<=0||o>r?(s(t,`"${n.amount}" is not an amount of money.`),N(t,e)):C(t,e,[{type:"money",amount:o}])}(t,o))},{text:w.addHand,run:k(t,()=>function(t,e){const n=u(t)
return n?C(t,e,[n]):(s(t,"Hold the item you want to add, then tap this again."),N(t,e))}(t,o))},{text:w.addHotbar,run:k(t,()=>function(t,e){const r=t.getComponent("minecraft:inventory")?.container,o=[]
for(let t=0;t<9&&r;t++){const e=r.getItem(t)
e&&o.push({type:"item",item:n(e)})}return o.length?C(t,e,o):(s(t,"Your hotbar is empty."),N(t,e))}(t,o))},{text:w.addEggs,run:k(t,()=>async function(t,n){const r=e().filter(t=>!t.deleted)
if(!r.length)return s(t,"There are no gen types yet."),N(t,n)
const o=await h(t,{title:"Add gen eggs",fields:[{key:"gen",type:"dropdown",label:"Generator",options:r.map(t=>`${t.name} Generator`)},{key:"amount",type:"slider",label:"How many",min:1,max:64,value:1}]})
if(!o)return N(t,n)
const a=r[o.gen]
return a?C(t,n,[{type:"egg",gen:a.id,amount:Math.max(1,Math.floor(o.amount))}]):N(t,n)}(t,o))},{text:w.addCommand,run:k(t,()=>async function(t,e){const n=await h(t,{title:"Add a command",fields:[{key:"command",type:"text",label:"Command, run by the server. {player} becomes the player's name.",placeholder:"give {player} diamond 3"},{key:"label",type:"text",label:"What players see (optional)",placeholder:"3 Diamonds"}]})
if(!n)return N(t,e)
const r=n.command.replace(/^\/+/,"").trim()
return r?C(t,e,[{type:"command",command:r,...n.label?{label:n.label}:{}}]):(s(t,"Type the command to run."),N(t,e))}(t,o))},...m().filter(t=>"function"==typeof t.pick).map(e=>({text:w.addType(e.label??e.type),run:k(t,()=>async function(t,e,n){const r=await n.pick(t)
return r&&"object"==typeof r?C(t,e,[{type:n.type,...r}]):N(t,e)}(t,o,e))}))),l(t,{title:o.title,body:v(o,d),buttons:f,back:o.back?()=>o.back(t):void 0})}function C(t,e,n){const r=A(e)
return r.length+n.length>100?(s(t,"A list holds at most 100 rewards."),N(t,e)):(T(t,e,[...r,...n.map(t=>function(t,e){if(!t.withChance)return e
const n=Math.floor(Number(e.weight))
return{...e,weight:Number.isFinite(n)&&n>=1?Math.min(1e3,n):10}}(e,t))])&&f(t,1===n.length?`Added ${i(n[0])}§a.`:`Added ${n.length} rewards.`),N(t,e))}function M(t){return"item"===t.type||"number"==typeof t.amount}function D(t,e,n,r){const o=A(e)
if(JSON.stringify(o[n])===JSON.stringify(r))return o
s(t,"That list changed while you were editing it - look again.")}function E(e,n,o){const u=A(n),m=u[o]
if(!m)return N(e,n)
let c=`§f${i(m)}`
return n.withChance&&(c+=`\n§7Weight §f${x(m)}§7 of §f${$(u)}§7 = §f${a(u,m)}§7 chance.`),l(e,{title:n.title,body:c,buttons:[M(m)&&{text:w.amount,run:k(e,()=>async function(e,n,o,a){const u=function(e){if("money"===e.type)return r
if("egg"===e.type)return 1e3
if("item"===e.type)try{return Math.max(1,new t(e.item?.typeId??"",1).maxAmount)}catch{return 64}return 1e4}(a),m="money"===a.type,c="item"===a.type?a.item?.amount??1:a.amount,d=await h(e,{title:"Change amount",fields:[{key:"amount",type:"text",label:`Amount (${m?"0.01":"1"} - ${y(u)})`,value:String(c)}]})
if(!d)return E(e,n,o)
const l=m?p(d.amount):g(d.amount)
if(!Number.isFinite(l)||l<(m?.01:1)||l>u)return s(e,m?`The amount must be from 0.01 to ${y(u)}.`:`The amount must be a whole number from 1 to ${y(u)}.`),E(e,n,o)
const w=D(e,n,o,a)
if(!w)return N(e,n)
const b="item"===a.type?{...a,item:{...a.item,amount:l}}:{...a,amount:l}
return w[o]=b,T(e,n,w)&&f(e,`Now ${i(b)}§a.`),E(e,n,o)}(e,n,o,m))},n.withChance&&{text:w.chance,run:k(e,()=>async function(t,e,n,r){const o=await h(t,{title:"Change chance",fields:[{key:"weight",type:"text",label:`Weight 1-1000 (bigger = more likely). Now ${x(r)} = ${a(A(e),r)}.`,value:String(x(r))}]})
if(!o)return E(t,e,n)
const i=Number(o.weight)
if(!Number.isInteger(i)||i<1||i>1e3)return s(t,"The weight must be a whole number from 1 to 1000."),E(t,e,n)
const u=D(t,e,n,r)
return u?(u[n]={...r,weight:i},T(t,e,u)&&f(t,`Weight ${i}: now a ${a(u,u[n])} chance.`),E(t,e,n)):N(t,e)}(e,n,o,m))},o>0&&{text:w.up,run:k(e,()=>R(e,n,o,m,-1))},o<u.length-1&&{text:w.down,run:k(e,()=>R(e,n,o,m,1))},{text:w.remove,run:k(e,()=>async function(t,e,n,r){if(!await d(t,"Delete reward",`Delete ${i(r)}§r from this list?`,"Delete"))return E(t,e,n)
const o=D(t,e,n,r)
return o?(o.splice(n,1),T(t,e,o)&&f(t,"Reward deleted."),N(t,e)):N(t,e)}(e,n,o,m))}],back:()=>N(e,n)})}function R(t,e,n,r,o){const a=D(t,e,n,r),i=n+o
return!a||i<0||i>=a.length?N(t,e):([a[n],a[i]]=[a[i],a[n]],T(t,e,a),E(t,e,i))}