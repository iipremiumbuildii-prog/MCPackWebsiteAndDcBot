import{world as e}from"@minecraft/server"
import{command as t,usageOf as o}from"../core/cmd.js"
import{registerModule as n}from"../core/modules.js"
import"./reset.js"
import{err as r,flow as a}from"../core/ui.js"
import{findScene as s,listScenes as i,sceneDuration as l}from"./data.js"
import{openCinema as c}from"./editor.js"
import{initPlayback as p,playCutscene as m,skipCutscene as f,stopCutscene as u}from"./play.js"
import{initCameraWand as y}from"./wand.js"
n({id:"cinema",init(){p(),y()},adminMenu:{text:"Cutscenes",icon:"textures/items/camera_wand",open:(e,t)=>c(e,t)}}),t({name:"cutscene",description:"Cutscenes: open the editor, or play / stop / list them",permission:"admin",console:!0,params:[{name:"action",type:"enum",optional:!0,values:["menu","play","stop","list"]},{name:"name",type:"string",optional:!0},{name:"target",type:"player",optional:!0}]},(t,n="menu",r,p)=>{if("play"===n)return function(e,t,n){if(!t)return e.fail(`Usage: ${o("cutscene")} - for example /cutscene play "Welcome tour" @p`)
const r=s(t)
if(!r)return e.fail(`There is no cutscene called "${t}". /cutscene list shows them.`)
const a=n?.length?n:e.player?[e.player]:[]
if(!a.length)return e.fail(`Say who watches it: /cutscene play "${r.name}" @p`)
for(const t of a){const o=m(t,r,{reason:"command"})
o.ok?e.reply(`Playing §f${r.name}§7 for §f${t.name}§7.`):!e.player&&o.error.includes("already watching")||e.fail(o.error)}}(t,r,p)
if("stop"===n)return function(t,o,n){let r
if(n?.length)r=n
else if(o)if("all"===o.toLowerCase())r=e.getAllPlayers()
else{const n=e.getAllPlayers().find(e=>e.name.toLowerCase()===o.toLowerCase())
if(!n)return t.fail(`Nobody called "${o}" is online.`)
r=[n]}else r=t.player?[t.player]:[]
let a=0
for(const e of r)u(e)&&a++
a?t.reply(`Stopped ${a} cutscene${1===a?"":"s"}.`):t.fail("Nobody there is watching a cutscene.")}(t,r,p)
if(!t.player)return t.fail(`/cutscene ${n} needs a player; command blocks can use play and stop.`)
if("list"===n){const e=i()
return e.length?t.reply(`Cutscenes: ${e.map(e=>`§f${e.name}§7 (${e.points.length} points, ${l(e)}s)`).join(", ")}`):t.reply("No cutscenes yet. Use the Camera Wand to record one.")}a(t.player,e=>c(e,void 0))}),t({name:"skip",description:"Skip the cutscene you are watching"},e=>{const t=f(e.player)
t.ok||r(e.player,t.error)})
