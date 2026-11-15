// menus_admin.js - the admin panel: 8 categories on the root, each a short list of what the feature
// modules register as `adminMenu`. The owner found the old flat list of 39 buttons "really big and
// confusing". ADMIN_LAYOUT below is the only place the sorting lives, so a re-sort is one edit here
// and no module has to change.
//
// How an entry is placed: its `id`, else "<module id>:<first line of its text, colour codes
// removed>", else the bare module id (a module with one entry). The first layout key that matches
// and is not yet taken wins. An entry that matches nothing goes to the end of its `category`, else
// of MODULE_CATEGORY[module id], else of Server & Setup (with one console warning), so a new module
// is never lost.
import { world } from "@minecraft/server";
import { getModules } from "./core/modules.js";
import { isAdmin, requireAdmin } from "./core/perm.js";
import { setSetting, settings } from "./core/settings.js";
import { err, menu, modal, ok } from "./core/ui.js";
import { giveTool } from "./menus.js";
import { openWizard, setupDone } from "./wizard.js";

export const ADMIN_CATEGORIES = [
    { id: "players", text: "Players & Staff", about: "moderation, ranks, teams", icon: "textures/ui/permissions_op_crown" },
    { id: "economy", text: "Economy & Shop", about: "prices, shop, bank", icon: "textures/items/emerald" },
    { id: "gens", text: "Gens", about: "types, miners, eggs", icon: "textures/ui/hammer_l" },
    { id: "world", text: "Plots & World", about: "plots, zones, warps", icon: "textures/ui/worldsIcon" },
    { id: "pvp", text: "Classes & PvP", about: "classes, bosses, combat", icon: "textures/items/iron_sword" },
    { id: "rewards", text: "Rewards & Events", about: "daily, quests, crates", icon: "textures/blocks/chest_front" },
    { id: "display", text: "Messages & Displays", about: "scoreboard, text, joins", icon: "textures/ui/icon_map" },
    { id: "server", text: "Server & Setup", about: "settings, tools, wizard", icon: "textures/ui/settings_glyph_color_2x" },
];

// Category -> entry keys, in button order. classes, plots and hud are keyed by their exact text, not
// the bare module id: those modules are still growing, and a second entry registered first must not
// take the slot (and the relabel) meant for this one - it goes to the end via MODULE_CATEGORY.
export const ADMIN_LAYOUT = {
    players: ["staff", "staff.roles", "anticheat", "social:Chat Ranks", "server.nicks", "social:Teams", "echest"],
    economy: ["eco.prices", "eco.shop", "eco.ranks", "server.prestige", "social:Bank", "market", "casino", "perkshop", "eco.settings", "server.audit"],
    gens: ["gens"],
    world: ["plots:Plots", "world:Protected Zones", "upkeep:Mines", "world:Warps & Spawn", "social:Teleport Requests", "server.border"],
    pvp: ["classes:Classes", "bosses", "pvp", "koth", "sgenchant"],
    rewards: ["social:Daily Reward", "quests", "crates", "world:Kits", "koth.afk", "server.events"],
    display: ["hud:Scoreboard Creator", "world:Floating Text & Boards", "server.broadcasts", "server.join", "social:Rules", "server.menus", "cinema"],
    server: ["core.wizard", "core.settings", "upkeep:Server Upkeep", "we", "core.tools", "core.guide", "core.commands", "credits"],
};

// Where a module's entries go when the layout does not name them (a new entry, or bosses later on).
const MODULE_CATEGORY = {
    staff: "players", anticheat: "players", social: "players", eco: "economy", market: "economy", casino: "economy", perkshop: "economy", echest: "players", gens: "gens",
    plots: "world", world: "world", upkeep: "world", classes: "pvp", bosses: "pvp", pvp: "pvp", koth: "pvp", sgenchant: "pvp",
    quests: "rewards", crates: "rewards", hud: "display", cinema: "display", we: "server", server: "server",
};

// Button text for entries whose module label is short or out of date. Everything else keeps the
// module's own text (the server entries carry live on/off status). Each line fits in 24 characters.
const LABELS = {
    "social:Chat Ranks": "Chat Ranks\n§8tags shown in chat",
    "social:Teams": "Teams\n§8settings, team banks",
    "social:Bank": "Bank\n§8interest, balances",
    market: "Market\n§8auction, coinflip, trade",
    perkshop: "Perk Shop\n§8perks and prices",
    "plots:Plots": "Plots\n§8spaces, presets, sizes",
    "world:Protected Zones": "Protected Zones\n§8spawn and safe areas",
    "upkeep:Mines": "Mines\n§8resetting mines",
    "world:Warps & Spawn": "Warps & Spawn\n§8spawn point, warps",
    "social:Teleport Requests": "Teleport Requests\n§8/tpa on/off, cooldown",
    "classes:Classes": "Classes\n§8shrines, zones, cost",
    "social:Daily Reward": "Daily Reward\n§8streak and day rewards",
    quests: "Quests & Codes\n§8quests, achievements",
    crates: "Crates\n§8crates, keys, codes",
    "world:Kits": "Kits\n§8starter and paid kits",
    "hud:Scoreboard Creator": "Scoreboard\n§8the panel on the right",
    "world:Floating Text & Boards": "Floating Text\n§8holograms, leaderboards",
    "social:Rules": "Rules\n§8shown on first join",
    cinema: "Cutscenes\n§8camera paths",
    "upkeep:Server Upkeep": "Lag & Upkeep\n§8clear lag, stackers",
};

