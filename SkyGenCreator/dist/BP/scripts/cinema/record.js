import{err as o,info as n,ok as e,sound as t}from"../core/ui.js"
import{suspendHud as i}from"../hud/hud.js"
import{createScene as s,currentScene as a,dimName as r,distance as d,focusFromView as c,nextSceneName as f,pointFromPlayer as m,save as p,setCurrentScene as u}from"./data.js"
export function actionBar(o,n){i(o,60),o.onScreenDisplay.setActionBar(n)}export function recordHere(e){let i=a(e)
if(i||(i=s(f(),e.dimension.id),u(e,i),n(e,`Started §f${i.name}§7. Every use of the Camera Wand adds a point; sneak + use opens its screen (settings, and "New players see it" to play it once for new players).`)),i.dim!==e.dimension.id)return void o(e,`§f${i.name}§c is in ${r(i.dim)}. Sneak + use the wand and start a new cutscene here.`)
const c=m(e,0===i.points.length)
i.points.push(c),p()
const l=i.points.length
return actionBar(e,1===l?`§aPoint 1 added§7 - ${i.name}`:`§aPoint ${l} added§7 - ${d(c.pos,i.points[l-2].pos).toFixed(1)} blocks from point ${l-1}`),t(e,"random.click",1.2),c}export function setFocusHere(n,t){if(t.dim!==n.dimension.id)return o(n,`§f${t.name}§c is in ${r(t.dim)} - set its focus from there.`),!1
const i=c(n)
return i?(t.options.focus=i,t.options.look="focus",p(),e(n,`§f${t.name}§a now always faces §f${Math.floor(i.x)}, ${Math.floor(i.y)}, ${Math.floor(i.z)}§a.`),!0):(o(n,"Nothing solid in view within 128 blocks - aim at a block and try again."),!1)}