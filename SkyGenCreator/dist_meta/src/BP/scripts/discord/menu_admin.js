// discord/menu_admin.js - Admin > Server & Setup > Discord Link: is the bot connected, the packages,
// deliveries waiting for offline players, linked players, the settings and how to set it all up.
// Every button re-checks the admin at the moment it is tapped (a form drawn before a demotion keeps
// its buttons).
import { world } from "@minecraft/server";
import { requireAdmin } from "../core/perm.js";
import { clip, confirm, err, info, menu, modal, ok } from "../core/ui.js";
import { linkState, now, outboxSize } from "./bridge.js";
import { dset, setDset } from "./config.js";
import { cancelPending, pendingCount, pendingList } from "./deliver.js";
import { linkCount, listLinks, removeLink } from "./links.js";
import { listCrates, plainName } from "../crates/store.js";
import { codeCount } from "./codes.js";
import { DAILY_KEYS_MAX, dailyCrate, dailyKeyCount, dailyStatusLine } from "./daily.js";
import { CODE_BUTTONS, openCodesAdmin } from "./menu_codes.js";
import { openPackages } from "./menu_packages.js";
import { listPackages } from "./packages.js";

export const LIST_MAX = 40; // rows on one list screen
// The SkyGen Discord Link pack's script module uuid: BDS names its config folder after it.
export const LINK_PACK_MODULE = "6b12ed4f-e0c2-481c-ba53-7aac9eb9c346";

export const ADMIN_BUTTONS = {
    packages: "Packages\n§8bundles for /give",
    pending: (n) => `Deliveries (${n})\n§8waiting for a join`,
    links: (n) => `Linked Players (${n})\n§8Discord accounts`,
    settings: "Settings\n§8chat, console, daily key",
    help: "How to Set It Up\n§8bot, link pack, server",
    cancel: "§cCancel Delivery",
    unlink: "§cRemove Link",
    search: "Find a Player\n§8search by name",
};
const B = ADMIN_BUTTONS;

const act = (player, fn) => () => (requireAdmin(player) ? fn() : undefined);

function ago(ms) {
    const s = Math.max(0, Math.round((now() - ms) / 1000));
    if (s < 60) return `${s} s ago`;
    if (s < 3600) return `${Math.floor(s / 60)} min ago`;
    return `${Math.floor(s / 3600)} h ago`;
}

function day(ms) {
    return new Date(ms).toISOString().slice(0, 16).replace("T", " ");
}

/** One line saying whether Discord is connected ("connected" = a hello under 25 s old that says ok). */
export function statusLine() {
    const s = linkState();
    if (!s.present) return "§7Discord: §cnot connected§7 - the SkyGen Discord Link pack is not running on this server.";
    const pack = s.version ? `link pack v${s.version}` : "the link pack";
    if (!s.ok) {
        const age = s.helloAt === undefined ? undefined : Math.round((now() - s.helloAt) / 1000);
        let why = "it can't reach the bot";
        if (age === undefined) why = "no hello from it yet";
        else if (s.helloAt !== undefined && age >= 25) why = `no hello for ${age} s`;
        else if (s.error) why = s.error;
        return `§7Discord: §enot connected§7 - ${pack} is running, but: §f${why}`;
    }
    const sync = s.lastSyncMs ? `, last sync ${ago(s.lastSyncMs)}` : "";
    return `§7Discord: §aconnected§7 (${pack}${sync})`;
}

/** Lines for /discord and the admin screen. */
export function statusLines() {
    const out = [statusLine()];
    out.push(`§7Linked players: §f${linkCount()}§7  Waiting deliveries: §f${pendingCount()}§7  Packages: §f${listPackages().length}`);
    const waiting = outboxSize();
    if (waiting) out.push(`§7Messages waiting for the link pack: §f${waiting}`);
    const s = linkState();
    if (s.present && (s.queued || s.dropped)) {
        const lost = s.dropped ? `, §c${s.dropped} dropped§7 since the server started (its queue was full)` : "";
        out.push(`§7Link pack: §f${s.queued ?? 0}§7 waiting to go to the bot${lost}`);
    }
    return out;
}

export function openDiscordAdmin(player, back) {
    const again = () => openDiscordAdmin(player, back);
    return menu(player, {
        title: "Discord Link",
        body: `${statusLines().join("\n")}\n${dailyStatusLine()}\n\n§7Players link with §f/connect§7 on Discord and §f/link CODE§7 here.`,
        buttons: [
            { text: B.packages, run: act(player, () => openPackages(player, again)) },
            { text: CODE_BUTTONS.admin(codeCount()), run: act(player, () => openCodesAdmin(player, again)) },
            { text: B.pending(pendingCount()), run: act(player, () => openPending(player, again)) },
            { text: B.links(linkCount()), run: act(player, () => openLinks(player, again)) },
            { text: B.settings, run: act(player, () => openSettings(player, again)) },
            { text: B.help, run: act(player, () => openHelp(player, again)) },
        ],
        back,
    });
}

