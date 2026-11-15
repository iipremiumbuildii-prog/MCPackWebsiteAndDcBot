import{command as e}from"./cmd.js"
import{registerModule as o}from"./modules.js"
import{flow as r,menu as t}from"./ui.js"
export const CREATOR={xbox:"l0oJ0RDANo0l",discord:"j0rdan.4949"}
export const CREATOR_LINE=`Created by ${CREATOR.xbox} (Xbox) - ${CREATOR.discord} (Discord)`
export const MAP_BUILDER={name:"lPremiumBuildsl"}
export function creditsBody(){return`§l§6SkyGen Creator§r\n§l§f${CREATOR_LINE}§r\n\n§l§bMap Builder§r\n§f${MAP_BUILDER.name}\n§7Message ${MAP_BUILDER.name} on Discord for commissions.`}export function openCredits(e,o){return t(e,{title:"§lCredits",body:creditsBody(),buttons:[],back:o,closeText:o?void 0:"Close"})}const n="textures/items/book_writable"
o({id:"credits",playerMenu:{text:"Credits\n§7who made SkyGen",icon:n,open:openCredits},adminMenu:{text:"Credits\n§7who made SkyGen",icon:n,open:openCredits}}),e({name:"credits",description:"Who made SkyGen Creator"},e=>r(e.player,e=>openCredits(e)))
