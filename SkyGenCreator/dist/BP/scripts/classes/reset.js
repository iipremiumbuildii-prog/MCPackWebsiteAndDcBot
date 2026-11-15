import{setPlayerData as s}from"../core/db.js"
import{addResetPart as e}from"../core/reset.js"
import{wipeClasses as r}from"./state.js"
export const SHRINE_FINDS_KEY="clsShrines"
e({id:"classes",label:"Class & class progress",player:e=>{r(e),s(e,"clsShrines",void 0)}}),e({id:"classtags",label:"Paid class unlocks (classes: tags)",on:!1,player:s=>{for(const e of s.getTags())e.startsWith("classes:")&&s.removeTag(e)}})
