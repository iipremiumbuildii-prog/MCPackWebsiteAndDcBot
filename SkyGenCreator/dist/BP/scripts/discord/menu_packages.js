import{requireAdmin as e}from"../core/perm.js"
import{editRewards as t}from"../core/rewards_ui.js"
import{clip as a,confirm as n,err as r,menu as o,modal as i,ok as s}from"../core/ui.js"
import{rankDisplay as c}from"../social/chatranks.js"
import{DONOR_PRESET_BUTTON as l,donorPresetsFlow as u}from"./donor_presets.js"
import{createPackage as g,deletePackage as k,getPackage as p,givePackageTo as m,listPackages as d,MAX_PACKAGES as f,PACKAGE_ABOUT_MAX as h,PACKAGE_NAME_MAX as y,packageLines as b,rankChoices as v,snapshot as $,updatePackage as w}from"./packages.js"
export const PACKAGE_BUTTONS={add:"§2New Package\n§8name it, then fill it",contents:"Items, Money & Keys\n§8the reward editor",ranks:"Chat Ranks\n§8ranks it gives",rename:"Name & Description",test:"Give It to Me\n§8try it out",remove:"§cDelete Package"}
const P=PACKAGE_BUTTONS,x=(t,a)=>()=>e(t)?a():void 0
function D(e){const t=(e.rewards?.length??0)+(e.ranks?.length??0)
return 1===t?"1 thing in it":`${t} things in it`}export function openPackages(t,n){const c=d(),k=()=>openPackages(t,n)
return o(t,{title:"Discord Packages",body:"§7Bundles your staff can send from Discord with §f/give package§7. A player who is offline gets it on their next join.\n"+(c.length?`§7${c.length} of ${f} packages.`:"§7No packages yet."),buttons:[...c.map(e=>({text:`${a(e.name)}\n§8${D(e)}`,run:x(t,()=>openPackage(t,e.id,k))})),c.length<f&&{text:P.add,run:x(t,()=>async function(t,a){const n=await i(t,{title:"New Package",submit:"Create",fields:[{key:"name",type:"text",label:`Name (up to ${y} characters) - staff pick it on Discord`,placeholder:"VIP Starter"},{key:"about",type:"text",label:"Description (optional)",placeholder:"VIP rank, $5,000 and 3 crate keys"}]})
if(!n||!e(t))return a()
const o=g(n.name,n.about)
return o.ok?(s(t,`Package "${o.pkg.name}" created. Now add what it gives.`),openPackage(t,o.pkg.id,a)):(r(t,o.error),a())}(t,k))},{text:l,run:x(t,()=>u(t,k))}],back:n})}export function openPackage(a,l,u){const g=p(l)
if(!g)return r(a,"That package no longer exists."),u()
const d=()=>openPackage(a,l,u),f=b(g)
return o(a,{title:g.name,body:`§7On Discord: §f/give package ${g.name}\n`+(g.about?`§7${g.about}\n`:"")+`\n§7It gives:\n${f.length?f.map(e=>`§7- ${e}`).join("\n"):"§7nothing yet - add something below."}`,buttons:[{text:P.contents,run:x(a,()=>function(e,a,n){const o=p(a)
return o?t(e,{title:o.name,rewards:()=>p(a)?.rewards??[],save:t=>{const n=w(a,{rewards:t})
n.ok||r(e,n.error)},back:()=>n()}):n()}(a,l,d))},{text:P.ranks,run:x(a,()=>async function(t,a,n){const o=p(a),l=v()
if(!o)return n()
if(!l.length)return r(t,"There are no chat ranks yet (Admin > Players & Staff > Chat Ranks)."),n()
const u=await i(t,{title:"Chat Ranks",submit:"Save",fields:l.map(e=>({key:e.id,type:"toggle",label:`${c(e)}§r`,value:o.ranks.includes(e.id)}))})
if(!u||!e(t))return n()
const g=l.filter(e=>u[e.id]).map(e=>e.id),k=w(a,{ranks:g})
return k.ok?s(t,g.length?`The package gives ${g.length} chat rank(s).`:"The package gives no chat ranks."):r(t,k.error),n()}(a,l,d))},{text:P.rename,run:x(a,()=>async function(t,a,n){const o=p(a)
if(!o)return n()
const c=await i(t,{title:"Name & Description",submit:"Save",fields:[{key:"name",type:"text",label:`Name (up to ${y} characters)`,value:o.name},{key:"about",type:"text",label:`Description (up to ${h} characters)`,value:o.about??""}]})
if(!c||!e(t))return n()
const l=w(a,{name:c.name,about:c.about})
return l.ok?s(t,"Saved. Discord gets the new name for /give package."):r(t,l.error),n()}(a,l,d))},{text:P.test,run:x(a,()=>function(e,t,a){const n=p(t)
if(!n)return a()
const o=m(e,$(n),`${e.name}, a test`)
return o.failed.length&&r(e,`Could not give: ${o.failed.join(", ")}`),o.given?s(e,`You got the ${n.name} package (${o.given} thing(s)).`):o.failed.length||r(e,"The package is empty."),a()}(a,l,d))},{text:P.remove,run:x(a,()=>async function(t,a,r,o){const i=p(a)
if(!i)return r()
return await n(t,"Delete Package",`§7Delete §f${i.name}§7? Deliveries already waiting for offline players still arrive.`,"Delete")&&e(t)?(k(a),s(t,`Package "${i.name}" deleted.`),r()):o()}(a,l,u,d))}],back:u})}