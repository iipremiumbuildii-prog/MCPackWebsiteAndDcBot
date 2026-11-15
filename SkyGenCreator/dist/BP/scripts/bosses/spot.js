export const SPAWN_AHEAD=[3,2,1]
export const HOVER_GROUND=6
const t={ground:[0,1,-1],hover:[0,1,2]},r=/^minecraft:(short_grass|tall_grass|fern|large_fern|short_dry_grass|tall_dry_grass|deadbush|bush|firefly_bush|snow_layer|leaf_litter|pink_petals|wildflowers|[a-z_]*carpet|[a-z_]*sapling|dandelion|poppy|blue_orchid|allium|azure_bluet|[a-z_]+_tulip|oxeye_daisy|cornflower|lily_of_the_valley|torchflower|sunflower|lilac|rose_bush|peony|red_mushroom|brown_mushroom|torch|soul_torch|vine|glow_lichen|seagrass|tall_seagrass)$/
export function blockAt(t,r){try{return t.getBlock(r)}catch{return}}function o(t){try{return r.test(t.typeId)}catch{return!1}}export function isOpen(t){return!!t&&(t.isAir||t.isLiquid&&!function(t){try{return/lava$/.test(t.typeId)}catch{return!1}}(t)||o(t))}export function isGround(t){return!(!t||t.isAir||t.isLiquid||o(t))}function n(t,r,o,n,e){for(let s=0;s<n;s++)for(let i=0;i<n;i++)if(!isGround(blockAt(t,{x:r+s,y:e-1,z:o+i})))return!1
return!0}function e(t,r,o,n,e,s){for(let i=0;i<n;i++)for(let u=0;u<n;u++)for(let n=1;n<=s;n++){const s=blockAt(t,{x:r+i,y:e-n,z:o+u})
if(s&&!s.isAir)return!0}return!1}export function footprint(t,r,o,n){const e=(t,r)=>{const e=Math.round(r*o),s=Math.floor(t)
return e>0?s+e:e<0?s+e-(n-1):Math.round(t-n/2)}
return[e(t.x,r.dx),e(t.z,r.dz)]}export function spawnSpot(r,o=2,s=1,i="sealed"){const u=!0===i?"ground":"hover"===i||"ground"===i?i:"sealed",f=r.location,l=r.dimension,c=Math.floor(f.y+.001),a=Math.max(1,Math.floor(s)),d=function(t){const r=t.getViewDirection?.()??{x:0,y:0,z:1},o=Math.hypot(r.x,r.z),n=o>1e-6?r.x/o:0,e=o>1e-6?r.z/o:1
return[{dx:n,dz:e},{dx:-e,dz:n},{dx:e,dz:-n},{dx:-n,dz:-e}]}(r),h=(t,r,n)=>{const[e,s]=footprint(f,t,r,a)
if(!function(t,r,o,n){const e=.3
return t.x+e>r&&t.x-e<r+n&&t.z+e>o&&t.z-e<o+n}(f,e,s,a)&&function(t,r,o,n,e,s){for(let i=0;i<n;i++)for(let u=0;u<n;u++)for(let n=0;n<s;n++)if(!isOpen(blockAt(t,{x:r+i,y:e+n,z:o+u})))return!1
return!0}(l,e,s,a,n,o)&&function(t,r,o,n,e){const s=Math.floor(r.x),i=Math.floor(r.z)
for(let r=1;r<n;r++){const n=s+Math.round(o.dx*r),u=i+Math.round(o.dz*r)
if(n!==s||u!==i)for(let r=0;r<2;r++)if(!isOpen(blockAt(t,{x:n,y:e+r,z:u})))return!1}return!0}(l,f,t,r,n))return[e,s]}
if("sealed"===u){for(const t of SPAWN_AHEAD){const r=h(d[0],t,c)
if(r)return{x:r[0]+a/2,y:c,z:r[1]+a/2}}return{x:f.x,y:f.y,z:f.z}}for(const r of d)for(const o of t[u]){const t=c+o
for(const o of SPAWN_AHEAD){const s=h(r,o,t)
if(!s)continue
const[i,f]=s
if("ground"===u?n(l,i,f,a,t):e(l,i,f,a,t,6))return{x:i+a/2,y:t,z:f+a/2}}}}