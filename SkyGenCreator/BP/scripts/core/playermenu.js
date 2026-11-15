// core/playermenu.js - the layout of the player /menu: the categories on its front page and where
// every module's entry goes. Modules keep registering { text, icon, group?, open, visible? } as
// before; PLACE files the built-in entries by "<module id>:<first line of the entry's text>", so a
// module needs no edit when the menu is re-sorted. Anything PLACE does not know (an owner custom
// menu, a new module) goes by its own `group` (old ids through GROUP_ALIAS), else into Warps & Info.
import { getModules } from "./modules.js";

// Front-page order is by how often players use them. A category with one entry opens it directly.
export const PLAYER_GROUPS = [
    { id: "shop", text: "Gens & Shop", about: "gens, items, perks", icon: "textures/items/egg" },
    { id: "plot", text: "My Plot", about: "tp home, save, visit", icon: "textures/items/bed_red" },
    { id: "economy", text: "Money & Ranks", about: "rank up, bank, casino", icon: "textures/items/gold_ingot" },
    { id: "rewards", text: "Quests & Rewards", about: "daily, quests, kits", icon: "textures/ui/icon_book_writable" },
    { id: "class", text: "My Class", about: "abilities and story", icon: "textures/items/nether_star" },
    { id: "social", text: "Friends & PvP", about: "teams, teleport, duels", icon: "textures/items/name_tag" },
    { id: "server", text: "Warps & Info", about: "warps, stats, rules", icon: "textures/items/ender_pearl" },
];

// Category ids from before the re-sort (still stored on owner custom menus) -> where they live now.
export const GROUP_ALIAS = { base: "plot", pvp: "social", travel: "server" };

// A new or renamed entry from a module PLACE does not know yet goes here, unless it names a current
// category itself (these modules are still being built; classes still says the old "pvp").
export const MODULE_GROUP = { classes: "class", plots: "plot", hud: "server", bosses: "social" };

// "<module id>:<first line, colour codes stripped>": [category, order, overrides?].
// null = not listed, because the same button stays somewhere else (see the comment on each).
export const PLACE = {
    "eco:Gen Shop": ["shop", 1],
    "gens:My Gens": ["shop", 2, { text: "My Gens\n§8count, where, trust" }],
    "eco:Shop": ["shop", 3, { text: "Item Shop\n§8tools, blocks, food" }],
    "perkshop:Perk Shop": ["shop", 4],
    "crates:Crates": ["shop", 5],
    "market:Auction House": ["shop", 6],
    "echest:Ender Chest Slots": ["shop", 7],
    "plots:Plots": ["plot", 1],
    "eco:Rank Up": ["economy", 1],
    "social:Bank": ["economy", 2],
    "server:Prestige": ["economy", 3],
    "market:Coinflip": ["economy", 4, { icon: "textures/items/gold_nugget" }],
    "casino:Casino": ["economy", 5],
    "social:Daily Reward": ["rewards", 1],
    "quests:Quests": ["rewards", 2],
    "world:Kits": ["rewards", 3],
    "koth:AFK Rewards": ["rewards", 4],
    "quests:Redeem Code": ["rewards", 5],
    "social:Referrals": ["rewards", 6],
    "classes:My Class": ["class", 1],
    "social:Teams": ["social", 1],
    "social:Teleport Requests": ["social", 2],
    "market:Trade": ["social", 3, { icon: "textures/items/diamond" }],
    "pvp:Duels": ["social", 4],
    "pvp:Bounties": ["social", 5, { text: "Bounties\n§8price on a head", icon: "textures/items/diamond_sword" }],
    "koth:King of the Hill": ["social", 6],
    "world:Warps": ["server", 1],
    "hud:Stats & Top": ["server", 2, { icon: "textures/items/book_enchanted" }],
    "social:Rules": ["server", 3],
    "menus:Commands": ["server", 4],
    "staff:Report a Player": ["server", 5],
    "server:Nickname": ["server", 6],
    "staff:Staff (staff only)": ["server", 7, { text: "§c§lStaff Menu" }],
    "credits:Credits": ["server", 8],
    "eco:Sell All": null, // the front page's Sell All is the same sale
    "quests:Achievements": null, // inside Quests, with its count
};

export const firstLine = (t) =>
    String(t ?? "")
        .split("\n")[0]
        .replace(/§[\s\S]?/g, "")
        .trim();

export const placeKey = (modId, entry) => `${modId}:${firstLine(entry.text)}`;

// The entry as the menu shows it: its category, its order in that category, any relabel.
export function placeEntry(modId, entry) {
    const key = placeKey(modId, entry);
    if (!entry.custom && key in PLACE) {
        const p = PLACE[key];
        return p && { ...entry, ...p[2], group: p[0], order: p[1], key };
    }
    const known = (id) => PLAYER_GROUPS.some((g) => g.id === id);
    const own = !entry.custom && !known(entry.group) && MODULE_GROUP[modId];
    const id = own || (GROUP_ALIAS[entry.group] ?? entry.group);
    return { ...entry, group: known(id) ? id : "server", order: 99, key };
}

// Every entry this player may see, placed and sorted (unplaced ones keep registration order).
// `extra` is [modId, entry] pairs for buttons menus.js owns itself (Commands).
export function playerEntries(player, extra = []) {
    const out = [];
    for (const mod of getModules()) {
        const e = mod.playerMenu;
        if (e) for (const item of Array.isArray(e) ? e : [e]) out.push(placeEntry(mod.id, item));
    }
    for (const [modId, item] of extra) out.push(placeEntry(modId, item));
    return out.filter((e) => e && (e.visible?.(player) ?? true)).sort((a, b) => a.order - b.order);
}
