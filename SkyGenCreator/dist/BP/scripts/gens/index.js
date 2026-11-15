import{registerModule as e}from"../core/modules.js"
import{adminMenu as r,hud as o,playerMenu as m}from"./admin.js"
import{initDroppers as s}from"./droppers.js"
import{initMine as i}from"./mine.js"
import{initGenReset as t}from"./reset.js"
import{initStorage as n}from"./storage.js"
import"./place.js"
import"./menu.js"
import"./commands.js"
import{enableDropsToInventoryOnce as p,getGenTypes as j,migrateGenCap as f,seedBlockGenPrices as d}from"./registry.js"
import{setGenProductResolver as g}from"../core/genitem.js"
import{productOf as a}from"./levels.js"
g(e=>{const r=j().find(r=>r.name===e)
if(r)return"drop"===r.mode&&r.item||a(r).id})
export{countGens,ensureBlockType,getGenType,getGenTypes,isGenBlock,makeGenEgg}from"./registry.js"
e({id:"gens",init(){f(),d(),p(),j(),n(),i(),s(),t()},adminMenu:r,playerMenu:m,hud:o})