// --- waiting deliveries ---------------------------------------------------------------------------

function openPending(player, back) {
    const list = pendingList();
    const again = () => openPending(player, back);
    const shown = list.slice(0, LIST_MAX);
    return menu(player, {
        title: "Waiting Deliveries",
        body: list.length
            ? `§7Sent from Discord to players who were offline (or banned). Each one arrives on their next join.${list.length > LIST_MAX ? `\n§7Newest ${LIST_MAX} of ${list.length}.` : ""}`
            : "§7Nothing is waiting - every delivery has arrived.",
        buttons: shown.map((e) => ({ text: `${clip(e.name)}\n§8${clip(e.what)}`, run: act(player, () => openOnePending(player, e.c, again)) })),
        back,
    });
}

function openOnePending(player, cmdId, back) {
    const e = pendingList().find((x) => x.c === cmdId);
    if (!e) {
        info(player, "That delivery has already arrived (or was cancelled).");
        return back();
    }
    return menu(player, {
        title: "Waiting Delivery",
        body: `§7For: §f${e.name}\n§7What: §f${e.what}\n§7Sent by: §f${e.by}§7 on Discord, ${day(e.at)} UTC\n§7Id: §f${e.c}`,
        buttons: [
            {
                text: B.cancel,
                run: act(player, async () => {
                    const yes = await confirm(player, "Cancel Delivery", `§7Cancel §f${e.what}§7 for §f${e.name}§7? Discord is told it was cancelled.`, "Cancel it", "Keep it");
                    if (yes && requireAdmin(player) && cancelPending(cmdId, `by ${player.name}`)) ok(player, "Delivery cancelled.");
                    return back();
                }),
            },
        ],
        back,
    });
}

// --- linked players -------------------------------------------------------------------------------

function openLinks(player, back, query = "") {
    const q = query.toLowerCase();
    const all = listLinks().filter((l) => !q || String(l.n).toLowerCase().includes(q) || String(l.tag).toLowerCase().includes(q));
    const again = () => openLinks(player, back, query);
    return menu(player, {
        title: "Linked Players",
        body: all.length
            ? `§7Minecraft accounts linked to Discord${q ? ` matching "§f${query}§7"` : ""}: §f${all.length}${all.length > LIST_MAX ? `§7 (first ${LIST_MAX} shown)` : ""}`
            : q
              ? `§7Nobody matches "§f${query}§7".`
              : "§7Nobody has linked yet. Players use §f/connect§7 on Discord, then §f/link CODE§7 here.",
        buttons: [
            listLinks().length > LIST_MAX && { text: B.search, run: act(player, () => searchLinks(player, back)) },
            ...all.slice(0, LIST_MAX).map((l) => ({ text: `${clip(l.n)}\n§8${clip(l.tag)}`, run: act(player, () => openOneLink(player, l.id, again)) })),
        ],
        back,
    });
}

async function searchLinks(player, back) {
    const res = await modal(player, { title: "Find a Player", fields: [{ key: "q", type: "text", label: "Part of a Minecraft or Discord name" }] });
    return openLinks(player, back, res?.q ?? "");
}

function openOneLink(player, id, back) {
    const l = listLinks().find((x) => x.id === id);
    if (!l) return back();
    const online = world.getAllPlayers().some((p) => p.id === id);
    return menu(player, {
        title: "Linked Player",
        body: `§7Minecraft: §f${l.n}§7 (${online ? "§aonline§7" : "offline"})\n§7Discord: §f${l.tag}\n§7Linked: §f${day(l.at)} UTC`,
        buttons: [
            {
                text: B.unlink,
                run: act(player, async () => {
                    const yes = await confirm(player, "Remove Link", `§7Unlink §f${l.n}§7 from §f${l.tag}§7? The bot is told too.`, "Remove");
                    if (yes && requireAdmin(player) && removeLink(id, player.name)) ok(player, `${l.n} is no longer linked.`);
                    return back();
                }),
            },
        ],
        back,
    });
}

// --- settings and help ----------------------------------------------------------------------------

const FIELDS = [
    { key: "chatToDiscord", label: "Send in-game chat to Discord (muted and vanished players never are)" },
    { key: "chatToGame", label: "Show Discord chat in game" },
    { key: "joinLeave", label: "Post joins and leaves on Discord" },
    { key: "banLog", label: "Post bans made in game on Discord" },
    { key: "console", label: "Let Discord admins run commands as the server (/console)" },
];

