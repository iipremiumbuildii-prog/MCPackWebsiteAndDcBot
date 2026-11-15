import{addResetPart as r}from"../core/reset.js"
import{clearBooster as o}from"./boosters.js"
import{listRanks as s,setPlayerRank as e}from"./ranks.js"
r({id:"rank",label:"Rank & sell booster",world:r=>o(r.id),player:r=>{const o=s()[0]
o&&e(r,o.id)}})
