const e=[]
export function registerModule(t){return e.push(t),t}export function getModules(){return e}export function getModule(t){return e.find(e=>e.id===t)}