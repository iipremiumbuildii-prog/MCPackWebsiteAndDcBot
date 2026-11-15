import{Store as e}from"../core/db.js"
export const DISCORD_DEFAULTS={chatToDiscord:!0,chatToGame:!0,joinLeave:!0,banLog:!0,console:!0,deliveryMsg:"§b[Discord]§r §7You received §f{what}§7.",dailyKey:!0,dailyCrate:"",dailyKeys:1}
const o=new e("discord_settings",()=>({}))
export function dset(){return{...DISCORD_DEFAULTS,...o.data}}export function setDset(e,t){if(!(e in DISCORD_DEFAULTS))throw new Error(`unknown Discord setting "${e}"`)
o.data[e]=t,o.save()}