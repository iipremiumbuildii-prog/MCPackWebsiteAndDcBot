import{PlayerPermissionLevel as n}from"@minecraft/server"
import{settings as r}from"./settings.js"
export function isAdmin(i){const e=r()
return i.hasTag(e.adminTag)||e.opsAreAdmins&&function(r){return r.playerPermissionLevel===n.Operator}(i)}export function isBuilder(n){return n.hasTag(r().builderTag)||isAdmin(n)}export function hasPermission(n,r){return"admin"===r?isAdmin(n):"builder"!==r||isBuilder(n)}export function requireAdmin(n){if(isAdmin(n))return!0
try{n.sendMessage("§8[§bSkyGen§8]§r §cThat is an admin action and you are not an admin.")}catch{}return!1}