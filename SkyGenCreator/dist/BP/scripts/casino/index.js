import{world as o}from"@minecraft/server"
import{command as e}from"../core/cmd.js"
import{every as i,safe as r}from"../core/events.js"
import{registerModule as n}from"../core/modules.js"
import{addResetPart as s}from"../core/reset.js"
import{err as t,flow as a}from"../core/ui.js"
import{openCoinflipMenu as m}from"../market/coinflip.js"
import{openCasinoAdmin as p}from"./admin.js"
import{forgetPlayer as c,getGame as l,listGames as d,openCasino as f,openGame as u,registerGame as g,sweepPlayer as j,sweepRounds as b}from"./core.js"
import"./games.js"
import{dropPlayerStats as y}from"./stats.js"
g({id:"coinflip",name:"Coinflip",icon:"textures/items/gold_nugget",blurb:"1v1 against a player",external:!0,order:90,open:m})
export function findGame(o){const e=String(o??"").trim().toLowerCase()
return l(e)??d().find(o=>o.name.toLowerCase()===e)}e({name:"casino",description:"Open the casino, or one game: /casino mines",params:[{name:"game",type:"string",optional:!0}]},(o,e)=>a(o.player,o=>{if(void 0===e)return f(o,void 0)
const i=findGame(e)
return i?u(o,i.id,()=>f(o,void 0)):t(o,`There is no casino game "${e}". Games: ${d().map(o=>o.id).join(", ")}.`)})),s({id:"casino",label:"Casino stats & rounds",order:60,world:o=>y(o.id),player:o=>c(o)}),n({id:"casino",init(){o.afterEvents.playerSpawn.subscribe(r("casino.join",o=>{o.initialSpawn&&j(o.player)})),i(100,"casino.sweep",b)},adminMenu:{text:"Casino Settings\n§7games, bets, RTP",icon:"textures/blocks/gold_block",open:p},playerMenu:{text:"Casino\n§7mines, blackjack, more",icon:"textures/blocks/gold_block",group:"economy",open:f}})
