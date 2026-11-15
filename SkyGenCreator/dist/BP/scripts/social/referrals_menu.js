import{world as e}from"@minecraft/server"
import{isAdmin as r,requireAdmin as n}from"../core/perm.js"
import{describeRewards as t}from"../core/rewards.js"
import{editRewards as i}from"../core/rewards_ui.js"
import{getStat as a}from"../core/stats.js"
import{confirm as o,err as s,menu as l,modal as f,ok as d}from"../core/ui.js"
import{duration as c}from"../core/util.js"
import{adminAct as u,ago as p,isStaff as m,onlineById as y,requireStaff as h,staffAct as $}from"../staff/config.js"
import{getKnown as w,searchKnown as v}from"../staff/players.js"
import*as b from"./referrals.js"
const g="textures/items/paper"
export const DENY_REASONS=["No evidence was sent","It looks like an alt account","They were already a player here","The inviter asked not to be rewarded","Other"]
const x=e=>y(e)?"§aonline":`§8last seen ${w(e)?p(w(e).last):"never"}`
function k(e){const r=b.memberStatus(e.id)
if("pending"===r?.state)return`§7You said §f${r.in}§7 invited you - the staff will check it.`
if("approved"===r?.state)return`§7You are counted as §f${r.in}§7's referral.`
if("denied"===r?.state)return"§7Your referral was not approved."
const n=b.claimStatus(e)
return n.can?`§eNew here? Say who invited you - you have ${c(n.left/1e3)} left.`:""}export function openReferrals(e,r){const n=()=>openReferrals(e,r),i=b.referralSettings(),o=b.pendingList().filter(r=>r.i===e.id).length,s=[i.enabled?`§7Invite your friends! Within §f${i.windowHours}h§7 of first joining, a new player says who invited them (§f/invitedby <name>§7). Once the staff have checked it, the inviter gets ${t(i.rewards)}§7.`:"§7Referral rewards are switched off on this server.",`§7Your approved referrals: §f${a(e,"referrals")}${o?`§7 (+${o} waiting for the staff)`:""}`,k(e)].filter(Boolean)
return l(e,{title:"Referrals",body:s.join("\n\n"),buttons:[b.claimStatus(e).can&&{text:"§lWho invited me?§r\n§8you can only answer once",icon:g,run:()=>openInviterPicker(e,n)},m(e)&&{text:`§c§lStaff: referrals§r\n§8${b.pendingList().length} pending`,icon:"textures/ui/permissions_op_crown",run:$(e,()=>openStaffReferrals(e,n))}],back:r})}export function openInviterPicker(r,n){const t=b.claimStatus(r)
if(!t.can)return s(r,t.error),n?.()
const i=()=>openInviterPicker(r,n),a=e.getAllPlayers().filter(e=>e.id!==r.id).sort((e,r)=>e.name.localeCompare(r.name)).slice(0,40)
return l(r,{title:"Who invited you?",body:"§7Pick the player who invited you, or search for them if they are offline.\n§eYou can only say this once.",buttons:[{text:"§lSearch by name...§r\n§8for offline players",icon:"textures/ui/magnifyingGlass",run:()=>async function(e,r,n){const t=await f(e,{title:"Who invited you?",fields:[{key:"q",type:"text",label:"Their name, or part of it",placeholder:"Steve"}]})
if(!t)return r()
const i=v(t.q).filter(r=>r.id!==e.id)
return i.length?l(e,{title:`Players: "${t.q}"`,body:"§7Tap the player who invited you.",buttons:i.map(t=>({text:`${t.n}\n${x(t.id)}`,run:()=>R(e,{id:t.id,name:t.n},r,n)})),back:r}):(s(e,t.q?`Nobody matching "${t.q}" has played here.`:"Type a name to search for."),r())}(r,i,n)},...a.map(e=>({text:`${e.name}\n§aonline`,run:()=>R(r,{id:e.id,name:e.name},i,n)}))],back:n})}async function R(e,r,n,t){const i=`Say that §f${r.name}§r invited you?\n\n§7The staff check it before anyone is rewarded. You can only do this once.`
if(!await o(e,"Who invited you?",i,"Yes, they did"))return n()
const a=b.claimInviter(e,r)
return a.ok?(d(e,`Thanks! You said ${a.entry.in} invited you - a staff member will check it.`),t?.()):(s(e,a.error),n())}export function openStaffReferrals(e,a){if(!h(e))return
const m=()=>openStaffReferrals(e,a),y=r=>$(e,r),v=b.referralSettings(),x=b.pendingList().length,k=b.listExcluded().length,R=r(e),N=[`§7Referral rewards are ${v.enabled?"§aon":"§coff"}§7. The inviter gets: ${t(v.rewards)}`,`§7New players can claim within §f${v.windowHours}h§7 of first joining; approving needs §f${c(60*v.minMinutes)}§7 of their playtime.`,`§7Pending: §f${x}§7   Approved so far: §f${b.approvedCount()}§7   Excluded: §f${k}`,R&&'§8Tip: to give an "Invite Crate", create it in Admin > Rewards & Events > Crates, then add its key under Rewards with "Add Crate key".'].filter(Boolean)
return l(e,{title:"§lReferrals",body:N.join("\n"),buttons:[{text:`§lPending queue§r §8(${x})\n§8approve or deny`,icon:"textures/ui/book_edit_default",run:y(()=>S(e,m))},{text:"§lReward manually§r\n§8proof given elsewhere",icon:g,run:y(()=>function(e,r){return T(e,"Manual referral reward","Step 1 of 2: who INVITED the new member? Their name, or part of it.",r,n=>async function(e,r,n){const i=w(r)?.n??"?",a=await f(e,{title:"Manual referral reward",fields:[{key:"name",type:"text",label:`Step 2 of 2: the exact name of the NEW MEMBER ${i} invited. They must have joined this world.`,placeholder:"NewPlayer123"}]})
if(!a)return n()
if(!h(e))return
const l=b.checkManual(e,r,a.name)
if(!l.ok)return s(e,l.error),n()
const c=`Give §f${l.inviter.name}§r the referral rewards for inviting §f${l.member.name}§r?\n\n${t(b.referralSettings().rewards)}\n\n§7A new member can only ever be counted once.`
if(!await o(e,"Reward a referral",c,"Reward"))return n()
if(!h(e))return
const u=b.manualReferral(e,r,a.name)
return u.ok?d(e,`${u.entry.in} ${u.paidNow?"has been given":"gets on their next join"} the rewards for inviting ${u.entry.mn}.`):s(e,u.error),n()}(e,n.id,r))}(e,m))},{text:`§lExclusion list§r §8(${k})\n§8never get invite rewards`,icon:"textures/ui/hammer_l",run:y(()=>E(e,m))},{text:"§lHistory§r\n§8claims and decisions",icon:"textures/ui/timer",run:y(()=>function(e,r){const n=b.historyList().slice(0,40).map(e=>`§8${p(e.t)}§r ${(P[e.k]??(e=>`§8${e.k}`))(e)}`)
return l(e,{title:"Referral history",body:n.length?`§7Newest first (last ${n.length}).\n${n.join("\n")}`:"§7Nothing has happened yet.",buttons:[],back:r})}(e,m))},{text:"§lTop inviters§r\n§8most approved invites",icon:"textures/items/paper",run:y(()=>function(e,r){const n=b.topInviters(30)
return l(e,{title:"Top inviters",body:n.length?n.map((e,r)=>`§7${r+1}. §f${e.name}§7: §a${e.count}`).join("\n"):"§7No referral has been approved yet.",buttons:[],back:r})}(e,m))},R&&{text:"§lRewards§r\n§8money, keys, items",icon:"textures/items/cake",run:u(e,()=>function(e,r){return i(e,{title:"Referral Rewards",rewards:()=>b.referralSettings().rewards,save:e=>b.setReferralSettings({rewards:e}),back:()=>r()})}(e,m))},R&&{text:"§lSettings§r\n§8on/off and time limits",icon:"textures/ui/settings_glyph_color_2x",run:u(e,()=>async function(e,r){const t=b.referralSettings(),[i,a]=b.REFERRAL_LIMITS.windowHours,[o,l]=b.REFERRAL_LIMITS.minMinutes,c=await f(e,{title:"Referral Settings",fields:[{key:"enabled",type:"toggle",label:"Referral rewards on",value:t.enabled},{key:"window",type:"text",label:`Hours after first joining that a new player can say who invited them (${i}-${a})`,value:String(t.windowHours)},{key:"min",type:"text",label:`Minutes the new member must have played before approval (${o}-${l}, 0 = none)`,value:String(t.minMinutes)}]})
if(!c)return r()
if(!n(e))return
const u=Number(c.window),p=Number(c.min)
return!Number.isInteger(u)||u<i||u>a?(s(e,`The claim window must be a whole number of hours from ${i} to ${a}.`),r()):!Number.isInteger(p)||p<o||p>l?(s(e,`The minimum playtime must be a whole number of minutes from ${o} to ${l}.`),r()):(b.setReferralSettings({enabled:!!c.enabled,windowHours:u,minMinutes:p}),d(e,`Referral rewards ${c.enabled?"on":"off"}: ${u}h to claim, ${p}m of playtime before approval.`),r())}(e,m))}],back:a})}function S(e,r){const n=()=>S(e,r),t=b.pendingList()
return l(e,{title:"Pending referrals",body:t.length?"§7Oldest first. Tap one to check it, then approve or deny it.":"§7Nothing is waiting.",buttons:t.map(r=>({text:`${r.mn} §8invited by§r ${r.in}\n§8${p(r.at)} ago${b.warningsFor(r).length?" §e(check)":""}`,run:$(e,()=>j(e,r.id,n))})),back:r})}function N(e){const r=b.referralSettings(),n=60*r.minMinutes,i=b.playtimeOf(e.m),a=e=>w(e)?p(w(e).first):"unknown"
return[`§7New member: §f${e.mn}§7 (${x(e.m)}§7)`,`§7  first joined §f${a(e.m)}§7, played §f${c(i)}§7 (${c(e.mpt??0)} at the claim) ${i>=n?"§a(enough)":`§c(needs ${c(n)})`}`,`§7Says they were invited by: §f${e.in}§7 (${x(e.i)}§7)`,`§7  first joined §f${a(e.i)}§7, played §f${c(b.playtimeOf(e.i))}§7 (${c(e.ipt??0)} at the claim), approved referrals: §f${b.countFor(e.i)}`,`§7Claimed §f${p(e.at)}§7. Online at the same time since: ${e.tog?"§ayes":"§cnot yet"}`,...b.warningsFor(e).map(e=>`§e! ${e}`),"",`§7Approving gives §f${e.in}§7: ${t(r.rewards)}`,"§8Check the evidence (screenshots, Discord) before approving. Both players are told either way."].join("\n")}function j(e,r,n){const i=b.getPending(r)
return i?l(e,{title:`Referral: ${i.mn}`,body:N(i),buttons:[{text:"§aApprove\n§8reward the inviter",run:$(e,()=>async function(e,r,n){const i=b.getPending(r)
if(!i)return n()
const a=`Give §f${i.in}§r the referral rewards for inviting §f${i.mn}§r?\n\n${t(b.referralSettings().rewards)}`
if(!await o(e,"Approve referral",a,"Approve"))return j(e,r,n)
if(!h(e))return
const l=b.approveReferral(e,r)
return l.ok?(d(e,`Approved: ${i.in} ${l.paidNow?"has been given":"gets on their next join"} the rewards for inviting ${i.mn}.`),n()):(s(e,l.error),b.getPending(r)?j(e,r,n):n())}(e,r,n))},{text:"§cDeny...\n§8both are told why",run:$(e,()=>async function(e,r,n){const t=b.getPending(r)
if(!t)return n()
const i=await f(e,{title:`Deny: ${t.mn}`,fields:[{key:"preset",type:"dropdown",label:"Reason (both players see it)",options:DENY_REASONS},{key:"text",type:"text",label:"Or type your own reason (optional)",placeholder:"No screenshot of the invite"}]})
if(!i)return j(e,r,n)
if(!h(e))return
const a=b.denyReferral(e,r,i.text||DENY_REASONS[i.preset])
return a.ok?d(e,`Denied ${t.mn}'s referral. Both players have been told.`):s(e,a.error),n()}(e,r,n))}],back:n}):(s(e,"That referral is no longer pending."),n())}async function T(e,r,n,t,i){const a=await f(e,{title:r,fields:[{key:"q",type:"text",label:n,placeholder:"Steve"}]})
if(!a)return t()
if(!h(e))return
const o=v(a.q)
return o.length?l(e,{title:`Players: "${a.q}"`,body:`§7${o.length} match(es)${o.length>=30?" (first 30)":""}.`,buttons:o.map(r=>({text:`${r.n}\n${x(r.id)}`,run:$(e,()=>i(r))})),back:t}):(s(e,a.q?`Nobody matching "${a.q}" has ever joined.`:"Type a name to search for."),t())}function E(e,t){const i=()=>E(e,t),a=b.listExcluded(),f=r(e),c=a.length?"§7These players never receive referral rewards - not even for referrals approved earlier."+(f?" Tap one to take it off the list.":" Only an admin can take someone off."):"§7Nobody is excluded."
return l(e,{title:"Referral exclusions",body:f||!a.length?c:`${c}\n\n${a.map(e=>`§f${e.n}§8 (by ${e.by}, ${p(e.at)})`).join("\n")}`,buttons:[{text:"§cExclude a player...\n§8online or offline",run:$(e,()=>function(e,r){return T(e,"Exclude a player","Who should never receive referral rewards? Their name, or part of it.",r,async n=>{if(!await o(e,"Exclude from rewards",`§f${n.n}§r will never receive referral rewards, including any still owed to them.`,"Exclude"))return r()
if(!h(e))return
const t=b.excludePlayer(e,n.id,n.n)
return t.ok?d(e,`${n.n} is excluded from referral rewards.`):s(e,t.error),r()})}(e,i))},...f?a.map(r=>({text:`${r.n}\n§8by ${r.by}, ${p(r.at)}`,run:u(e,()=>async function(e,r,t){if(!await o(e,"Remove exclusion",`Let §f${r.n}§r receive referral rewards again?`,"Remove"))return t()
if(!n(e))return
const i=b.unexcludePlayer(e,r.id)
return i.ok?d(e,`${r.n} can receive referral rewards again.`):s(e,i.error),t()}(e,r,i))})):[]],back:t})}const P={claim:e=>`§f${e.mn}§7 said §f${e.in}§7 invited them`,approved:e=>`§aapproved§7: §f${e.in}§7 invited §f${e.mn}§8 (by ${e.by})`,manual:e=>`§arewarded by hand§7: §f${e.in}§7 invited §f${e.mn}§8 (by ${e.by})`,denied:e=>`§cdenied§7: §f${e.in}§7 invited §f${e.mn}§8 (by ${e.by}: ${e.x})`,closed:e=>`§8closed: ${e.in} invited ${e.mn} (${e.x})`,excluded:e=>`§c${e.in} excluded§8 (by ${e.by})`,unexcluded:e=>`§a${e.in} no longer excluded§8 (by ${e.by})`,dropped:e=>`§8reward for ${e.in} (inviting ${e.mn}) dropped: ${e.x}`}
export const referralsPlayerMenu={text:"Referrals\n§8invites and rewards",icon:g,group:"social",open:openReferrals}
export const referralsAdminMenu={text:"Referrals\n§8rewards, review queue",icon:g,open:(e,r)=>openStaffReferrals(e,r)}
