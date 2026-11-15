const t={" ":5,"!":2,'"':4,"'":3,"(":5,")":5,"*":5,",":2,".":2,":":2,";":2,"<":5,">":5,"@":7,I:4,"[":4,"]":4,"`":3,i:2,l:4,t:4,"{":5,"|":2,"}":5,"~":7}
export function textPx(e){const n=[...String(e??"")]
let o=0,r=!1
for(let e=0;e<n.length;e++){if("§"===n[e]&&e+1<n.length){const t=n[++e].toLowerCase()
"l"===t?r=!0:("r"===t||/^[0-9a-f]$/.test(t))&&(r=!1)
continue}o+=(t[n[e]]??6)+(r?1:0)}return o}