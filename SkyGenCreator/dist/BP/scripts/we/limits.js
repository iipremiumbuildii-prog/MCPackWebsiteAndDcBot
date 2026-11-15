import{requireAdmin as e}from"../core/perm.js"
import{setSetting as t,settings as i}from"../core/settings.js"
import{err as r,modal as o,ok as s}from"../core/ui.js"
import{parseCount as l}from"../core/util.js"
export async function openLimits(c,n){if(!e(c))return
const a=i(),k=await o(c,{title:"WorldEdit Limits",fields:[{key:"weMaxBlocks",type:"text",label:"Largest edit in blocks (e.g. 2m)",value:String(a.weMaxBlocks)},{key:"weBlocksPerTick",type:"text",label:"Blocks changed per tick\n§7Lower this if big edits lag the server.",value:String(a.weBlocksPerTick)},{key:"weHistorySize",type:"slider",label:"Undo steps kept per builder",min:1,max:50,value:a.weHistorySize},{key:"weSelectionParticles",type:"toggle",label:"Show the selection outline",value:a.weSelectionParticles}]})
if(!k)return n()
if(!e(c))return
const m={}
for(const e of["weMaxBlocks","weBlocksPerTick"]){const t=l(k[e])
if(!Number.isFinite(t)||t<1)return r(c,`"${k[e]}" is not a valid number for ${e}.`)
m[e]=t}for(const[e,i]of Object.entries(m))t(e,i)
return t("weHistorySize",k.weHistorySize),t("weSelectionParticles",k.weSelectionParticles),s(c,"Limits saved."),n()}