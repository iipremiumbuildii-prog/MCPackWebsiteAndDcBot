export const COLORS=[{key:"black",name:"Black (boss fog)",short:"Black",rgb:[6,6,8]},{key:"original",name:"Smoke grey",short:"Grey",rgb:[104,104,108]},{key:"white",name:"White",short:"White",rgb:[220,220,226]},{key:"red",name:"Red",short:"Red",rgb:[168,22,22]},{key:"dark_red",name:"Dark red",short:"Dark red",rgb:[86,6,10]},{key:"orange",name:"Orange",short:"Orange",rgb:[206,96,20]},{key:"yellow",name:"Yellow",short:"Yellow",rgb:[204,172,32]},{key:"green",name:"Green",short:"Green",rgb:[34,128,44]},{key:"cyan",name:"Cyan",short:"Cyan",rgb:[22,136,156]},{key:"blue",name:"Blue",short:"Blue",rgb:[40,50,150]},{key:"purple",name:"Purple",short:"Purple",rgb:[110,40,180]},{key:"pink",name:"Pink",short:"Pink",rgb:[200,84,150]}]
export const TINT=.75
export function colorByRgb(e){return COLORS.find(r=>r.rgb.every((r,n)=>r===e[n]))}export const DEFAULT_COLOR="black"
export const MIN_RADIUS=4
export const MAX_RADIUS=64
export const DEFAULT_RADIUS=16
export const MAX_DOMES=16
export function colorOf(e){return COLORS.find(r=>r.key===e)??COLORS.find(e=>"black"===e.key)}export function colorIndex(e){const r=COLORS.findIndex(r=>r.key===e)
return r<0?0:r}export function clampRadius(e){const r=Math.round(Number(e))
return Number.isFinite(r)?Math.min(64,Math.max(4,r)):16}