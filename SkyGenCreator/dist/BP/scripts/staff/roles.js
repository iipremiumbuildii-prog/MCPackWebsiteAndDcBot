import{PlayerPermissionLevel as e,world as a}from"@minecraft/server"
import{isAdmin as n,isBuilder as o,requireAdmin as r}from"../core/perm.js"
import{setSetting as t,settings as i}from"../core/settings.js"
import{adminAct as d,isStaff as s,opt as m,STAFF_PREFIX as g}from"./config.js"
import{err as l,info as u,menu as p,modal as T,ok as c}from"../core/ui.js"
import{addLog as f}from"./logs.js"
export function roleLine(e){const a=i()
if(n(e))return e.hasTag(a.adminTag)?"§cadmin":"§cadmin §7(operator)"
const r=[]
return s(e)&&r.push("§6moderator"),o(e)&&r.push("§bbuilder"),r.length?r.join(" §7· "):"§7player"}export function openRoles(e,n){if(!r(e))return
const o=()=>openRoles(e,n),s=a.getAllPlayers().sort((e,a)=>e.name.localeCompare(a.name))
return p(e,{title:"Staff Roles",body:`§7Admin = the whole admin panel. Moderator = the Staff Menu (/staff). Builder = WorldEdit.\n§7Operators are admins: §f${i().opsAreAdmins?"yes":"no"}§7. Tap a player to change their roles.`,buttons:[{text:"Role Settings\n§8tags, operators",icon:"textures/ui/settings_glyph_color_2x",run:d(e,()=>async function(e,a){const n=i(),o=await T(e,{title:"Role Settings",fields:[{key:"opsAreAdmins",type:"toggle",label:"Operators are SkyGen admins",value:n.opsAreAdmins},{key:"adminTag",type:"text",label:"Admin tag",value:n.adminTag},{key:"builderTag",type:"text",label:"Builder tag (WorldEdit access)",value:n.builderTag},{key:"modTag",type:"text",label:"Moderator tag (players with it are staff)\n§7Admins are always staff. Renaming a tag does not hand the new one to anyone.",value:String(m("modTag"))}]})
return o?r(e)?o.adminTag&&o.builderTag&&o.modTag?(o.adminTag!==n.adminTag&&e.hasTag(n.adminTag)&&e.addTag(o.adminTag),o.opsAreAdmins||!n.opsAreAdmins||e.hasTag(o.adminTag)||(e.addTag(o.adminTag),u(e,`You were an admin through operator, so you have been given the §f${o.adminTag}§7 tag to keep your access.`)),o.opsAreAdmins!==n.opsAreAdmins&&t("opsAreAdmins",!!o.opsAreAdmins),o.adminTag!==n.adminTag&&t("adminTag",o.adminTag),o.builderTag!==n.builderTag&&t("builderTag",o.builderTag),o.modTag!==String(m("modTag"))&&t("modTag",o.modTag),f("mod",e.name,"changed the role settings"),c(e,"Role settings saved."),a()):(l(e,"Tags cannot be empty. Nothing was saved."),a()):void 0:a()}(e,o))},...s.map(a=>({text:`${a.name}\n${roleLine(a)}`,run:d(e,()=>openRoleMember(e,a,o))}))],back:n})}export function openRoleMember(a,n,o){if(!r(a))return
if(!n?.isValid)return o?.()
const t=i(),s=()=>openRoleMember(a,n,o),u=(e,r)=>({text:n.hasTag(e)?`§cRemove ${r}`:`§aMake ${r}`,run:d(a,()=>{if(!n.isValid)return o?.()
const t=n.hasTag(e)
return t&&"admin"===r&&n.id===a.id?(l(a,"You cannot take your own admin tag away here."),s()):(t?n.removeTag(e):n.addTag(e),f("mod",a.name,t?`removed the ${r} role from ${n.name}`:`made ${n.name} ${"admin"===r?"an":"a"} ${r}`),n.id!==a.id&&n.sendMessage(`${g}${t?`§7You are no longer ${"admin"===r?"an":"a"} ${r}.`:`§aYou are now ${"admin"===r?"an":"a"} ${r}.`}`),c(a,`${n.name}: ${r} ${t?"removed":"granted"}.`),s())})})
return p(a,{title:n.name,body:`§7Now: ${roleLine(n)}`+(n.playerPermissionLevel===e.Operator&&t.opsAreAdmins?"\n§7An operator is an admin without the tag.":""),buttons:[u(t.builderTag,"builder"),u(String(m("modTag")),"moderator"),u(t.adminTag,"admin")],back:o})}