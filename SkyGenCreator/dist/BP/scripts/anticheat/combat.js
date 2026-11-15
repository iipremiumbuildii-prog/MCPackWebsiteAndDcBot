import{EntityDamageCause as t,system as e,world as n}from"@minecraft/server"
import{every as i,safe as a}from"../core/events.js"
import{acCfg as s,checkCfg as r,flag as c,isChecked as o,isExempt as l,registerCheck as p}from"./core.js"
import{rhythmSpread as m}from"./combat_geo.js"
import{AURA as u,geometry as g,moveOf as f,REACH as d,WALLS as b}from"./combat_reach.js"
import{forgetTrack as h,noteClock as y,realMs as k,resetTracks as w,sampleAll as S}from"./combat_track.js"
export{u as AURA,d as REACH,b as WALLS}
export const CPS="combat.cps"
export const AUTOCLICK="combat.autoclicker"
export const NOSWING="combat.noswing"
export const MULTI="combat.multiaura"
export const FASTBOW="combat.fastbow"
const C=new Set(["Attack","None",void 0]),T=new Set([t.entityAttack,t.maceSmash]),O=400
export const CLASS_SHOT_TAG="sg_cls_proj"
const x=new Map
function v(t){let e=x.get(t.id)
return e||(e={clicks:[],swings:[],hits:[],pendS:[],pendH:[],sample:[],targets:[],lastBreak:-100,flagAt:{},bow:void 0,bowBlockUntil:-1,clickBlockUntil:-1},x.set(t.id,e)),e}export function resetCombat(){x.clear(),w()}function I(t,e,n=40){let i=0
for(;i<t.length&&t[i]<=e-n;)i++
i&&t.splice(0,i),t.length>O&&t.splice(0,t.length-O)}function A(t,e,n){let i=0
for(let a=t.length-1;a>=0&&t[a]>e-n;a--)i++
return i}function U(t,e){const n=k(e,20)
return{cps:1e3*A(t.clicks,e,20)/Math.max(1e3,n),lag:n>1200}}const N=t=>Number.isInteger(t)?String(t):t.toFixed(1)
export function cpsOf(t){const n=x.get(t.id)
return n?U(n,e.currentTick).cps:0}function B(t,n,i,a,s){const o=e.currentTick
return o-(n.flagAt[i]??-1e9)<s?"block"===r(i).action:(n.flagAt[i]=o,c(t,i,a))}function M(t,e,n,i){const a="s"===i?e.pendS:e.pendH,s="s"===i?e.pendH:e.pendS
for(;s.length&&s[0]<n-1;)s.shift()
for(;a.length&&a[0]<n-1;)a.shift()
if(s.length)s.shift()
else{if(a.push(n),e.clicks.push(n),I(e.clicks,n),o(t,CPS)){const{cps:i}=U(e,n),a=r(CPS).cap
i>a&&B(t,e,CPS,`${N(i)} cps > ${a}`,20)}!function(t,e,n){if(!o(t,AUTOCLICK))return void(e.sample.length=0)
const i=r(AUTOCLICK),a=e.sample[e.sample.length-1]
if(void 0!==a&&n-a>10&&(e.sample.length=0),e.sample.push(n),e.sample.length<i.samples)return
const s=e.sample.splice(0,e.sample.length),l=s[s.length-1]-s[0],p=l>0?20*(s.length-1)/l:1/0
p<i.minCps||m(s)>1+2*i.toleranceMs/50||c(t,AUTOCLICK,`${Number.isFinite(p)?Math.round(p):"max"} cps, even rhythm`)&&(e.clickBlockUntil=n+60)}(t,e,n)}}function E(t){const n=t.player
if(!n?.isValid||!o(n))return
const i=e.currentTick,a=v(n)
a.swings.push(i),I(a.swings,i),!C.has(t.swingSource)||i-a.lastBreak<=1||M(n,a,i,"s")}function H(t){const n=t.damagingEntity
if("minecraft:player"!==n?.typeId||!n.isValid||!o(n))return
const i=f(n)
if(i.fast||i.spearCharge)return
const a=e.currentTick,s=v(n)
s.hits.push(a),I(s.hits,a),M(n,s,a,"h"),L(n,s,a)}function L(t,e,n){if(!o(t,NOSWING))return!1
const i=r(NOSWING)
I(e.swings,n)
const a=A(e.hits,n,40),s=e.swings.length
return!(a<i.minHits||s&&100*s>=a*i.swingPct)&&B(t,e,NOSWING,s?`${a} hits, ${s} swings`:`${a} hits, no swing`,20)}function P(t){const e=t.damageSource?.damagingEntity
if("minecraft:player"!==e?.typeId)return
const n=x.get(e.id)
if(!n?.targets.length)return
const i=t.deadEntity?.id
n.targets=n.targets.filter(t=>t.id!==i)}function F(n){const i=n.damageSource,a=i?.damagingEntity
if("minecraft:player"!==a?.typeId)return
const s=e.currentTick,c=i.damagingProjectile
if(c||i.cause===t.projectile){const t=x.get(a.id)
return void(t&&t.bowBlockUntil>s&&"minecraft:arrow"===c?.typeId&&!function(t){try{return t.hasTag("sg_cls_proj")}catch{return!1}}(c)&&(n.cancel=!0))}if(!T.has(i.cause))return
const p=n.hurtEntity
if(!p||p.id===a.id||!a.isValid||!o(a)||l(a,"combat"))return
const m=v(a),u=f(a)
let d=!1
if(o(a,CPS)){const{cps:t,lag:e}=U(m,s),n=r(CPS).cap
t>n&&B(a,m,CPS,`${N(t)} cps > ${n}`,20)&&!e&&(d=!0)}m.clickBlockUntil>s&&o(a,AUTOCLICK)&&"block"===r(AUTOCLICK).action&&(d=!0)
const b=u.fast||u.spearCharge
!b&&L(a,m,s)&&(d=!0),!b&&function(t,e,n,i,a){if(!o(t,MULTI))return!1
const s=r(MULTI),c="minecraft:player"===n.typeId
if(s.pvpOnly&&!c)return!1
const l=e.targets.filter(t=>t.tick>i-s.window&&t.id!==n.id)
return e.targets=l,!(!c&&function(t,e){try{const n=t.getComponent("minecraft:health")?.currentValue
return Number.isFinite(n)&&Number(e)>=n}catch{return!1}}(n,a))&&(l.push({id:n.id,tick:i}),l.length>O&&l.splice(0,l.length-O),!(l.length<=s.maxTargets)&&B(t,e,MULTI,`${l.length} targets in ${s.window}t`,10))}(a,m,p,s,n.damage)&&(d=!0),g(a,p,u,s)&&(d=!0),d&&(n.cancel=!0)}const W=t=>"minecraft:bow"===t?.typeId
function j(t){const n=t.source
W(t.itemStack)&&n?.isValid&&o(n,FASTBOW)&&(v(n).bow={tick:e.currentTick,ms:Date.now(),dur:Number(t.useDuration)})}function $(t){const n=t.source
if(!W(t.itemStack)||!n?.isValid)return
const i=x.get(n.id),a=i?.bow
if(!a)return
if(i.bow=void 0,!o(n,FASTBOW))return
const s=e.currentTick,l=s-a.tick,p=a.dur-Number(t.useDuration),m=r(FASTBOW).minTicks
!Number.isFinite(p)||p<20||l>=m||Date.now()-a.ms>=50*m||c(n,FASTBOW,`full draw in ${l}t`)&&(i.bowBlockUntil=s+40)}function _(){const t=e.currentTick
y(t),s().enabled&&(r(d).on||r(u).on||r(b).on)&&S(t)}let K=!1
function D(){if(K)return
K=!0,i(1,"ac.combat.track",_),n.afterEvents.playerSwingStart.subscribe(a("ac.combat.swing",E)),n.afterEvents.entityHitEntity.subscribe(a("ac.combat.hit",H))
const s={allowedDamageCauses:[t.entityAttack,t.maceSmash,t.projectile]}
n.beforeEvents.entityHurt?.subscribe(a("ac.combat.hurt",F),s),n.afterEvents.entityDie.subscribe(a("ac.combat.die",P)),n.afterEvents.playerBreakBlock.subscribe(a("ac.combat.break",t=>{const n=t.player&&x.get(t.player.id)
n&&(n.lastBreak=e.currentTick)})),n.afterEvents.itemStartUse.subscribe(a("ac.combat.bowStart",j)),n.afterEvents.itemReleaseUse.subscribe(a("ac.combat.bowRelease",$)),n.afterEvents.playerLeave.subscribe(t=>{x.delete(t.playerId),h(t.playerId)})}p({id:CPS,name:"CPS Cap",group:"combat",about:"Caps clicks per second: hits above the cap are cancelled.",defaults:{action:"block",cap:20},settings:[{key:"cap",label:"Max clicks per second",type:"slider",min:8,max:40,step:1}],init:D}),p({id:AUTOCLICK,name:"Autoclicker",group:"combat",about:"Clicks in a perfectly even rhythm, like a machine.",defaults:{action:"alert",minCps:9,samples:60,toleranceMs:0},settings:[{key:"minCps",label:"Only judge from CPS",type:"slider",min:9,max:20,step:1},{key:"samples",label:"Clicks per sample",type:"slider",min:40,max:120,step:10},{key:"toleranceMs",label:"Rhythm tolerance (ms)",type:"slider",min:0,max:25,step:1}],init:D}),p({id:NOSWING,name:"No Swing",group:"combat",about:"Melee hits with no arm swing at all (a killaura).",defaults:{action:"alert",minHits:4,swingPct:0},settings:[{key:"minHits",label:"Hits with no swing (2 s)",type:"slider",min:2,max:10,step:1},{key:"swingPct",label:"Min swings per hit (%)",type:"slider",min:0,max:100,step:10}],init:D}),p({id:d,name:"Reach",group:"combat",about:"Hits from further than the reach limit are cancelled.",defaults:{action:"block",maxReach:4.5,pvpOnly:!1},settings:[{key:"maxReach",label:"Max reach (blocks)",type:"slider",min:3,max:8,step:.5},{key:"pvpOnly",label:"Only hits on players",type:"toggle"}],init:D}),p({id:u,name:"Killaura (aim)",group:"combat",about:"Hits on targets far outside the line of sight are cancelled.",defaults:{action:"block",maxAngle:90,pvpOnly:!1},settings:[{key:"maxAngle",label:"Max degrees off aim",type:"slider",min:45,max:180,step:5},{key:"pvpOnly",label:"Only hits on players",type:"toggle"}],init:D}),p({id:MULTI,name:"Multi-Aura",group:"combat",about:"Several different targets hit within a few ticks.",defaults:{action:"block",maxTargets:3,window:4,pvpOnly:!1},settings:[{key:"maxTargets",label:"Different targets allowed",type:"slider",min:2,max:10,step:1},{key:"window",label:"In this many ticks",type:"slider",min:2,max:40,step:1},{key:"pvpOnly",label:"Only hits on players",type:"toggle"}],init:D}),p({id:b,name:"Hit Through Walls",group:"combat",about:"Hits with a solid block in the way are cancelled.",defaults:{action:"block",pvpOnly:!1},settings:[{key:"pvpOnly",label:"Only hits on players",type:"toggle"}],init:D}),p({id:FASTBOW,name:"Fast Bow",group:"combat",about:"Fully drawn bow shots fired far too quickly.",defaults:{action:"alert",minTicks:12},settings:[{key:"minTicks",label:"Min ticks for a full draw",type:"slider",min:4,max:19,step:1}],init:D})
