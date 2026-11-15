let t
export function setExemptHook(o){t="function"==typeof o?o:void 0}export function acExempt(o,e="move",c=40){try{t?.(o,e,c)}catch{}}