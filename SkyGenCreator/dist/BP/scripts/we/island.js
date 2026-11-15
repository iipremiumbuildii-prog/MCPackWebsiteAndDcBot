import{clamp as e}from"../core/util.js"
import{resolveOr as t}from"./pattern.js"
export const ISLAND_STYLES=["classic","stone","desert","snow","nether","end","mushroom"]
const o={classic:{top:"grass_block|grass",sub:"dirt",bare:"coarse_dirt|dirt",stone:"stone",accent:"gravel",ores:["coal_ore","iron_ore"],tree:{log:"oak_log",leaves:"oak_leaves"}},stone:{top:"stone",sub:"cobblestone",bare:"andesite|cobblestone",stone:"stone",accent:"andesite|cobblestone",ores:["coal_ore","iron_ore"]},desert:{top:"sand",sub:"sand",bare:"sandstone",stone:"sandstone",accent:"smooth_sandstone|sandstone",ores:["gold_ore"]},snow:{top:"snow_block|snow",sub:"dirt",bare:"packed_ice",stone:"stone",accent:"packed_ice",ores:["coal_ore","iron_ore"],tree:{log:"spruce_log",leaves:"spruce_leaves"}},nether:{top:"netherrack",sub:"netherrack",bare:"magma|netherrack",stone:"netherrack",accent:"magma|netherrack",ores:["quartz_ore","glowstone"]},end:{top:"end_stone",sub:"end_stone",bare:"obsidian",stone:"end_stone",accent:"obsidian",ores:["purpur_block"]},mushroom:{top:"mycelium",sub:"dirt",bare:"podzol|dirt",stone:"stone",accent:"brown_mushroom_block",ores:["red_mushroom_block"]}}
function n(e){const[o,n]=String(e).split("|")
return t(o,n??"stone")}export function islandPalette(e){const t=o[e]??o.classic
return{top:n(t.top),sub:n(t.sub),bare:n(t.bare??t.sub),stone:n(t.stone),accent:n(t.accent),ores:t.ores.map(n),tree:t.tree?{log:n(t.tree.log),leaves:n(t.tree.leaves)}:void 0}}function r(e,t,o){let n=Math.imul(0|e,374761393)^Math.imul(0|t,668265263)^Math.imul(0|o,1274126177)
return n=Math.imul(n^n>>>13,1274126177),n^=n>>>16,(n>>>0)/4294967296}function s(e,t,o,n){let r=Math.imul(0|e,374761393)^Math.imul(0|t,1103515245)^Math.imul(0|o,668265263)
return r=Math.imul(r^(0|n),1274126177),r=Math.imul(r^r>>>15,2246822519),r^=r>>>13,(r>>>0)/4294967296}function a(e,t,o){return e+(t-e)*o}function l(e,t,o,n){const s=e*o,l=t*o,c=Math.floor(s),i=Math.floor(l),u=s-c,h=l-i,d=u*u*(3-2*u),b=h*h*(3-2*h),p=r(c,i,n),m=r(c+1,i,n),f=r(c,i+1,n),x=r(c+1,i+1,n)
return a(a(p,m,d),a(f,x,d),b)}function c(t,o,n,r,s=2){let a=0,c=1,i=0
for(let e=0;e<s;e++)a+=(l(t,o,n*(1<<e),r+7919*e)-.5)*c,i+=c,c*=.5
return e(a/i*2*1.9,-1,1)}export function planIsland(t,o,n){const s=e(Math.floor(o),2,128),a=Math.imul(0|t.x,73856093)^Math.imul(0|t.z,19349663)^Math.imul(0|t.y,83492791)|0,l=islandPalette(n),i=e(.16*s,1.5,6),u=2+.06*s,h=.63/s,d=2.5/s,b=1.25/s,p=2/s,m=e(3.4/s,.1,.4),f=[]
let x,M,z=0
const _=Math.ceil(1.3*s)+1
for(let o=-_;o<=_;o++)for(let n=-_;n<=_;n++){const r=Math.sqrt(o*o+n*n),l=t.x+o,_=t.z+n,k=s*(1+.18*c(l,_,h,a+11,2)+.08*c(l,_,d,a+37,2))
if(r>k)continue
const g=e(r/k,0,1),y=c(l,_,b,a+101,2)*i+c(l,_,2.7*b,a+211,1)*i*.3,w=(1-g*g)*s*.14,v=g>.72?-Math.pow((g-.72)/.28,1.6)*u:0,S=t.y+Math.round(y+w+v),B=Math.pow(Math.max(0,1-g*g),1),I=.86+.24*c(l,_,p,a+271,2),j=c(l,_,m,a+613,2),q=j>.45&&g<.8?Math.pow((j-.45)/.55,2)*s*.5:0,E=Math.max(g>.9?2:3,Math.round(B*s*1.3*I+q)),L=2+(c(l,_,.13,a+997,1)>.15?1:0)+(g<.35?1:0),P=g<.85&&c(l,_,.24,a+1553,2)>.7
f.push({x:l,z:_,top:S,depth:E,dirt:L,bare:P}),z+=E
const T=S-E+1
x?(l<x.x&&(x.x=l),_<x.z&&(x.z=_),T<x.y&&(x.y=T),l>M.x&&(M.x=l),_>M.z&&(M.z=_),S>M.y&&(M.y=S)):(x={x:l,y:T,z:_},M={x:l,y:S,z:_})}if(!f.length)throw new Error("That radius is too small to make an island.")
const k=function(e,t,o,n){if(!t.tree||o<6)return
const s=e.filter(e=>e.depth>.5*o),a=s.length?s:e,l=a[Math.floor(r(n,o,4242)*a.length)%a.length],c=4+Math.floor(2*r(l.x,l.z,n)),i=c+42+9+5
return{x:l.x,z:l.z,base:l.top+1,trunk:c,top:l.top+c+2,blocks:i}}(f,l,s,a)
return k&&(z+=k.blocks,k.top>M.y&&(M.y=k.top),x.x=Math.min(x.x,k.x-2),M.x=Math.max(M.x,k.x+2),x.z=Math.min(x.z,k.z-2),M.z=Math.max(M.z,k.z+2)),{columns:f,feature:k,min:x,max:M,count:z,palette:l,seed:a}}export function*buildIsland(e,t){const{palette:o,seed:n}=t
for(const r of t.columns){if(e.canceled)return
for(let t=0;t<r.depth;t++){const a=r.top-t
let l
if(0===t)l=r.bare?o.bare:o.top
else if(t<=r.dirt)l=o.sub
else{const e=s(r.x,a,r.z,n),c=t>r.depth-4
l=e<.014&&o.ores.length?o.ores[Math.floor(1e3*e)%o.ores.length]:e<(c?.22:.045)?o.accent:o.stone}e.setBlock({x:r.x,y:a,z:r.z},l),e.due()&&(yield)}}t.feature&&(yield*function*(e,t,o,n){if(e.canceled||!o.tree)return
const{log:r,leaves:a}=o.tree,l=t.base+t.trunk-1
for(let o=0;o<4;o++){const r=l-1+o,c=o<2?2:1
for(let l=-c;l<=c;l++)for(let i=-c;i<=c;i++){const u=Math.abs(l)===c&&Math.abs(i)===c;(!u||2!==c&&3!==o)&&(u&&s(l,o,i,n)<.4||(e.setBlock({x:t.x+l,y:r,z:t.z+i},a),e.due()&&(yield)))}}for(let o=0;o<t.trunk;o++)e.setBlock({x:t.x,y:t.base+o,z:t.z},r),e.due()&&(yield)}(e,t.feature,t.palette,n))}