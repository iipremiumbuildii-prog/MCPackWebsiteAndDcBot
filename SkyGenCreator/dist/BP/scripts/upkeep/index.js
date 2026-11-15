import{registerModule as m}from"../core/modules.js"
import"./clearlag.js"
import"./itemstacker.js"
import"./mobstacker.js"
import"./mines_reset.js"
import{upkeepAdminMenu as e}from"./upkeep_menu.js"
import{minesAdminMenu as r}from"./mines_menu.js"
m({id:"upkeep",init(){},adminMenu:[e,r]})
