import{addResetPart as r}from"../core/reset.js"
import{clearVirtualKeys as e,takeAllPending as o}from"./store.js"
r({id:"crates",label:"Crate keys & unclaimed wins",world:r=>o(r.id),player:r=>e(r)})
