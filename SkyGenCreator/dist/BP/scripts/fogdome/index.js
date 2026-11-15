import{command as o}from"../core/cmd.js"
import{registerModule as e}from"../core/modules.js"
import{flow as m}from"../core/ui.js"
import{initDomes as n}from"./store.js"
import{WAND_ICON as a,giveWand as r,initWand as i,openDomeMenu as d}from"./wand.js"
e({id:"fogdome",init(){n(),i()},adminMenu:{id:"fogdome",text:"Fog Domes\n§8giant fog spheres",icon:a,category:"world",open:(o,e)=>d(o,{back:e,giveWand:!0})}}),o({name:"fogdome",description:"Fog domes: open the menu, or get the Fog Dome Wand",permission:"admin",params:[{name:"action",type:"enum",optional:!0,values:["menu","wand"]}]},(o,e="menu")=>"wand"===e?(r(o.player),o.reply("Gave you the §5Fog Dome Wand§7 - use it to make and change fog domes.")):m(o.player,o=>d(o,{giveWand:!0})))
