import{BlockTypes as e}from"@minecraft/server"
import{requireAdmin as t}from"../core/perm.js"
import{describeRewards as o}from"../core/rewards.js"
import{err as r,modal as n}from"../core/ui.js"
import{parseCount as i}from"../core/util.js"
import{DEFAULT_RANKS as a}from"../eco/ranks.js"
import{MAX_IDS as s,MAX_TARGET as d,OBJECTIVES as l,PERIODS as m,PERIOD_LABEL as u,goalText as p,parseIds as c,parseRanks as y}from"./defs.js"
export const ADMIN_ICONS={add:"textures/ui/color_plus",edit:"textures/items/book_writable",rewards:"textures/items/cake",delete:"textures/ui/trash_default",settings:"textures/ui/settings_glyph_color_2x",restore:"textures/ui/refresh",quests:"textures/ui/icon_book_writable",achievements:"textures/ui/permissions_op_crown",codes:"textures/items/name_tag",timer:"textures/ui/timer"}
export function adminOnly(e,o){return()=>t(e)?o():void 0}function f(e){return"earn"===e?"Amount of money (1500, 10k, 2.5m)":"playtime"===e?"Minutes of play time (60 = one hour)":`How many ${l[e].unit}`}const b={block:["Only these blocks (ids, comma separated; empty = any block)","oak_log, birch_log"],item:["Only these foods/drinks (item ids, comma separated; empty = any)","golden_apple, cooked_beef"],mob:["Only these mobs (ids, comma separated; empty = any mob)","zombie, skeleton"]}
export async function detailsForm(o,{title:p,type:k,def:h,quest:g}){const v=l[k].filter,x=b[v],_=await n(o,{title:p,fields:[{key:"name",type:"text",label:"Name",value:h?.name??"",placeholder:g?"Gen Grinder":"Rookie Miner"},{key:"target",type:"text",label:f(k),value:h?String(h.target):"",placeholder:"500"},g&&{key:"period",type:"dropdown",label:"How often",options:m.map(e=>u[e]),value:Math.max(0,m.indexOf(h?.period??"daily"))},x&&{key:"ids",type:"text",label:x[0],value:(h?.ids??[]).join(", "),placeholder:x[1]},("block"===v||"item"===v)&&{key:"hand",type:"toggle",label:"Also add the one I am holding",value:!1},g&&{key:"ranks",type:"text",label:`Only for these ranks (rank ids, comma separated; empty = everyone). Ids: ${a.map(e=>e.id).join(", ")}`,value:(h?.ranks??[]).join(", ")},{key:"enabled",type:"toggle",label:"Enabled",value:!h||!1!==h.enabled}]})
if(!_||!t(o))return
if(!_.name)return void r(o,"Give it a name.")
const w=i(_.target)
if(!Number.isFinite(w)||w<1||w>d)return void r(o,`"${_.target}" is not a target - use a whole number from 1.`)
let j=[]
if(v){const t=c(_.ids,v)
if(t.bad.length)return void r(o,`Not a known ${v} id: ${t.bad.join(", ")}`)
if(j=t.ids,_.hand){const t=function(t,o){const r=t.getComponent("minecraft:inventory")?.container?.getItem(t.selectedSlotIndex)
if(r)return"block"===o?e.get(r.typeId)?r.typeId:void 0:r.typeId}(o,v)
if(!t)return void r(o,"block"===v?"What you are holding is not a block.":"You are not holding anything.")
j.includes(t)||j.push(t)}if(j.length>s)return void r(o,`At most ${s} ids.`)}return{name:_.name,target:w,period:g?m[_.period]??"daily":void 0,ids:j,ranks:g?y(_.ranks):[],enabled:!!_.enabled}}export function summaryOf(e,t){const r=[`§7Objective: §f${p(e)}`]
return t&&(r.push(`§7How often: §f${u[e.period]??e.period}`),r.push(`§7Ranks: §f${e.ranks?.length?e.ranks.join(", "):"everyone"}`)),r.push("§7Status: "+(!1===e.enabled?"§cdisabled":"§aenabled")),r.push(`§7Rewards: ${e.rewards?.length?o(e.rewards):"§cnone yet - add some"}`),r.join("\n")}