import{world as e}from"@minecraft/server"
import{command as o,usageOf as t}from"../core/cmd.js"
import{safe as r}from"../core/events.js"
import{registerModule as i}from"../core/modules.js"
import"./reset.js"
import{isAdmin as a}from"../core/perm.js"
import{flow as n,info as s,menu as m,PREFIX as p}from"../core/ui.js"
import{commas as c}from"../core/util.js"
import{openCratesAdmin as l}from"./admin.js"
import"./blocks.js"
import"./dust_reward.js"
import{describeKeys as d,grantKeys as f,MAX_GIVE as y}from"./keys.js"
import{startLabels as u}from"./labels.js"
import{deliverPending as v}from"./open.js"
import{openCratesPlayerMenu as j}from"./player.js"
import{scheduleAutoInstall as h}from"./presets.js"
import{enterCode as g}from"./redeem.js"
import{acceptsCodes as k,displayName as $,findCrate as b,getVirtualKeys as N,listCrates as x}from"./store.js"
e.afterEvents.playerSpawn.subscribe(r("crates.pending",e=>{e.initialSpawn&&v(e.player)})),i({id:"crates",init(){u(),h()
for(const o of e.getAllPlayers())v(o)},adminMenu:{text:"Crates",icon:"textures/blocks/chest_front",open:l},playerMenu:{text:"Crates",icon:"textures/blocks/chest_front",group:"economy",open:j}}),o({name:"crate",description:"Crates: see them, redeem a crate code, or (admins) set them up",params:[{name:"action",type:"enum",values:["menu","redeem","admin"],optional:!0},{name:"crate",type:"string",optional:!0}]},(e,o,t)=>{const r=e.player
if("redeem"!==o)return"admin"===o||void 0===o&&a(r)?a(r)?void n(r,e=>l(e)):void e.fail("Only admins can set up crates."):void n(r,e=>j(e))
!function(e,o){const t=e.player,r=x().filter(e=>k(e)&&!e.comingSoon)
if(void 0!==o){const i=b(o)
return i?void n(t,e=>g(e,i.id)):void e.fail(`No crate called "${o}". Crates that take codes: ${r.map(e=>e.id).join(", ")||"none"}.`)}r.length?1!==r.length?n(t,e=>m(e,{title:"Redeem a crate code",body:"§7Which crate is your code for?",buttons:r.map(o=>({text:$(o),run:()=>g(e,o.id)}))})):n(t,e=>g(e,r[0].id)):e.fail("No crate takes codes right now.")}(e,t)}),o({name:"givekey",description:"Give crate keys to a player (command blocks too)",permission:"admin",console:!0,params:[{name:"crate",type:"string"},{name:"amount",type:"int"},{name:"player",type:"player",optional:!0},{name:"virtual",type:"bool",optional:!0}]},(e,o,r,i,a)=>{const n=b(o)
if(!n){const t=x().map(e=>e.id).join(", ")||"none yet"
return void e.fail(`No crate called "${o}". Crates: ${t}.`)}const m=Math.floor(Number(r))
if(!(m>=1&&m<=y))return void e.fail(`The amount must be 1 to ${y}.`)
const p=void 0!==i?i.filter(e=>e.isValid):e.player?[e.player]:[]
if(!p.length)return void e.fail(void 0!==i?"No player matched.":`Name the player: ${t("givekey")}`)
const c=!0===a,l=d(n,m,c)
for(const e of p)f(e,n,m,c),s(e,`You received ${l}§7.`)
e.reply(`Gave ${l}§7 to ${p.map(e=>e.name).join(", ")}.`)}),o({name:"keys",description:"See your virtual crate keys"},e=>{const o=e.player,t=N(o),r=x().filter(e=>t[e.id]>0).map(e=>`§8- ${$(e)}§7: §f${c(t[e.id])}`)
r.length?o.sendMessage(`${p}§7Your virtual crate keys (open them at the crate):\n${r.join("\n")}`):s(o,"You have no virtual crate keys. Keys you hold as items are in your inventory.")})
