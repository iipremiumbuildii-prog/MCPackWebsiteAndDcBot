import{addResetPart as r}from"../core/reset.js"
import{syncEffects as e}from"./effects.js"
import{forgetKeptItems as s}from"./keepinv.js"
import{wipePerks as o}from"./perks.js"
r({id:"perks",label:"Perks & passes",player:r=>{o(r),s(r),e(r)}})