const plain = (text) => String(text ?? "").split("\n")[0].replace(/§./g, "").trim();

// Every admin action goes through this, not just the panel's front door: the buttons on a form a
// player is already looking at keep working after the tag comes off.
function adminAction(player, fn) {
    return () => (requireAdmin(player) ? fn() : undefined);
}

const warned = new Set();

// [{ cat, key, text, icon, open }] in layout order; `help` opens the Commands page (menus.js).
export function adminTree(help) {
    const index = new Map();
    for (const [cat, keys] of Object.entries(ADMIN_LAYOUT)) keys.forEach((k, i) => index.set(k, { cat, i }));
    const taken = new Set();
    const placed = [];
    const extra = [];
    const mods = [{ id: "core", adminMenu: coreEntries(help) }, ...getModules()];
    for (const mod of mods) {
        const list = mod.adminMenu;
        if (!list) continue;
        for (const e of Array.isArray(list) ? list : [list]) {
            if (!e || typeof e.open !== "function") continue;
            const key = [e.id, `${mod.id}:${plain(e.text)}`, mod.id].find((k) => k && index.has(k) && !taken.has(k));
            if (key) {
                taken.add(key);
                const at = index.get(key);
                placed.push({ cat: at.cat, order: at.i, key, text: LABELS[key] ?? e.text, icon: e.icon, open: e.open });
                continue;
            }
            let cat = e.category ?? MODULE_CATEGORY[mod.id];
            if (!ADMIN_CATEGORIES.some((c) => c.id === cat)) {
                cat = "server";
                const k = `${mod.id}:${plain(e.text)}`;
                if (!warned.has(k)) console.warn(`[SkyGen] admin entry "${k}" has no category - shown under Server & Setup.`);
                warned.add(k);
            }
            extra.push({ cat, order: 1000 + extra.length, key: e.id ?? `${mod.id}:${plain(e.text)}`, text: e.text, icon: e.icon, open: e.open });
        }
    }
    return [...placed, ...extra].sort((a, b) => a.order - b.order);
}

export function openAdminRoot(player, help) {
    if (!isAdmin(player)) return err(player, "Only admins can open the admin panel.");
    const back = () => openAdminRoot(player, help);
    const first = !setupDone();
    const tree = adminTree(help);
    return menu(player, {
        title: "§lSkyGen Creator",
        body:
            `§7Server: §r${settings().serverName}\n§7Online: §f${world.getAllPlayers().length}  §7Modules: §f${getModules().length}\n\n` +
            (first ? "§e§lThis world has not been set up yet - start with the Setup Wizard.§r\n\n" : "") +
            "§7Everything here can also be done with commands - see §fServer & Setup > Commands§7.",
        buttons: [
            first && { text: "§l§aSetup Wizard\n§8start here - 1 minute", icon: "textures/ui/creative_icon", run: adminAction(player, () => openWizard(player, back)) },
            ...ADMIN_CATEGORIES.filter((c) => tree.some((e) => e.cat === c.id)).map((c) => ({
                text: `§l${c.text}§r\n§8${c.about}`,
                icon: c.icon,
                run: adminAction(player, () => openAdminCategory(player, c.id, back, help)),
            })),
        ],
    });
}

// A category with a single entry (Gens) opens that entry straight away.
export function openAdminCategory(player, catId, back, help) {
    const cat = ADMIN_CATEGORIES.find((c) => c.id === catId);
    const list = adminTree(help).filter((e) => e.cat === catId);
    if (!cat || !list.length) return back();
    if (list.length === 1) return list[0].open(player, back);
    const again = () => openAdminCategory(player, catId, back, help);
    return menu(player, {
        title: cat.text,
        buttons: list.map((e) => ({ text: e.text, icon: e.icon, run: adminAction(player, () => e.open(player, again)) })),
        back,
    });
}

// ---------------------------------------------------------------------------------------------
// Server & Setup: the screens that belong to no single module
// ---------------------------------------------------------------------------------------------

function coreEntries(help) {
    return [
        { id: "core.wizard", text: "Setup Wizard\n§8run it again", icon: "textures/ui/creative_icon", open: (p, back) => openWizard(p, back) },
        { id: "core.settings", text: "Server Settings\n§8name, menu item, idle", icon: "textures/ui/settings_glyph_color_2x", open: openServerSettings },
        { id: "core.tools", text: "Get Tools\n§8every wand and tool", icon: "textures/ui/icon_recipe_equipment", open: openTools },
        { id: "core.guide", text: "Setup Guide\n§8the written version", icon: "textures/ui/book_edit_default", open: openGuide },
        { id: "core.commands", text: "Commands\n§8every /command", icon: "textures/ui/chat_send", open: (p, back) => help(p, back) },
    ];
}

