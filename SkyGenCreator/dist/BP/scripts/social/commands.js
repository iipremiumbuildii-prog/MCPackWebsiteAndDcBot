import{command as e}from"../core/cmd.js"
import{flow as a,ok as r}from"../core/ui.js"
import{duration as t,parseAmount as n}from"../core/util.js"
import{fmtMoney as i,getMoney as o}from"../core/money.js"
import{deposit as s,teamBankView as m,withdraw as l}from"./teambank.js"
import{openTeamBank as p}from"./teambank_menu.js"
import{acceptInvite as c,createTeam as d,denyInvite as u,disbandTeam as f,findTeamByName as y,getTeam as k,inviteToTeam as h,kickMember as w,leaveTeam as b,listTeamsText as v,sendTeamChat as g,teamInfoText as $}from"./teams.js"
import{acceptRequest as j,denyRequest as q,sendRequest as T}from"./tpa.js"
import{openRules as U}from"./rules.js"
import{claimDaily as Y}from"./daily.js"
import{openBank as R}from"./bank.js"
import{claimInviter as C}from"./referrals.js"
import{openInviterPicker as A,openReferrals as N}from"./referrals_menu.js"
e({name:"team",description:"Teams: create, invite, chat and more",params:[{name:"action",type:"enum",values:["create","invite","accept","deny","leave","kick","disband","info","list","chat","bank","deposit","withdraw"]},{name:"arg",type:"string",optional:!0}]},(e,t,j)=>{const q=e.player
switch(t){case"create":{if(!j)return e.fail("Usage: /team create <name>")
const a=d(q,j)
return a.ok?r(q,`Team "${a.team.name}" created (tag ${a.team.tag}).`):e.fail(a.error)}case"invite":{if(!j)return e.fail("Usage: /team invite <player>")
const a=h(q,j)
return a.ok?r(q,`Invited ${a.target.name}.`):e.fail(a.error)}case"accept":{const a=c(q)
return a.ok?r(q,`You joined ${a.team.name}.`):e.fail(a.error)}case"deny":{const a=u(q)
return a.ok?r(q,"Invite declined."):e.fail(a.error)}case"leave":{const a=b(q)
return a.ok?r(q,a.disbanded?"You left the (now empty) team; it was disbanded.":"You left the team."):e.fail(a.error)}case"kick":{if(!j)return e.fail("Usage: /team kick <player>")
const a=w(q,j)
return a.ok?r(q,`Kicked ${a.target.name}.`):e.fail(a.error)}case"disband":{const a=f(q)
return a.ok?r(q,`${a.name} was disbanded.`):e.fail(a.error)}case"info":{const a=j?y(j):k(q)
return a?e.reply($(a)):e.fail(j?`No team named "${j}".`:"You are not in a team.")}case"list":return e.reply(v())
case"chat":{if(!j)return e.fail("Usage: /team chat <message> (quote it if it has spaces)")
const a=g(q,j)
return a.ok?void 0:e.fail(a.error)}case"bank":return a(q,e=>p(e))
case"deposit":case"withdraw":{if(!j)return e.fail(`Usage: /team ${t} <amount> (1500, 2.5k, 12.50 or all)`)
const a=k(q)
if(!a)return e.fail("You are not in a team.")
const p="all"===j.trim().toLowerCase()?"deposit"===t?o(q):m(a.id).bal:n(j)
if(!Number.isFinite(p)||p<=0)return e.fail(`"${j}" is not an amount (at most 2 decimals, e.g. 12.50).`)
const c="deposit"===t?s(q,p):l(q,p)
return c.ok?r(q,`${"deposit"===t?"Deposited":"Withdrew"} ${i(c.amount)}. The team bank has ${i(c.bal)}.`):e.fail(c.error)}default:return e.fail("Unknown /team action.")}}),e({name:"tpa",description:"Ask to teleport to another player",params:[{name:"player",type:"player"}]},async(e,a)=>{const t=a[0]
if(!t)return e.fail("That player is not online.")
const n=await T(e.player,t.name,"to")
return n.ok?r(e.player,`Request sent to ${n.target.name}.`):e.fail(n.error)}),e({name:"tpahere",description:"Ask another player to teleport to you",params:[{name:"player",type:"player"}]},async(e,a)=>{const t=a[0]
if(!t)return e.fail("That player is not online.")
const n=await T(e.player,t.name,"here")
return n.ok?r(e.player,`Request sent to ${n.target.name}.`):e.fail(n.error)}),e({name:"tpaccept",description:"Accept a pending teleport request"},async e=>{const a=await j(e.player)
if(!a.ok)return e.fail(a.error)
r(e.player,"Request accepted.")}),e({name:"tpdeny",description:"Deny a pending teleport request"},e=>{const a=q(e.player)
return a.ok?r(e.player,"Request denied."):e.fail(a.error)}),e({name:"rules",description:"Show the server rules"},e=>a(e.player,e=>U(e))),e({name:"daily",description:"Claim your daily reward"},e=>{const a=Y(e.player)
return a.ok?r(e.player,`Claimed ${i(a.reward)}! Streak: ${a.streak}.`):"not_ready"===a.error?e.fail(`Come back in ${t(Math.ceil(a.wait/1e3))}.`):e.fail(a.error)}),e({name:"bank",description:"Open your bank"},e=>a(e.player,e=>R(e))),e({name:"invitedby",description:'New players: say who invited you - /invitedby <name> ("quote" a name with spaces)',params:[{name:"name",type:"string",optional:!0}]},(e,t)=>{if(!t)return a(e.player,e=>A(e,void 0))
const n=C(e.player,t)
return n.ok?r(e.player,`Thanks! You said ${n.entry.in} invited you - a staff member will check it.`):e.fail(n.error)}),e({name:"referrals",description:"Referral rewards: who invited you, your invites (and the staff queue)"},e=>a(e.player,e=>N(e,void 0)))
