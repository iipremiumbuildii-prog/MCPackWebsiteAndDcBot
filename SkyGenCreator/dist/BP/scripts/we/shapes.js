function t(t,o,e,n,r,i){const l=t/(n+.5),x=o/(r+.5),f=e/(i+.5)
return l*l+x*x+f*f<=1}export function*spherePoints(o,e,n,r,i){for(let l=-e;l<=e;l++)for(let x=-n;x<=n;x++)for(let f=-r;f<=r;f++)if(t(l,x,f,e,n,r)){if(i&&t(l+1,x,f,e,n,r)&&t(l-1,x,f,e,n,r)&&t(l,x+1,f,e,n,r)&&t(l,x-1,f,e,n,r)&&t(l,x,f+1,e,n,r)&&t(l,x,f-1,e,n,r))continue
yield{x:o.x+l,y:o.y+x,z:o.z+f}}}export function sphereCount(t,o,e,n){const r=4/3*Math.PI*(t+.5)*(o+.5)*(e+.5)
if(!n)return Math.ceil(r)
const i=4/3*Math.PI*Math.max(0,t-.5)*Math.max(0,o-.5)*Math.max(0,e-.5)
return Math.ceil(Math.max(r-i,1))}function o(t,o,e){const n=t/(e+.5),r=o/(e+.5)
return n*n+r*r<=1}export function*cylPoints(t,e,n,r){const i=Math.abs(n)||1,l=n<0?-1:1
for(let n=0;n<i;n++){const x=t.y+n*l
for(let l=-e;l<=e;l++)for(let f=-e;f<=e;f++)if(o(l,f,e)){if(r&&o(l+1,f,e)&&o(l-1,f,e)&&o(l,f+1,e)&&o(l,f-1,e)&&0!==n&&n!==i-1)continue
yield{x:t.x+l,y:x,z:t.z+f}}}}export function cylCount(t,o,e){const n=Math.abs(o)||1,r=Math.PI*(t+.5)*(t+.5)
if(!e)return Math.ceil(r*n)
const i=2*Math.PI*(t+.5)
return Math.ceil(i*n+2*r)}export function*pyramidPoints(t,o,e){for(let n=0;n<o;n++){const r=o-1-n,i=t.y+n
for(let o=-r;o<=r;o++)for(let l=-r;l<=r;l++)e&&n>0&&Math.abs(o)!==r&&Math.abs(l)!==r||(yield{x:t.x+o,y:i,z:t.z+l})}}export function pyramidCount(t,o){let e=0
for(let n=0;n<t;n++){const r=2*(t-1-n)+1
e+=o&&n>0?Math.max(1,4*r-4):r*r}return e}export function*discPoints(t,e){for(let n=-e;n<=e;n++)for(let r=-e;r<=e;r++)o(n,r,e)&&(yield{x:t.x+n,y:t.y,z:t.z+r})}export function discCount(t){return Math.ceil(Math.PI*(t+.5)*(t+.5))}export function*linePoints(t,o){let e=t.x,n=t.y,r=t.z
const i=Math.abs(o.x-e),l=Math.abs(o.y-n),x=Math.abs(o.z-r),f=o.x>e?1:-1,y=o.y>n?1:-1,c=o.z>r?1:-1
if(i>=l&&i>=x){let t=2*l-i,o=2*x-i
for(let a=0;a<=i;a++)yield{x:e,y:n,z:r},t>=0&&(n+=y,t-=2*i),o>=0&&(r+=c,o-=2*i),t+=2*l,o+=2*x,e+=f}else if(l>=i&&l>=x){let t=2*i-l,o=2*x-l
for(let a=0;a<=l;a++)yield{x:e,y:n,z:r},t>=0&&(e+=f,t-=2*l),o>=0&&(r+=c,o-=2*l),t+=2*i,o+=2*x,n+=y}else{let t=2*i-x,o=2*l-x
for(let a=0;a<=x;a++)yield{x:e,y:n,z:r},t>=0&&(e+=f,t-=2*x),o>=0&&(n+=y,o-=2*x),t+=2*i,o+=2*l,r+=c}}export function*cuboidPoints(t,o){for(let e=t.x;e<=o.x;e++)for(let n=t.y;n<=o.y;n++)for(let r=t.z;r<=o.z;r++)yield{x:e,y:n,z:r}}export function*shellPoints(t,o,e){for(let n=t.x;n<=o.x;n++)for(let r=t.y;r<=o.y;r++)for(let i=t.z;i<=o.z;i++){const l=n===t.x||n===o.x||i===t.z||i===o.z,x=r===t.y||r===o.y;(l||e&&x)&&(yield{x:n,y:r,z:i})}}export function boundsOfPoints(t){let o,e
for(const n of t)o?(n.x<o.x&&(o.x=n.x),n.y<o.y&&(o.y=n.y),n.z<o.z&&(o.z=n.z),n.x>e.x&&(e.x=n.x),n.y>e.y&&(e.y=n.y),n.z>e.z&&(e.z=n.z)):(o={...n},e={...n})
return o?{min:o,max:e}:void 0}