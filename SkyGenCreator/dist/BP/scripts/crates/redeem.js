import{err as e,modal as o}from"../core/ui.js"
import{lockedFor as r,lockText as t,releaseUse as n,useCode as i}from"./codes.js"
import{isOpening as c,openAnimated as s}from"./open.js"
import{acceptsCodes as d,getCrate as a,plainName as u}from"./store.js"
export const CODE_FIELD={label:"Type your code (capitals do not matter)",placeholder:"ABCD-1234"}
export function codeProblem(e,o){if(!o)return"That crate no longer exists."
if(o.comingSoon)return`The ${u(o)} crate is coming soon.`
if(!d(o))return`The ${u(o)} crate does not open with codes.`
if(!o.rewards.length)return"This crate has no rewards yet."
if(c(e))return"Wait for your crate to finish opening."
const n=r(e)
return n>0?t(n):void 0}export async function enterCode(r,t,c){const d=codeProblem(r,a(t))
if(d)return e(r,d),!1
const f=await o(r,{title:`${u(a(t))} crate`,submit:"Open",fields:[{key:"code",type:"text",...CODE_FIELD}]})
if(!f||!r.isValid)return!1
const m=a(t),p=codeProblem(r,m)
if(p)return e(r,p),!1
const l=i(r,t,f.code)
return l.ok?(s(r,m,{kind:"code",undo:()=>n(r,t,l.uid)},c),!0):(e(r,l.error),!1)}