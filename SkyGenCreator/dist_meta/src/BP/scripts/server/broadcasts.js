// server/broadcasts.js - timed auto-broadcasts: a list of messages sent to everyone every N
// seconds, in order or at random, with a shared prefix and {online} / {server} placeholders.
import { world } from "@minecraft/server";
import { Store } from "../core/db.js";
import { every } from "../core/events.js";
import { isAdmin, requireAdmin } from "../core/perm.js";
import { confirm, err, info, menu, modal, ok } from "../core/ui.js";
import { clamp } from "../core/util.js";
import { fill, intOr, oneLine } from "./common.js";

export const BC_DEFAULTS = {
    enabled: true,
    interval: 600, // seconds between two messages
    random: false,
    prefix: "§8[§6Tip§8]§r ",
    messages: [
        "§7Open the menu any time with §f/menu§7 or the menu item.",
        "§f/sell all§7 sells everything your gens produced in one go.",
        "§7Rank up with §f/rankup§7 - higher ranks sell for more.",
        "§7There are §f{online}§7 players on {server}§7 right now. Say hi!",
    ],
};
const MIN_INTERVAL = 30;
const MAX_MESSAGES = 40;

// `i` = index of the next message in order, `last` = the last one sent (random mode never repeats it).
const store = new Store("server_broadcasts", () => ({ ...BC_DEFAULTS, messages: [...BC_DEFAULTS.messages], i: 0, last: -1 }));
let elapsed = 0; // seconds since the last broadcast (not stored: a restart simply starts a new wait)

export function bcData() {
    return store.data;
}

function save() {
    store.save();
}

function pickIndex(d, random = Math.random) {
    const n = d.messages.length;
    if (!d.random || n < 2) return ((d.i % n) + n) % n;
    if (!(d.last >= 0 && d.last < n)) return clamp(Math.floor(random() * n), 0, n - 1);
    let k = Math.floor(random() * (n - 1));
    if (k >= d.last) k++; // skip the one just sent, keeping the rest equally likely
    return clamp(k, 0, n - 1);
}

// Send the next message now. Returns the text sent, or undefined when there is nothing to send.
export function broadcastNext() {
    const d = store.data;
    if (!d.messages.length) return undefined;
    const idx = pickIndex(d);
    const text = fill(`${d.prefix ?? ""}${d.messages[idx]}`);
    world.sendMessage(text);
    d.last = idx;
    d.i = (idx + 1) % d.messages.length;
    save();
    return text;
}

export function initBroadcasts() {
    every(20, "server.broadcasts", () => {
        const d = store.data;
        if (!d.enabled || !d.messages.length) return;
        // Nobody to read it: hold the timer rather than burning through the list to an empty world.
        if (!world.getAllPlayers().length) return;
        elapsed++;
        if (elapsed < Math.max(MIN_INTERVAL, d.interval)) return;
        elapsed = 0;
        broadcastNext();
    });
}

// ---------------------------------------------------------------------------------------------
// Admin editor
// ---------------------------------------------------------------------------------------------

async function editMessage(player, index, back) {
    const d = store.data;
    const res = await modal(player, {
        title: index < 0 ? "Add Message" : `Message #${index + 1}`,
        fields: [
            {
                key: "text",
                type: "text",
                label: "Message (§ colour codes; {online} {server}; type \\n for a new line)",
                placeholder: "§7Vote for us to get a key!",
                value: index < 0 ? "" : d.messages[index],
            },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const text = oneLine(res.text, 400);
    if (!text) return err(player, "A message cannot be empty.");
    if (index < 0) {
        if (d.messages.length >= MAX_MESSAGES) return err(player, `At most ${MAX_MESSAGES} messages.`);
        d.messages.push(text);
    } else d.messages[index] = text;
    save();
    ok(player, "Message saved.");
    return back();
}

function move(index, by) {
    const list = store.data.messages;
    const to = index + by;
    if (to < 0 || to >= list.length) return;
    [list[index], list[to]] = [list[to], list[index]];
    store.data.i = 0;
    save();
}

function openMessage(player, index, back) {
    const d = store.data;
    if (!d.messages[index]) return back();
    const again = () => openMessage(player, index, back);
    return menu(player, {
        title: `Message #${index + 1}`,
        body: `§7As players see it:\n\n${fill(`${d.prefix ?? ""}${d.messages[index]}`)}`,
        buttons: [
            { text: "Edit", run: () => editMessage(player, index, again) },
            index > 0 && { text: "Move up", run: () => (requireAdmin(player) ? (move(index, -1), openMessage(player, index - 1, back)) : undefined) },
            index < d.messages.length - 1 && {
                text: "Move down",
                run: () => (requireAdmin(player) ? (move(index, 1), openMessage(player, index + 1, back)) : undefined),
            },
            { text: "Preview (only to me)", run: () => (player.sendMessage(fill(`${d.prefix ?? ""}${d.messages[index]}`)), again()) },
            {
                text: "§cDelete",
                run: async () => {
                    if (!(await confirm(player, "Delete message", d.messages[index], "Delete"))) return again();
                    if (!requireAdmin(player)) return undefined;
                    d.messages.splice(index, 1);
                    d.i = 0;
                    save();
                    ok(player, "Message deleted.");
                    return back();
                },
            },
        ],
        back,
    });
}

async function openSettings(player, back) {
    const d = store.data;
    const res = await modal(player, {
        title: "Broadcast Settings",
        fields: [
            { key: "enabled", type: "toggle", label: "Auto-broadcasts on", value: d.enabled },
            { key: "interval", type: "text", label: `Seconds between messages (at least ${MIN_INTERVAL})`, value: String(d.interval) },
            { key: "random", type: "toggle", label: "Random order (never the same one twice in a row)", value: d.random },
            { key: "prefix", type: "text", label: "Prefix in front of every message", value: d.prefix },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const interval = intOr(res.interval, NaN);
    if (!Number.isFinite(interval) || interval < MIN_INTERVAL || interval > 86400) {
        return err(player, `The interval must be between ${MIN_INTERVAL} and 86400 seconds.`);
    }
    Object.assign(d, { enabled: !!res.enabled, interval, random: !!res.random, prefix: oneLine(res.prefix, 64) });
    save();
    ok(player, "Broadcast settings saved.");
    return back();
}

export function openBroadcastAdmin(player, back) {
    if (!isAdmin(player)) return err(player, "Admins only.");
    const d = store.data;
    const again = () => openBroadcastAdmin(player, back);
    const preview = (t) => {
        const plain = String(t).replace(/§./g, "");
        // "#12 " plus this must fit a 24-character button line
        return plain.length > 20 ? `${plain.slice(0, 17)}...` : plain;
    };
    return menu(player, {
        title: "Auto Broadcasts",
        body:
            `§7Status: ${d.enabled ? "§aon" : "§coff"}§7 · every §f${d.interval}s§7 · ${d.random ? "random" : "in order"}\n` +
            `§7Messages: §f${d.messages.length}§7 · nothing is sent while the server is empty.`,
        buttons: [
            { text: "Settings", icon: "textures/ui/settings_glyph_color_2x", run: () => openSettings(player, again) },
            { text: "§a+ Add message", run: () => editMessage(player, -1, again) },
            ...d.messages.map((m, i) => ({ text: `#${i + 1} §8${preview(m)}`, run: () => openMessage(player, i, again) })),
            d.messages.length > 0 && {
                text: "Send the next one now",
                run: () => {
                    if (!requireAdmin(player)) return undefined;
                    broadcastNext();
                    info(player, "Sent.");
                    return again();
                },
            },
        ],
        back,
    });
}
