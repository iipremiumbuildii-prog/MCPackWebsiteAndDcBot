import{addResetPart as r}from"../core/reset.js"
import{refundBountiesOf as e}from"./bounties.js"
import{removeFromDuels as o}from"./duels.js"
import{dropStashSnapshot as i}from"./inv.js"
r({id:"duels",label:"Duel (forfeits one running)",order:60,world:r=>o(r.id),player:r=>i(r)}),r({id:"bounties",label:"Bounties (refunded)",world:r=>e(r.id)})
