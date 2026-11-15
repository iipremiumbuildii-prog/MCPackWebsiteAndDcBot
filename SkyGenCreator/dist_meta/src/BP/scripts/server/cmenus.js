// server/cmenus.js - custom menus the owner builds in game (the editor is cmenus_edit.js).
// A menu is a title, body text and buttons. A button can run commands as the server
// (core/rewards.js runRewardCommand, "{player}" = the tapper), open another custom menu, teleport to
// a warp (world/warps.js, warm-up and combat rules included), or open a built-in screen. Buttons can
// be locked to a rank and above. A menu can sit in the player menu and/or open from an item that
// carries the hidden lore line "§8#menu:<id>", from /cmenu <id>, or from a command block / NPC with
// /scriptevent sg:openmenu <id>.
import { system, world } from "@minecraft/server";
import { Store } from "../core/db.js";
import { onItemUseBefore, PRIORITY, safe } from "../core/events.js";
import { getModule } from "../core/modules.js";
import { isAdmin } from "../core/perm.js";
import { runRewardCommand } from "../core/rewards.js";
import { err, flow, menu } from "../core/ui.js";
import { getRank, listRanks, openRanks } from "../eco/ranks.js";
import { reportSale, sellContainer } from "../eco/sell.js";
import { openShop } from "../eco/shop.js";
import { openPlotsMenu } from "../plots/menu.js";
import { getWarp, openWarpsPlayerMenu, requestTeleport } from "../world/warps.js";
import { fill } from "./common.js";
import { openNickMenu } from "./nick.js";
import { openPrestige } from "./prestige.js";

export const MENU_LORE = "§8#menu:";
export const BUTTON_TYPES = ["command", "menu", "warp", "screen", "none"];
export const MAX_BUTTONS = 24;

function sellAll(player) {
    const container = player.getComponent("minecraft:inventory")?.container;
    if (!container) return err(player, "Your inventory could not be read.");
    return reportSale(player, sellContainer(player, container), (text) => err(player, text));
}

// Screens a button may open. `module` screens belong to a feature module that may not be installed:
// they are offered only when that module registered a player-menu entry.
export const SCREENS = [
    { id: "shop", name: "Shop", open: (p, back) => openShop(p, back) },
    { id: "sellall", name: "Sell all", open: (p) => sellAll(p) },
    { id: "ranks", name: "Ranks", open: (p, back) => openRanks(p, back) },
    { id: "prestige", name: "Prestige", open: (p, back) => openPrestige(p, back) },
    { id: "plots", name: "Plots", open: (p, back) => openPlotsMenu(p, back) },
    { id: "warps", name: "Warp list", open: (p, back) => openWarpsPlayerMenu(p, back) },
    { id: "nick", name: "Nickname", open: (p, back) => openNickMenu(p, back) },
    { id: "crates", name: "Crates", module: "crates" },
    { id: "quests", name: "Quests", module: "quests" },
    { id: "market", name: "Market", module: "market" },
];

function moduleEntry(id) {
    const e = getModule(id)?.playerMenu;
    return Array.isArray(e) ? e[0] : e;
}

export function availableScreens() {
    return SCREENS.filter((s) => !s.module || moduleEntry(s.module));
}

export function openScreen(player, id, back) {
    const s = SCREENS.find((x) => x.id === id);
    if (!s) return err(player, `That screen ("${id}") does not exist.`);
    if (s.module) {
        const entry = moduleEntry(s.module);
        if (!entry) return err(player, `${s.name} is not installed on this server.`);
        return entry.open(player, back);
    }
    return s.open(player, back);
}

// menus: { [id]: { id, title, body, icon, player (in the player menu), group, buttons: [...] } }
// button: { text, icon, type, commands: [], target, msg, rank }
const store = new Store("server_menus", () => ({ menus: {} }));

export function menusData() {
    return store.data.menus;
}

export function getCustomMenu(id) {
    return store.data.menus[String(id ?? "").toLowerCase()];
}

export function saveMenus() {
    store.save();
}

// ---------------------------------------------------------------------------------------------
// Rank locks
// ---------------------------------------------------------------------------------------------

export function rankName(id) {
    return listRanks().find((r) => r.id === id)?.name ?? id;
}

// A lock naming a rank that was since deleted stays locked: the button might hand out anything.
export function meetsRank(player, lockId) {
    if (!lockId || isAdmin(player)) return true;
    const ladder = listRanks();
    const need = ladder.findIndex((r) => r.id === lockId);
    if (need < 0) return false;
    return ladder.findIndex((r) => r.id === getRank(player).id) >= need;
}

// ---------------------------------------------------------------------------------------------
// Opening a menu and pressing a button
// ---------------------------------------------------------------------------------------------

function buttonLabel(player, b) {
    const text = fill(b.text || "Button", { player: player.name });
    return meetsRank(player, b.rank) ? text : `${text}\n§c(${rankName(b.rank)}§r§c rank)`;
}

