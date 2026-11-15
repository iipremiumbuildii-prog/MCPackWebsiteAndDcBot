import{system as e}from"@minecraft/server"
import{flushAll as t,loadJSON as n,Store as o}from"../core/db.js"
import{warnThrottled as r}from"../core/events.js"
import{withNamespace as s}from"../core/util.js"
import{getGenTypes as c,tagDrops as i}from"../gens/registry.js"
import{inAnyFamily as f}from"./items_families.js"
export const PACK_STORES=["kits","crates","cratesPending","crateCodes","eco_shop","quests_pool","quests_achievements","quests_codes","social_daily_settings","social_referral_cfg","server_join","server_menus","koth","perkshop_cfg","casino","discord_packages","discord_pending"]
export const SKIP_KEYS=new Set(["holder","by","n","k","name","mn","in"])
const a=new Set(["item","typeId","product"])
export const PACK_FRESH_TICKS=100
const d=/minecraft:[a-z0-9_.]+/g,u=/\b(?:give|replaceitem)\b.*/g
export function idsIn(e,t=new Set,n=0){if(null==e||n>40)return t
if("string"==typeof e)return function(e,t){for(const n of e.matchAll(d))t.add(n[0])
for(const n of e.matchAll(u))for(const e of n[0].split(/\s+/))/^[a-z][a-z0-9_]*$/.test(e)&&t.add(`minecraft:${e}`)}(e,t),t
if(Array.isArray(e)){for(const o of e)idsIn(o,t,n+1)
return t}if("object"!=typeof e)return t
for(const[o,r]of Object.entries(e))if(!SKIP_KEYS.has(o)){for(const e of o.matchAll(d))t.add(e[0])
a.has(o)&&"string"==typeof r&&/^[a-z0-9_]+$/.test(r)&&t.add(`minecraft:${r}`),idsIn(r,t,n+1)}return t}const p=new o("ac_items_given",()=>({ids:[],gensOff:!1}))
let m,g={at:-1/0,flushed:!1,tag:void 0,now:new Set,gens:new Set}
function h(){const e=p.data
return Array.isArray(e.ids)||(e.ids=[]),e}function l(){return m||(m=new Set(h().ids)),m}export function gensOffSeen(){return!0===h().gensOff}export function watchGenMarking(){i()||gensOffSeen()||(h().gensOff=!0,p.save(),g.at=-1/0)}export function packMemory(){return[...l()]}export function clearPackMemory(){p.data={ids:[],gensOff:!1},m=void 0,g.at=-1/0}export function refreshPackItems(){g={at:-1/0,flushed:!1,tag:void 0,now:new Set,gens:new Set}}function _(o,a){return e.currentTick-g.at<o&&g.tag===i()&&(!a||g.flushed)||function(o){if(o)try{t()}catch(e){r("ac.items.pack.flush",e)}const a=new Set
for(const e of PACK_STORES)try{const t=n(e,void 0)
void 0!==t&&idsIn(t,a)}catch(t){r(`ac.items.pack.${e}`,t)}!function(e){const t=l()
let n=!1
for(const o of e)!t.has(o)&&f(o)&&(t.add(o),h().ids.push(o),n=!0)
n&&p.save()}(a)
const d=i()
d||watchGenMarking()
const u=!d||gensOffSeen()?function(){const e=new Set,t=t=>{"string"==typeof t&&t&&e.add(s(t))}
for(const e of c()??[])t(e?.product),t(e?.block)
try{for(const e of Object.values(n("gentypes",void 0)?.removed??{}))t(e?.product),t(e?.item),t(e?.block)}catch(e){r("ac.items.pack.gentypes",e)}return e}():new Set
if(!d)for(const e of u)a.add(e)
g={at:e.currentTick,flushed:o,tag:d,now:a,gens:u}}(a),g}function S(e,t,n){return!!e.now.has(t)||!n?.has(t)&&(l().has(t)||e.gens.has(t))}export function packHas(e,{fresh:t=!1,removed:n}={}){const o=s(e)
return S(_(t?1:100,t),o,n)}export function packHasCached(e,t){return S(g,s(e),t)}export function keepPackMemory(e){_(e,!1)}