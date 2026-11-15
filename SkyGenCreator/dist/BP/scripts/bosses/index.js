import{registerModule as o}from"../core/modules.js"
import{setFightCheck as s}from"../plots/nearplot.js"
import{BOSS_ICON as r,openBossesAdmin as m}from"./admin.js"
import{initColossusShots as t}from"./colossus_shots.js"
import{initDeathProps as i}from"./deathprop.js"
import{BOSSES as p}from"./data.js"
import{initGates as e}from"./gates.js"
import{inArena as a,sessionOf as n}from"./gates_session.js"
import{payFight as f}from"./payout.js"
import{initBossSummons as j}from"./summon.js"
import{initTracker as d}from"./tracker.js"
s(o=>p.some(s=>{const r=n(s.id)
return!!r?.players?.has(o.id)&&a(r,o)})),o({id:"bosses",init(){d(f),j(),i(),t(),e()},adminMenu:{id:"bosses",text:"Bosses\n§7class drops, pools",icon:r,open:m}})
