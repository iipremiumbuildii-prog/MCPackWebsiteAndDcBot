import{world as o}from"@minecraft/server"
import{command as r}from"../core/cmd.js"
import{every as e,safe as i}from"../core/events.js"
import{registerModule as s}from"../core/modules.js"
import{addResetPart as t}from"../core/reset.js"
import{flow as n}from"../core/ui.js"
import"./actions.js"
import{initBridge as d,onConnect as a}from"./bridge.js"
import{redeemCode as c,reportRedeem as m}from"./codes.js"
import{dailySoon as p,forgetDaily as l,sweepDaily as f}from"./daily.js"
import{cancelPendingFor as y,deliverSoon as u,sweepPending as j}from"./deliver.js"
import{scheduleDonorAutoInstall as k}from"./donor_presets.js"
import{initInvsee as g}from"./invsee.js"
import{dropLink as v,expireRequests as D,refreshLinkName as b,requestLink as w}from"./links.js"
import{openDiscordAdmin as X,showStatus as _,statusLines as h}from"./menu_admin.js"
import{CODE_BUTTONS as x,openRedeemScreen as S}from"./menu_codes.js"
import{openLinkScreen as L}from"./menu_player.js"
import{announcePackages as E}from"./packages.js"
import{plain as G}from"./protocol.js"
import{announceJoin as M,sendStatus as C,syncBans as O,watchChat as R,watchLeaves as $,watchMutes as q}from"./relay.js"
function z(o){if(!o.initialSpawn)return
const r=o.player
b(r),M(r),u(r),p(r)}s({id:"discord",init:function(){d(),o.afterEvents.playerSpawn.subscribe(i("discord.spawn",z)),$(),R(),q(),g(),a(()=>E()),k(),O(!1),e(20,"discord.links",D),e(100,"discord.bans",()=>O(!0)),e(100,"discord.deliver",j),e(100,"discord.daily",f),e(600,"discord.status",C)},playerMenu:[{text:"Link Discord\n§8connect your account",icon:"textures/ui/chat_send",group:"economy",open:(o,r)=>L(o,r)},{text:x.player,icon:"textures/items/paper",group:"economy",open:(o,r)=>S(o,r)}],adminMenu:{id:"discord",text:"Discord Link\n§8bot, packages, links",icon:"textures/ui/chat_send",category:"server",open:(o,r)=>X(o,r)}}),r({name:"link",description:"Link your account to Discord: /link CODE (get the code with /connect on Discord)",params:[{name:"code",type:"string",optional:!0}]},(o,r)=>{r?w(o.player,r):n(o.player,o=>L(o,void 0))}),r({name:"claimcode",description:"Redeem a code the staff made for you on Discord: /claimcode SG-XXXX-XXXX",params:[{name:"code",type:"string",optional:!0}]},(o,r)=>r?m(o.player,c(o.player,r)):n(o.player,o=>S(o,void 0))),r({name:"discord",description:"Discord bot status (admins)",permission:"admin",console:!0},o=>{if(o.player)return _(o.player)
for(const o of h())console.warn(`[SkyGen] ${G(o)}`)}),t({id:"discord",label:"Discord link and waiting deliveries",on:!1,order:95,world:o=>{v(o.id,"reset"),y(o.id,o.name,"the player was reset")}}),t({id:"discord_daily",label:"Daily Discord key (today's claim)",order:96,player:o=>l(o)})
