import{command as e}from"../core/cmd.js"
import{registerModule as n}from"../core/modules.js"
import{isAdmin as o}from"../core/perm.js"
import{flow as t}from"../core/ui.js"
import{ENCHANTS as m}from"./data.js"
import{mayEnchant as r,wireActive as i}from"./active.js"
import{wireCombat as s}from"./combat.js"
import{wireDrops as a}from"./drops.js"
import{wireDurability as l}from"./durability.js"
import{wireFishing as p}from"./fishing.js"
import{openEnchantForm as c,openSgEnchant as h}from"./menu.js"
import{clearHeld as f,enchantHeld as u,helpText as d,listHeld as v,removeHeld as j}from"./ops.js"
import{wireShots as y}from"./shots.js"
import{wireTicker as g}from"./ticker.js"
e({name:"sgenchant",description:"Put any enchantment at any level (1-32767) on the item you hold",permission:"any",visible:e=>r(e),params:[{name:"enchantment",type:"enum",values:[...m.map(e=>e.id),"remove","clear","list","menu","help"]},{name:"level",type:"int",optional:!0}]},(e,n,m)=>{const i=e.player
if(!r(i))return e.fail("Only admins can use /sgenchant (an admin can allow everyone in Admin > Classes & PvP > SG Enchant).")
const s=n=>n.ok?e.reply(n.msg):e.fail(n.msg)
return"help"===n?e.reply(d()):"list"===n?s(v(i)):"clear"===n?s(f(i)):"remove"===n?e.fail("To remove one: /sgenchant <enchantment> 0 (or /sgenchant menu > Remove One)"):"menu"===n?t(i,()=>o(i)?h(i):c(i)):void 0===m?e.fail(`Usage: /sgenchant ${n} <level 1-32767> (0 removes it)`):0===Number(m)?s(j(i,n)):s(u(i,n,m))}),n({id:"sgenchant",init(){i(),s(),a(),l(),p(),g(),y()},adminMenu:{id:"sgenchant",text:"SG Enchant\n§7any level on held item",icon:"textures/items/book_enchanted",open:h},playerMenu:{text:"SG Enchant\n§7enchant the held item",icon:"textures/items/book_enchanted",group:"shop",visible:e=>r(e),open:(e,n)=>o(e)?h(e,n):c(e,n)}})
