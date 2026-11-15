// server/joinleave.js - join and leave messages: one text for a first-time player and another for
// a returning one, a farewell, a private MOTD for the player who just joined, an optional sound, and
// a list of commands the server runs once for every brand-new player (core/rewards.js).
//
// What a script CANNOT do: hide or reword vanilla's own "X joined the game" / "X left the game"
// lines. Stable @minecraft/server 2.1.0 has no chat or join-message API, so these messages are sent
// in addition to vanilla's.
import { system, world } from "@minecraft/server";
import { getPlayerData, setPlayerData, Store } from "../core/db.js";
import { isAdmin, requireAdmin } from "../core/perm.js";
import { runRewardCommand } from "../core/rewards.js";
import { getStat } from "../core/stats.js";
import { clip, confirm, err, info, menu, modal, ok, sound } from "../core/ui.js";
import { commas } from "../core/util.js";
import { fill, oneLine } from "./common.js";

export const JOIN_DEFAULTS = {
    enabled: true,
    first: "§e>> §f{player}§e joined {server}§e for the first time - welcome!",
    back: "§7>> Welcome back, §f{player}§7! §8(visit #{joins})",
    leave: "§8<< §7{player} left. §8({online} online)",
    motdOn: true,
    motd: ["§8--------------------", "§7Welcome to {server}§7, §f{player}§7!", "§7Open the menu with §f/menu§7.", "§8--------------------"],
    soundOn: false,
    sound: "random.levelup",
    commands: [], // first join only, run by the server with {player} = the new player's name
};
const MOTD_LINES = 5;
const MAX_COMMANDS = 10;
// The MOTD waits for the loading screen to clear, or the lines scroll past before they can be read.
const MOTD_DELAY = 40;
const COMMAND_DELAY = 20;

const store = new Store("server_join", () => ({}));

export function joinCfg() {
    return { ...JOIN_DEFAULTS, ...store.data };
}

function saveCfg(patch) {
    Object.assign(store.data, patch);
    store.save();
}

// A brand-new player has no "seen" flag AND at most this one join on record: a player who was on the
// server before this feature existed (joins > 1) is greeted as returning, not as a stranger.
export function isFirstJoin(player) {
    if (getPlayerData(player, "srvseen", false)) return false;
    return getStat(player, "joins") <= 1;
}

function greet(player) {
    const c = joinCfg();
    const first = isFirstJoin(player);
    setPlayerData(player, "srvseen", true);
    const values = { player: player.name, joins: commas(Math.max(1, getStat(player, "joins"))) };
    if (!c.enabled) return;
    const text = oneLine(first ? c.first : c.back, 400);
    if (text) world.sendMessage(fill(text, values));
    if (c.soundOn && c.sound) for (const p of world.getAllPlayers()) sound(p, c.sound);
    if (c.motdOn) {
        system.runTimeout(() => {
            if (!player.isValid) return;
            for (const line of c.motd ?? []) if (line) player.sendMessage(fill(line, values));
        }, MOTD_DELAY);
    }
    if (first && c.commands?.length) {
        system.runTimeout(() => {
            if (!player.isValid) return;
            for (const cmd of c.commands) runRewardCommand(player, cmd);
        }, COMMAND_DELAY);
    }
}

export function initJoinLeave() {
    // Subscribed from init(), i.e. after core/stats.js, so the "joins" counter already includes
    // this join when greet() reads it.
    world.afterEvents.playerSpawn.subscribe((ev) => {
        if (ev.initialSpawn) greet(ev.player);
    });
    world.afterEvents.playerLeave.subscribe((ev) => {
        const c = joinCfg();
        const text = oneLine(c.leave, 400);
        if (c.enabled && text) world.sendMessage(fill(text, { player: ev.playerName }));
    });
}

// ---------------------------------------------------------------------------------------------
// Admin editor
// ---------------------------------------------------------------------------------------------

