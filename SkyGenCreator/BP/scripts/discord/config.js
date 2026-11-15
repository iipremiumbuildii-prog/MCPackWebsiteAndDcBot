// discord/config.js - the Discord Link settings (Admin > Server & Setup > Discord Link > Settings).
// Kept in their own Store so core/settings.js stays untouched; stored values are merged over these
// defaults, so a new key reaches old worlds by itself.
import { Store } from "../core/db.js";

export const DISCORD_DEFAULTS = {
    chatToDiscord: true, // in-game chat is posted in the bot's chat-bridge channel
    chatToGame: true, // messages from that channel are shown in game
    joinLeave: true, // joins and leaves are posted on Discord
    banLog: true, // bans and unbans made in game are posted in the bot's log channel
    console: true, // Discord admins may run commands as the server (the bot's /console)
    // What a player sees when something from Discord reaches them. {what} = what they got.
    deliveryMsg: "§b[Discord]§r §7You received §f{what}§7.",
    // daily.js: linked players get crate keys once a day (server's local date)
    dailyKey: true,
    dailyCrate: "", // a crate id; "" (or a deleted crate) = a crate named "...daily...", else the first crate
    dailyKeys: 1, // 1-10
};

const store = new Store("discord_settings", () => ({}));

export function dset() {
    return { ...DISCORD_DEFAULTS, ...store.data };
}

export function setDset(key, value) {
    if (!(key in DISCORD_DEFAULTS)) throw new Error(`unknown Discord setting "${key}"`);
    store.data[key] = value;
    store.save();
}
