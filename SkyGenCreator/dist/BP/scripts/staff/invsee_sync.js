import{system as t}from"@minecraft/server"
import{inAnyFamily as e}from"../anticheat/items_families.js"
import{keepItems as o}from"../anticheat/items_permit.js"
import{isInvseeItem as n,UI_ITEMS as i}from"./invsee_ids.js"
import{clean as s,markable as a,markedCopy as c,markOf as r,stripCopies as d}from"./invsee_marks.js"
import{agreed as u,controlId as p,controlStack as k,cursorHasUi as m,delta as f,dropAt as l,FILLER as v,fitError as w,giveTo as h,isLock as y,isMapped as g,labelStack as I,lockedStack as x,PAGES as V,readReal as b,reclaim as $,removeDroppedUi as j,sameKind as N,sameStack as L,slotName as _,stripUi as q,VIEW_SIZE as C,withAmount as O,writeReal as M}from"./invsee_slots.js"
import{addLog as T}from"./logs.js"
const A="locked"
export function viewContainer(t){try{const e=t.view?.isValid?t.view.getComponent("minecraft:inventory")?.container:void 0
if(e&&!1!==e.isValid)return e}catch{}return t.snap&&{getItem:e=>t.snap[e]?.clone(),setItem:()=>{}}}function B(t,e){const o=V[t.page][e]
return"button"===o.kind&&o.to?.startsWith("ender")&&!t.hasEnder?v:o}function D(t,e){return e===A?x():e||("equip"===t.kind?I(t):void 0)}function E(t,e){return e===A?i.locked:e||"equip"!==t.kind?void 0:t.label}function S(t,e,o,n){const i=c(n)
t.tok[o]=i.tok,e.setItem(o,i.stack)}export function paint(t){const e=viewContainer(t)
if(e){t.tok??=[]
for(let o=0;o<C;o++){const n=B(t,o)
if(g(n)){const i=b(t.target,n)
t.last[o]="ender"===n.kind&&y(i)?A:u(i),S(t,e,o,D(n,t.last[o]))}else t.last[o]=void 0,t.tok[o]=void 0,e.setItem(o,k(n,t.targetName,t.page))}}}function W(t,e){const{s:o}=t,n=o.last[e.k],i=E(e.spec,n)
if(i||!n)return(i?e.raw?.typeId!==i:e.raw)&&t.view.setItem(e.k,D(e.spec,n)),void(o.tok[e.k]=void 0);(!a(n)||void 0!==o.tok[e.k]&&r(e.raw)===o.tok[e.k])&&!e.force&&L(e.shows,n)||S(o,t.view,e.k,n)}function z(t,e){try{t.admin?.onScreenDisplay.setActionBar(`§c${e}`)}catch{}}function F(t,e){e&&(t.admin?h(t.admin,e):l(t.where.dimension,t.where.location,e))}function G(t){return!L(t.V,t.L)||!!t.V&&void 0!==t.tok&&r(t.raw)!==t.tok}function H(t){const e=f(t.L,t.V)
return e.taken||e.put?e:{taken:t.L.clone(),put:t.V.clone(),same:!1}}function J(t,e,o){const{s:i,target:a}=t,c=t.view.getItem(e),d=i.last[e],u=n(c)
u&&c.typeId!==E(o,d)&&(t.stray=!0)
const p=u?void 0:s(c),k={k:e,spec:o,raw:c,shows:p,V:p,L:d,tok:i.tok[e],d:{}}
void 0!==k.tok&&r(c)!==k.tok&&(t.copyOut=!0)
const m=a?b(a,o):void 0
if(d===A||a&&"ender"===o.kind&&y(m))return d===A?k.d={put:k.V?.clone()}:G(k)&&(k.d=H(k)),k.refused=!(!k.d.taken&&!k.d.put),k.next=!a||y(m)?A:m,k
k.force=!!i.dirty?.has("equip"===o.kind?"equip":`inv${o.index}`)&&"ender"!==o.kind
const f=!!a&&(k.force||!L(m,d))
return k.next=f?m:d,G(k)?(k.d=H(k),k.why=a&&!f&&k.d.put?w(o,k.V):"",k.accept=!!a&&!f&&!k.why,k.refused=!k.accept,k):k}function K(t,e,o){const i=t.view.getItem(e)
i?.typeId!==p(o)&&(i&&!n(i)&&P(t.back,s(i),r(i)),t.stray=!0,t.live&&t.view.setItem(e,k(o,t.s.targetName,t.s.page)),"button"===o.kind&&t.actions.push(o))}function P(t,e,o,n){e&&t.push({stack:e,n:e.amount,tok:o,where:n})}const Q=(t,e,o)=>!!e&&(void 0!==t.tok?o===t.tok:N(e,t.stack))
function R(t,e,o){for(const n of t)for(const t of e){if(n.n<=0)break
if(t.n<=0||!Q(n,t.stack,t.tok))continue
const e=Math.min(n.n,t.n)
n.n-=e,t.n-=e,o?.(t.c,e)}}function U(t,e){const o=t.d.put.amount-e,n=t.V.amount-e
t.d={...t.d,put:o>0?O(t.d.put,o):void 0},t.V=n>0?O(t.V,n):void 0}function X(e,o,n){if(o.d.taken||o.d.put){if(M(e.target,o.spec,o.V))return e.log.push({took:o.d.taken,put:o.d.put,where:_(o.spec)}),o.next=o.V,void("inv"===o.spec.kind&&(e.s.wrote??=new Map).set(o.spec.index,t.currentTick))
z(e,"The game would not put that item there."),P(n,o.d.taken,o.tok,_(o.spec)),P(e.back,o.d.put,r(o.raw))}}export function sync(t,n,i){const s=viewContainer(t)
if(!s)return
t.tok??=[]
const a=!!t.view?.isValid
a&&(t.at={dimension:t.view.dimension,location:{...t.view.location}},t.snap=void 0)
const c=t.at,p={s:t,view:s,admin:n,target:i,where:c,live:!!(n&&i&&a),actions:[],log:[],back:[],stray:!1,copyOut:!1},k=[]
for(let e=0;e<C;e++){const o=B(t,e)
g(o)?k.push(J(p,e,o)):K(p,e,o)}!function(t,e){const o=[]
for(const n of e)n.refused&&(n.why&&z(t,n.why),P(o,n.d.taken,n.tok,_(n.spec)),P(t.back,n.d.put,r(n.raw)))
R(o,t.back),R(o,e.filter(t=>t.accept&&t.d.put).map(t=>({stack:t.d.put,n:t.d.put.amount,tok:r(t.raw),c:t})),U)
for(const n of e)n.accept&&X(t,n,o)
R(o,t.back)
for(const e of o){if(e.n<=0)continue
const o=t.admin?$(t.admin,e.stack,e.tok,e.n):e.n
o>0&&t.log.push({lost:{typeId:e.stack.typeId,amount:o},where:e.where})}for(const e of t.back)e.n>0&&F(t,e.n===e.stack.amount?e.stack:O(e.stack,e.n))}(p,k)
for(const e of k)t.last[e.k]=e.next===e.L||e.next===A?e.next:u(e.next),p.live&&W(p,e)
return t.dirty?.clear(),n&&(p.stray||m(n))&&(q(n),c&&j(c.dimension,c.location)),n&&(t.marks||p.copyOut)&&(t.marks=d(n)),function(t){const{s:n}=t,i=t.admin?.name??n.adminName,s=[],a=[]
for(const o of t.log)o.took&&(n.took++,T("mod",i,`took ${o.took.amount}x ${o.took.typeId} from ${n.targetName} (chest view, ${o.where})`),e(o.took.typeId)&&s.push(o.took.typeId)),o.put&&(n.put++,T("mod",i,`put ${o.put.amount}x ${o.put.typeId} into ${n.targetName}'s ${o.where} (chest view)`),e(o.put.typeId)&&a.push(o.put.typeId)),o.lost&&T("mod",i,`chest view of ${n.targetName}: ${o.lost.amount}x ${o.lost.typeId} changed on both sides at once and could not be taken back (${o.where})`)
s.length&&t.admin&&o(t.admin,s),a.length&&t.target&&o(t.target,a)}(p),p}