import{CommandPermissionLevel as e,CustomCommandParamType as n,CustomCommandSource as t,CustomCommandStatus as o,system as r}from"@minecraft/server"
import{hasPermission as a}from"./perm.js"
import{err as s,PREFIX as i}from"./ui.js"
export const NAMESPACE="sg"
const m={string:n.String,int:n.Integer,float:n.Float,bool:n.Boolean,block:n.BlockType,item:n.ItemType,player:n.PlayerSelector,location:n.Location,enum:n.Enum},c=[]
export function command(e,n){c.push({def:e,handler:n})}export function listCommands(){return c.map(e=>e.def)}const u=[]
export function onCommandRun(e){u.push(e)}let l
export function setCommandGate(e){l=e}export function usageOf(e){const n=c.find(n=>n.def.name===e)
return n?function(e){const n=(e.params??[]).map(e=>{const n="enum"===e.type?e.values.join("|"):`${e.name}: ${e.type}`
return e.optional?`[${n}]`:`<${n}>`})
return`/${e.name} ${n.join(" ")}`.trim()}(n.def):`/${e}`}function p(e,n){return"enum"===n.type?{name:`sg:${e.name}_${n.name}`,type:m.enum}:{name:n.name,type:m[n.type]??m.string}}const f=new Set([t.Server,t.Block])
function y(e,n,t){const{def:m,handler:c}=e,p=n.sourceEntity,y="minecraft:player"===p?.typeId?p:void 0
if(!y&&!m.console)return{status:o.Failure,message:`/${m.name} must be run by a player.`}
if(y&&!a(y,m.permission??"any"))return{status:o.Failure,message:"You do not have permission to use this command."}
const $=y&&l?l(m,y,n,t):void 0
if($)return{status:o.Failure,message:$}
if(!y&&!function(e,n){return"any"===(e.permission??"any")||f.has(n?.sourceType)}(m,n))return console.warn(`[SkyGen] blocked /${m.name} from an untrusted origin (${n?.sourceType})`),{status:o.Failure,message:`/${m.name} cannot be run from there.`}
const g={player:y,origin:n,reply:e=>y?.sendMessage(`${i}§7${e}`),fail:e=>y?s(y,e):console.warn(`[SkyGen] /${m.name}: ${e}`)}
return r.run(()=>{for(const e of u)try{e({name:m.name,player:y,origin:n,args:t})}catch(e){console.warn(`[SkyGen] command listener threw on /${m.name}: ${e}`)}try{const e=c(g,...t)
e&&"function"==typeof e.catch&&e.catch(e=>d(g,m,e))}catch(e){d(g,m,e)}}),{status:o.Success}}function d(e,n,t){console.warn(`[SkyGen] /${n.name} failed: ${t}\n${t?.stack??""}`),e.fail(`/${n.name} failed: ${t?.message??t}`)}let $=!1
export function registerAll(n){if(!$){$=!0
for(const t of c){const{def:o}=t
try{const r=o.params??[]
for(const e of r)"enum"===e.type&&n.registerEnum(`sg:${o.name}_${e.name}`,e.values)
n.registerCommand({name:`sg:${o.name}`,description:o.description,permissionLevel:"any"===(o.permission??"any")?e.Any:e.GameDirectors,cheatsRequired:!1,mandatoryParameters:r.filter(e=>!e.optional).map(e=>p(o,e)),optionalParameters:r.filter(e=>e.optional).map(e=>p(o,e))},(e,...n)=>y(t,e,n))}catch(e){console.warn(`[SkyGen] could not register /${o.name}: ${e}`)}}}}