// The daily crate key for linked players (daily.js). Dropdown entry 0 = automatic.
function dailyFields(s, crates) {
    const auto = dailyCrate();
    /** @type {any[]} */
    const fields = [
        {
            key: "dailyKey",
            type: "toggle",
            label: crates.length
                ? "Give linked players a free daily crate key"
                : "Give linked players a free daily crate key §e(no crates yet - it waits until one exists)",
            value: s.dailyKey === true,
        },
    ];
    if (crates.length) {
        const at = crates.findIndex((c) => c.id === s.dailyCrate);
        fields.push({
            key: "dailyCrate",
            type: "dropdown",
            label: "Daily key for which crate",
            options: [`Automatic (now: ${auto ? plainName(auto) : "none"})`, ...crates.map((c) => plainName(c))],
            value: at < 0 ? 0 : at + 1,
        });
    }
    fields.push({ key: "dailyKeys", type: "slider", label: "Daily keys", min: 1, max: DAILY_KEYS_MAX, value: dailyKeyCount() });
    return fields;
}

// A form answered with fewer values (an older form) leaves these settings as they were.
function saveDaily(res, s, crates) {
    if (typeof res.dailyKey === "boolean" && res.dailyKey !== s.dailyKey) setDset("dailyKey", res.dailyKey);
    if (typeof res.dailyCrate === "number") {
        const id = res.dailyCrate > 0 ? (crates[res.dailyCrate - 1]?.id ?? "") : "";
        if (id !== s.dailyCrate) setDset("dailyCrate", id);
    }
    if (typeof res.dailyKeys === "number") {
        const n = Math.min(DAILY_KEYS_MAX, Math.max(1, Math.floor(res.dailyKeys)));
        if (n !== s.dailyKeys) setDset("dailyKeys", n);
    }
}

async function openSettings(player, back) {
    const s = dset();
    const crates = listCrates();
    const res = await modal(player, {
        title: "Discord Settings",
        submit: "Save",
        fields: [
            ...FIELDS.map((f) => ({ key: f.key, type: "toggle", label: f.label, value: s[f.key] })),
            { key: "deliveryMsg", type: "text", label: "Message when something arrives ({what} = what they got)", value: s.deliveryMsg },
            ...dailyFields(s, crates),
        ],
    });
    if (!res || !requireAdmin(player)) return back();
    for (const f of FIELDS) if (res[f.key] !== s[f.key]) setDset(f.key, !!res[f.key]);
    if (res.deliveryMsg && res.deliveryMsg !== s.deliveryMsg) setDset("deliveryMsg", res.deliveryMsg.slice(0, 200));
    saveDaily(res, s, crates);
    ok(player, "Discord settings saved.");
    return back();
}

function openHelp(player, back) {
    const steps = [
        "§l§b1. The bot§r §7runs on a bot host or VPS (Node.js). Its README walks through making the Discord app, inviting it and starting it.",
        "§l§b2. The link pack§r §7(SkyGen Discord Link) goes on your Bedrock Dedicated Server next to SkyGen Creator: extract §fSkyGenDiscordLink_BDS.zip§7 in §fbehavior_packs/§7 and add the pack to the world's §fworld_behavior_packs.json§7. It is what talks to the bot - Realms and single player cannot run it.",
        `§l§b3. Server config§r §7In the server folder, §fconfig/${LINK_PACK_MODULE}/§7 holds two files: §fvariables.json§7 (the bot's address and the shared secret) and §fpermissions.json§7 (allows §f@minecraft/server-net§7 and §f@minecraft/server-admin§7). The bot's README has both. Use an §fhttps://§7 address (plain http to another machine also needs §f"allow_http": true§7). The secret never goes in a pack.`,
        "§l§b4. Discord§r §7Run §f/setup§7 on Discord to pick the log and chat channels and the staff role. Players type §f/connect§7 there and §f/link CODE§7 here.",
        "§l§b5. Packages§r §7Make bundles here under §fPackages§7; staff send them with §f/give package§7.",
        "§l§b6. Codes§r §7Staff make a redeem code with §f/generate§7 on Discord (for a purchase, say) and give it to the player, who types §f/claimcode CODE§7 here. Codes already in the world keep working while the bot is away. See them under §fCodes§7.",
    ];
    return menu(player, { title: "Discord Setup", body: steps.join("\n\n"), buttons: [], back });
}

export function showStatus(player) {
    for (const line of statusLines()) player.sendMessage(line);
    if (!linkState().present) err(player, "Set it up: Admin > Server & Setup > Discord Link > How to Set It Up.");
}
