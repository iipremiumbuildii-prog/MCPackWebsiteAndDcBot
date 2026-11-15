import{addResetPart as r}from"../core/reset.js"
import{resetBank as a}from"./bank.js"
import{clearChatRanks as e,dropQueuedChatRanks as o}from"./chatranks.js"
import{resetDaily as m}from"./daily.js"
import{forgetReferralRecord as s}from"./referrals.js"
import{forgetRulesAccepted as i}from"./rules.js"
import{forgetOwed as l}from"./teambank.js"
import{denyInvite as t,disbandTeamById as d,getTeamById as n,leaveTeam as f,teamIdOf as p}from"./teams.js"
import{forgetTpa as b}from"./tpa.js"
r({id:"team",label:"Team (leaves it)",order:10,world:r=>{const a={id:r.id,name:r.name}
t(a)
const e=p(r.id)
if(!e)return
const o=n(e)
o&&o.members.length<=1?d(e):f(a)}}),r({id:"bank",label:"Bank balance",world:r=>l(r.id),player:r=>a(r)}),r({id:"social",label:"Daily, referrals & rules",world:r=>{s(r.id),b(r.id)},player:r=>{m(r),i(r)}}),r({id:"chatranks",label:"Chat ranks (staff tags)",on:!1,world:r=>o(r.id),player:r=>e(r)})
