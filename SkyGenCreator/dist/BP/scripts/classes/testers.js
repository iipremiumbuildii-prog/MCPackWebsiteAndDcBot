let t=()=>!1,e=()=>{}
export function setTesters(r,s){t=r,e=s}export function isTester(e){try{return!!e&&!!t(e)}catch{return!1}}export function testerClassOf(t,r,s){const n=r?e(r):void 0
return n&&n!==s&&isTester(t)?n:void 0}