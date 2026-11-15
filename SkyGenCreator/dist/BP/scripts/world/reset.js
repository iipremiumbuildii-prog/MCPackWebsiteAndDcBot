import{setPlayerData as r}from"../core/db.js"
import{addResetPart as s}from"../core/reset.js"
import{forgetKitClaims as i}from"./kits.js"
s({id:"kits",label:"Kits & first spawn",player:s=>{i(s),r(s,"seenSpawn",void 0)}})