async function editTexts(player, back) {
    const c = joinCfg();
    const res = await modal(player, {
        title: "Join & Leave Messages",
        fields: [
            { key: "enabled", type: "toggle", label: "Send join / leave messages", value: c.enabled },
            { key: "first", type: "text", label: "First join ({player} {joins} {online} {server}; empty = none)", value: c.first },
            { key: "back", type: "text", label: "Returning player", value: c.back },
            { key: "leave", type: "text", label: "Farewell ({player} {online})", value: c.leave },
            { key: "soundOn", type: "toggle", label: "Play a sound to everyone when someone joins", value: c.soundOn },
            { key: "sound", type: "text", label: "Sound id", placeholder: "random.levelup", value: c.sound },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    saveCfg({
        enabled: !!res.enabled,
        first: oneLine(res.first, 400),
        back: oneLine(res.back, 400),
        leave: oneLine(res.leave, 400),
        soundOn: !!res.soundOn,
        sound: oneLine(res.sound, 64) || JOIN_DEFAULTS.sound,
    });
    ok(player, "Join and leave messages saved.");
    return back();
}

async function editMotd(player, back) {
    const c = joinCfg();
    const fields = [{ key: "motdOn", type: "toggle", label: "Show the MOTD to each player who joins (only they see it)", value: c.motdOn }];
    for (let i = 0; i < MOTD_LINES; i++) {
        fields.push({ key: `l${i}`, type: "text", label: `Line ${i + 1} ({player} {online} {server}; empty = skipped)`, value: c.motd?.[i] ?? "" });
    }
    const res = await modal(player, { title: "Join MOTD", fields });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const motd = [];
    for (let i = 0; i < MOTD_LINES; i++) motd.push(oneLine(res[`l${i}`], 200));
    while (motd.length && !motd[motd.length - 1]) motd.pop();
    saveCfg({ motdOn: !!res.motdOn, motd });
    ok(player, "MOTD saved.");
    return back();
}

async function addCommand(player, back) {
    const res = await modal(player, {
        title: "Add First-Join Command",
        fields: [{ key: "cmd", type: "text", label: "Command run by the server ({player} = the new player)", placeholder: "give {player} bread 16" }],
    });
    if (!res || !res.cmd) return back();
    if (!requireAdmin(player)) return undefined;
    const list = [...(joinCfg().commands ?? [])];
    if (list.length >= MAX_COMMANDS) return err(player, `At most ${MAX_COMMANDS} commands.`);
    list.push(oneLine(res.cmd, 256).replace(/^\//, ""));
    saveCfg({ commands: list });
    ok(player, "Command added.");
    return back();
}

function openCommands(player, back) {
    const list = joinCfg().commands ?? [];
    const again = () => openCommands(player, back);
    return menu(player, {
        title: "First-Join Commands",
        body:
            "§7Run once by the server for every brand-new player, a second after they arrive. " +
            "§f{player}§7 becomes their quoted name. Tap a command to remove it.\n\n" +
            (list.length ? list.map((c, i) => `§f${i + 1}. §7/${c}`).join("\n") : "§8None yet."),
        buttons: [
            { text: "§a+ Add command", run: () => addCommand(player, again) },
            ...list.map((c, i) => ({
                text: clip(`§c- §f/${c}`), // the owner's command, as far as it fits
                run: async () => {
                    if (!(await confirm(player, "Remove command", `/${c}`, "Remove"))) return again();
                    if (!requireAdmin(player)) return undefined;
                    const next = [...(joinCfg().commands ?? [])];
                    next.splice(i, 1);
                    saveCfg({ commands: next });
                    return again();
                },
            })),
        ],
        back,
    });
}

function preview(player, back) {
    const c = joinCfg();
    const values = { player: player.name, joins: "7" };
    player.sendMessage("§8--- preview (only you see this) ---");
    if (c.first) player.sendMessage(fill(c.first, values));
    if (c.back) player.sendMessage(fill(c.back, values));
    if (c.leave) player.sendMessage(fill(c.leave, values));
    for (const line of c.motd ?? []) if (line) player.sendMessage(fill(line, values));
    return back();
}

export function openJoinAdmin(player, back) {
    if (!isAdmin(player)) return err(player, "Admins only.");
    const c = joinCfg();
    const again = () => openJoinAdmin(player, back);
    return menu(player, {
        title: "Join & Leave",
        body:
            `§7Messages: ${c.enabled ? "§aon" : "§coff"}§7 · MOTD: ${c.motdOn ? "§aon" : "§coff"}§7 · ` +
            `first-join commands: §f${c.commands?.length ?? 0}\n\n` +
            "§8Vanilla's own \"joined the game\" / \"left the game\" lines cannot be hidden by a script " +
            "(the Script API has no way to), so these appear as well as vanilla's.",
        buttons: [
            { text: "Messages & sound", run: () => editTexts(player, again) },
            { text: "Join MOTD", run: () => editMotd(player, again) },
            { text: "First-join commands", run: () => openCommands(player, again) },
            { text: "Preview (only to me)", run: () => (info(player, "Preview:"), preview(player, again)) },
        ],
        back,
    });
}
