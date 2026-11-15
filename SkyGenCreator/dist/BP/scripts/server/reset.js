import{setPlayerData as e}from"../core/db.js"
import{addResetPart as r}from"../core/reset.js"
import{clearNick as i}from"./nick.js"
import{setPrestigeLevel as o}from"./prestige.js"
r({id:"prestige",label:"Prestige (back to 0)",player:e=>o(e,0)}),r({id:"nick",label:"Nickname",world:e=>i(e.id)}),r({id:"joingreet",label:"Join greeting (as new)",player:r=>e(r,"srvseen",void 0)})
