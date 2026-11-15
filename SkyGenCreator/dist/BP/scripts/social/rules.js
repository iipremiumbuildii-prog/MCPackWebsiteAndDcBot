import{world as e}from"@minecraft/server"
import{Store as t,getPlayerData as n,setPlayerData as s}from"../core/db.js"
import{safe as r}from"../core/events.js"
import{clip as o,err as l,flow as i,menu as u,modal as a,ok as c}from"../core/ui.js"
import{isAdmin as p}from"../core/perm.js"
import{afterJoinCutscene as d}from"../cinema/play.js"
const f=["No hacking, cheating or exploiting bugs.","No griefing or stealing from other players.","No spamming chat or advertising other servers.","Respect staff decisions - appeals go to an admin, not public chat.","Be kind. Harassment and hate speech are not tolerated."],x=new t("social_rules",()=>({title:"Server Rules",lines:[...f],showOnFirstJoin:!0}))
export function rulesData(){return x.data}export function saveRules(){x.save()}export function rulesBody(){const e=rulesData()
return e.lines.length?e.lines.map((e,t)=>`§f${t+1}. §7${e}`).join("\n"):"§7No rules have been set."}export function hasAcceptedRules(e){return n(e,"rulesAccepted",!1)}export function acceptRules(e){s(e,"rulesAccepted",!0)}export function forgetRulesAccepted(e){s(e,"rulesAccepted",void 0)}export function openRules(e,t){return u(e,{title:rulesData().title,body:rulesBody(),buttons:[],back:t})}export const rulesPlayerMenu={text:"Rules",icon:"textures/items/book_writable",group:"server",open:openRules}
export function promptRulesIfNeeded(e){rulesData().showOnFirstJoin&&!hasAcceptedRules(e)&&i(e,async e=>{await u(e,{title:rulesData().title,body:rulesBody(),buttons:[{text:"§aI agree",run:()=>acceptRules(e)}]})})}function R(e,t,n,s){const r=rulesData().lines,o=t+n
return o<0||o>=r.length||([r[t],r[o]]=[r[o],r[t]],saveRules()),s()}e.afterEvents.playerSpawn.subscribe(r("social.rules.firstjoin",e=>{e.initialSpawn&&d(e.player,promptRulesIfNeeded)}))
export function openRulesAdmin(e,t){if(!p(e))return l(e,"Admins only.")
const n=rulesData(),s=()=>openRulesAdmin(e,t)
return u(e,{title:"Rules",body:rulesBody(),buttons:[{text:"Edit Title",run:()=>async function(e,t){const n=await a(e,{title:"Rules Title",fields:[{key:"title",type:"text",label:"Title",value:rulesData().title}]})
return n?.title?(rulesData().title=n.title,saveRules(),t()):t()}(e,s)},{text:"Show on first join: "+(n.showOnFirstJoin?"§aON":"§cOFF"),run:()=>(n.showOnFirstJoin=!n.showOnFirstJoin,saveRules(),s())},{text:"§a+ Add Rule",run:()=>async function(e,t){const n=await a(e,{title:"Add Rule",fields:[{key:"text",type:"text",label:"Rule text",placeholder:"No griefing"}]})
return n?.text?(rulesData().lines.push(n.text),saveRules(),c(e,"Rule added."),t()):t()}(e,s)},...n.lines.map((t,n)=>({text:o(`${n+1}. ${t}`),run:()=>u(e,{title:`Rule ${n+1}`,buttons:[{text:"Edit",run:()=>async function(e,t,n){const s=rulesData(),r=await a(e,{title:"Edit Rule",fields:[{key:"text",type:"text",label:"Rule text",value:s.lines[t]}]})
return r?r.text?(s.lines[t]=r.text,saveRules(),c(e,"Rule saved."),n()):(l(e,"Rule text cannot be empty."),n()):n()}(e,n,s)},{text:"Move Up",run:()=>R(0,n,-1,s)},{text:"Move Down",run:()=>R(0,n,1,s)},{text:"§cDelete",run:()=>function(e,t,n){return rulesData().lines.splice(t,1),saveRules(),c(e,"Rule removed."),n()}(e,n,s)}],back:s})}))],back:t})}export const rulesAdminMenu={text:"Rules",icon:"textures/items/book_writable",open:openRulesAdmin}