export function pressButton(player, b, again) {
    if (!meetsRank(player, b.rank)) {
        err(player, `That needs the ${rankName(b.rank)}§r§c rank or higher.`);
        return again?.();
    }
    if (b.msg) player.sendMessage(fill(b.msg, { player: player.name }));
    switch (b.type) {
        case "command": {
            const list = (b.commands ?? []).filter(Boolean);
            let ran = 0;
            for (const c of list) if (runRewardCommand(player, c)) ran++;
            if (list.length && !ran) err(player, "That button's command could not run - tell an admin.");
            return undefined;
        }
        case "menu":
            return openCustomMenu(player, b.target, again);
        case "warp": {
            const w = getWarp(b.target);
            if (!w) return err(player, `The warp "${b.target}" does not exist any more.`);
            return requestTeleport(player, w, w.name ?? b.target);
        }
        case "screen":
            return openScreen(player, b.target, again);
        default:
            return undefined;
    }
}

export function openCustomMenu(player, id, back) {
    const m = getCustomMenu(id);
    if (!m) return err(player, `There is no menu called "${id}".`);
    const again = () => openCustomMenu(player, m.id, back);
    return menu(player, {
        title: fill(m.title || m.id, { player: player.name }),
        body: m.body ? fill(m.body, { player: player.name }) : undefined,
        buttons: (m.buttons ?? []).map((b) => ({
            text: buttonLabel(player, b),
            icon: b.icon || undefined,
            run: () => pressButton(player, b, again),
        })),
        back,
    });
}

// Entries for the player menu (server/index.js exposes these through a playerMenu getter, so a menu
// the owner just ticked shows up the next time anyone opens the menu).
export function customPlayerEntries() {
    return Object.values(store.data.menus)
        .filter((m) => m.player)
        .map((m) => ({
            text: m.title || m.id,
            icon: m.icon || undefined,
            group: m.group || "server",
            custom: true, // placed by its own group, never by a built-in entry's title

            open: (p, back) => openCustomMenu(p, m.id, back),
        }));
}

// ---------------------------------------------------------------------------------------------
// Items bound to a menu
// ---------------------------------------------------------------------------------------------

export function menuIdOnItem(stack) {
    if (!stack) return undefined;
    const line = stack.getLore().find((l) => l.startsWith(MENU_LORE));
    return line ? line.slice(MENU_LORE.length) : undefined;
}

function heldSlot(player) {
    const container = player.getComponent("minecraft:inventory")?.container;
    return { container, slot: player.selectedSlotIndex, stack: container?.getItem(player.selectedSlotIndex) };
}

// Add (or replace) the hidden last lore line on the item in the player's hand. { ok } | { ok: false, error }
export function bindHeldItem(player, id) {
    const { container, slot, stack } = heldSlot(player);
    if (!stack) return { ok: false, error: "Hold the item that should open the menu." };
    const lore = stack.getLore().filter((l) => !l.startsWith(MENU_LORE));
    if (lore.length >= 20) return { ok: false, error: "That item already has the most lore lines an item can carry." };
    lore.push(`${MENU_LORE}${id}`);
    stack.setLore(lore);
    container.setItem(slot, stack);
    return { ok: true };
}

export function unbindHeldItem(player) {
    const { container, slot, stack } = heldSlot(player);
    if (!stack || !menuIdOnItem(stack)) return false;
    stack.setLore(stack.getLore().filter((l) => !l.startsWith(MENU_LORE)));
    container.setItem(slot, stack);
    return true;
}

// Using a bound item opens its menu. After the WorldEdit wand and the menu item (PRIORITY.TOOLS),
// so an admin who binds a menu to one of those does not break the tool.
onItemUseBefore(
    PRIORITY.TOOLS + 5,
    (ev) => {
        const id = menuIdOnItem(ev.itemStack);
        if (!id) return false;
        ev.cancel = true;
        const player = ev.source;
        // forms cannot be shown from the read-only before-event context
        system.run(() => flow(player, (p) => openCustomMenu(p, id, undefined)));
        return true;
    },
    "server.menuItem",
);

// /scriptevent sg:openmenu <id> - from a command block (/execute as @p ...) or an NPC button (the
// player who pressed it is the initiator). Opening a menu grants nothing by itself: every button
// still checks its own rank lock.
function onScriptEvent(ev) {
    if (ev.id !== "sg:openmenu") return;
    const who = [ev.initiator, ev.sourceEntity].find((e) => e?.typeId === "minecraft:player");
    if (!who) return;
    const player = world.getAllPlayers().find((p) => p.id === who.id);
    if (player) flow(player, (p) => openCustomMenu(p, ev.message.trim(), undefined));
}

export function initMenus() {
    system.afterEvents.scriptEventReceive.subscribe(safe("server.scriptevent", onScriptEvent), { namespaces: ["sg"] });
}