function openGuide(player, back) {
    const steps = [
        "§l§b1. Build§r §7Get the wand (§f/wand§7). In the void use §f/platform stone 3§7 then §f/island 14§7 to grow a sky island. §f/undo§7 fixes anything.",
        "§l§b2. Protect§r §7Take the §fZone Wand§7 (§f/zonewand§7), left-click one corner of your spawn and right-click the opposite corner, then sneak and use the wand (or §f/zones§7) and pick §fNew zone from selection§7. A new zone blocks breaking, placing, explosions and gens the moment you name it — turn §fPvP§7 off under §fRules§7 if spawn should be safe.",
        "§l§b3. Spawn§r §7Stand where players should arrive and run §f/setspawn§7. Add warps with §f/setwarp <name>§7.",
        "§l§b4. Plots§r §7Admins choose where plots go: in §fAdmin > Plots & World > Plots§7 stand where one should be and pick §fPlace a space here§7, or mark a big area with the §fZone Wand§7 and fill it with spaces. Players place their own build in a free space, and it is saved and put away when they leave.",
        "§l§b5. Economy§r §7Check §fAdmin > Economy & Shop§7: sell prices, shop, rank ladder. Players use §f/shop§7, §f/sell all§7, §f/rankup§7.",
        "§l§b6. Scoreboard§r §7§fAdmin > Messages & Displays > Scoreboard§7 (or §f/sbcreator§7) builds the panel on the right of the screen: add stats, text and separators, pick colours, or load a preset. §f/leaderboard money§7 drops a floating top-10.",
        "§l§b7. Staff§r §7Operators are admins. For helpers without OP use §fAdmin > Players & Staff > Staff Roles§7 to make them a builder, moderator or admin.",
    ];
    return menu(player, { title: "Setup Guide", body: steps.join("\n\n"), buttons: [], back });
}

// Name, the join menu item (world/menu_gesture.js reads it) and anti-idle only now: the currency is in Economy Settings, the staff tags and "operators
// are admins" are in Staff Roles > Role Settings.
async function openServerSettings(player, back) {
    const s = settings();
    const res = await modal(player, {
        title: "Server Settings",
        fields: [
            { key: "serverName", type: "text", label: "Server name (colour codes allowed)", value: s.serverName },
            { key: "giveMenuItemOnJoin", type: "toggle", label: "Give new players the menu item\n§7Optional: double-tap sneak opens the menu without it.", value: s.giveMenuItemOnJoin },
            { key: "antiIdleNudge", type: "toggle", label: "Anti-idle nudge: turn a standing player's view half a degree every 2 minutes\n§7Best effort against the idle kick. The sure fix: player-idle-timeout=0 in server.properties.", value: s.antiIdleNudge },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    for (const [key, value] of Object.entries(res)) {
        if (value !== s[key] && value !== "") setSetting(key, value);
    }
    ok(player, "Server settings saved.");
    return back();
}

// `give` for tools another module hands out itself; loaded when tapped, so this file adds no
// load-order ties to those modules.
const TOOLS = [
    { id: "sg:wand", name: "WorldEdit Wand" },
    { id: "sg:brush", name: "WorldEdit Brush" },
    { id: "sg:zone_wand", name: "Zone Wand" },
    { id: "sg:camera_wand", name: "Camera Wand" },
    { id: "sg:fog_dome_wand", name: "Fog Dome Wand" },
    { id: "sg:floating_text", name: "Floating Text" },
    { name: "Plot Selection Wand", give: async (p) => (await import("./plots/plotwand.js")).givePlotWand(p) },
    { name: "Shrine Tool", give: async (p) => (await import("./classes/items.js")).giveShrineTool(p) },
    { id: "sg:admin_panel", name: "Admin Panel" },
    { id: "sg:sell_wand", name: "Sell Wand" },
    { id: "sg:menu", name: "Player Menu" },
];

async function giveOne(player, t) {
    if (!t.give) return giveTool(player, t.id);
    try {
        await t.give(player);
        return true;
    } catch (e) {
        console.warn(`[SkyGen] could not give the ${t.name}: ${e}`);
        err(player, `The ${t.name} could not be given.`);
        return false;
    }
}

function openTools(player, back) {
    return menu(player, {
        title: "Get Tools",
        body: "§7Tap a tool to put it in your inventory.",
        buttons: [
            ...TOOLS.map((t) => ({
                text: t.name,
                run: adminAction(player, async () => {
                    if (await giveOne(player, t)) ok(player, `Gave you the ${t.name}.`);
                    return openTools(player, back);
                }),
            })),
            {
                text: "§lAll of them",
                run: adminAction(player, async () => {
                    for (const t of TOOLS) await giveOne(player, t);
                    ok(player, "Gave you every SkyGen tool.");
                }),
            },
        ],
        back,
    });
}
