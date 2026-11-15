import{system as e,world as t}from"@minecraft/server"
import{command as o}from"../core/cmd.js"
import{every as r,safe as s}from"../core/events.js"
import{registerModule as n}from"../core/modules.js"
import{flow as i}from"../core/ui.js"
import{openEchestAdmin as p}from"./admin.js"
import{startClicks as c}from"./click.js"
import{echestCfg as m}from"./config.js"
import"./reset.js"
import"./reward.js"
import{openEchest as l}from"./screens.js"
import{removeDropped as f,stripCarried as a,syncPlayer as d}from"./slots.js"
export const SWEEP_EVERY=20
export const SWEEP_ROUNDS=5
let u=0
export function sweepStep(){const e=m(),o=t.getAllPlayers()
for(let t=u++%5;t<o.length;t+=5)a(o[t]),d(o[t],e)}n({id:"echest",init(){t.afterEvents.playerSpawn.subscribe(s("echest.join",t=>{if(!t.initialSpawn)return
const o=t.player
e.runTimeout(s("echest.joinSync",()=>{o.isValid&&(a(o),d(o))}),10)})),r(20,"echest.sweep",sweepStep),r(200,"echest.drops",f),c()},adminMenu:{text:"Ender Chest Slots\n§8start, prices, on/off",icon:"textures/blocks/ender_chest_front",open:p},playerMenu:{text:"Ender Chest Slots\n§8buy more slots",icon:"textures/blocks/ender_chest_front",group:"shop",open:l}}),o({name:"echest",description:"Ender Chest Slots - see your unlocked slots and buy the next one"},e=>{i(e.player,e=>l(e))})
