import { ItemStack, system, world } from "@minecraft/server";
import { command, listCommands, usageOf } from "./core/cmd.js";
import { onItemUseBefore, PRIORITY } from "./core/events.js";
import { getModules } from "./core/modules.js";
import { hasPermission, isAdmin, isBuilder, requireAdmin } from "./core/perm.js";
import { PLAYER_GROUPS, playerEntries } from "./core/playermenu.js";
import { DEFAULTS, setSetting, settings } from "./core/settings.js";
import { err, flow, info, menu, modal, ok } from "./core/ui.js";
import { parseCount } from "./core/util.js";
import { reportSale, sellContainer } from "./eco/sell.js";
import { offerWizardOnce, openWizard, panelWarning, setupDone } from "./wizard.js";
import { afterJoinCutscene } from "./cinema/play.js";
import { openAdminRoot } from "./menus_admin.js";

// The two hub menus. Each feature module contributes its own section through registerModule();
// this file only assembles them and owns the settings that belong to no single module.

// A module may expose one entry or a list of them.
function entries(kind) {
    const out = [];
    for (const mod of getModules()) {
        const e = mod[kind];
        if (!e) continue;
        for (const item of Array.isArray(e) ? e : [e]) out.push(item);
    }
    return out;
}

// Put a stack in the player's inventory, dropping whatever does not fit at their feet.
export function giveStackTo(player, stack) {
    const container = player.getComponent("minecraft:inventory")?.container;
    const left = container ? container.addItem(stack) : stack;
    if (left) player.dimension.spawnItem(left, player.location);
}

function give(player, typeId, amount = 1) {
    giveStackTo(player, new ItemStack(typeId, amount));
}

// Named give for the tools table, used by the Setup Wizard. Reports rather than throwing when the
// data pack did not ship the item.
export function giveTool(player, typeId, amount = 1) {
    try {
        give(player, typeId, amount);
        return true;
    } catch (e) {
        console.warn(`[SkyGen] could not give "${typeId}": ${e}`);
        err(player, `That item ("${typeId}") is not in this pack.`);
        return false;
    }
}

// ---------------------------------------------------------------------------------------------
// Player menu
// ---------------------------------------------------------------------------------------------

// The menu item sorts what the modules offer into the categories of core/playermenu.js (its PLACE
// table files every built-in entry, so modules never change for a re-sort). Commands is ours.
const COMMANDS_ENTRY = ["menus", { text: "Commands", icon: "textures/ui/chat_send", open: (p, back) => openHelp(p, back) }];

export function playerMenuEntries(player) {
    return playerEntries(player, [COMMANDS_ENTRY]);
}

function openGroup(player, group, back) {
    const again = () => openGroup(player, group, back);
    const list = playerMenuEntries(player).filter((e) => e.group === group.id);
    return menu(player, {
        title: group.text,
        buttons: list.map((e) => ({ text: e.text, icon: e.icon, run: () => e.open(player, again) })),
        back,
    });
}

// One tap from the menu item: the same sale as /sellall, so gen items only and eggs never.
function sellAllNow(player) {
    const container = player.getComponent("minecraft:inventory")?.container;
    if (!container) return err(player, "Your inventory could not be read.");
    return reportSale(player, sellContainer(player, container), (text) => err(player, text));
}

export function openPlayerMenu(player) {
    const back = () => openPlayerMenu(player);
    const s = settings();
    const all = playerMenuEntries(player);
    return menu(player, {
        title: s.serverName,
        body: `§7Welcome, §f${player.name}§7.`,
        buttons: [
            { text: "§a§lSell All§r\n§8sell all your gen items", icon: "textures/items/emerald", run: () => sellAllNow(player) },
            ...PLAYER_GROUPS.map((g) => ({ g, list: all.filter((e) => e.group === g.id) }))
                .filter(({ list }) => list.length)
                .map(({ g, list }) => ({
                    text: `§l${g.text}§r\n§8${g.about}`,
                    icon: g.icon,
                    // a category with one entry (My Plot, My Class) opens it straight away
                    run: () => (list.length === 1 ? list[0].open(player, back) : openGroup(player, g, back)),
                })),
            isBuilder(player) && {
                text: "§lWorldEdit",
                icon: "textures/ui/icon_recipe_construction",
                run: () => getModules().find((m) => m.id === "we")?.adminMenu?.open(player, back),
            },
            isAdmin(player) && {
                text: "§lAdmin Panel",
                icon: "textures/ui/op",
                run: () => openAdminPanel(player),
            },
        ],
    });
}

// ---------------------------------------------------------------------------------------------
// Admin panel
// ---------------------------------------------------------------------------------------------

// The categories, their layout table and the admin-only screens (Server Settings, Get Tools, Setup
// Guide) live in menus_admin.js; staff roles in staff/roles.js, WorldEdit limits in we/limits.js.
export function openAdminPanel(player) {
    return openAdminRoot(player, openHelp);
}

// ---------------------------------------------------------------------------------------------
// Help
// ---------------------------------------------------------------------------------------------

export function visibleCommands(player) {
    return listCommands()
        .filter((d) => hasPermission(player, d.permission ?? "any") && (d.visible?.(player) ?? true))
        .sort((a, b) => a.name.localeCompare(b.name));
}

function openHelp(player, back) {
    const groups = { any: [], builder: [], admin: [] };
    for (const d of visibleCommands(player)) groups[d.permission ?? "any"].push(d);
    const section = (title, list) =>
        list.length ? `§l§b${title}§r\n${list.map((d) => `§f${usageOf(d.name)}\n  §7${d.description}`).join("\n")}\n\n` : "";
    const body = section("Player", groups.any) + section("WorldEdit / Builder", groups.builder) + section("Admin", groups.admin);
    return menu(player, { title: "Commands", body: body || "§7No commands available.", buttons: [], back });
}

command(
    { name: "menu", description: "Open the SkyGen player menu" },
    (ctx) => flow(ctx.player, openPlayerMenu),
);

command(
    { name: "admin", description: "Open the SkyGen admin panel", permission: "admin" },
    (ctx) => flow(ctx.player, openAdminPanel),
);

command(
    { name: "setup", description: "Run the SkyGen Setup Wizard", permission: "admin" },
    (ctx) => flow(ctx.player, (player) => openWizard(player, undefined)),
);

command(
    {
        name: "commands", // (/help is the game's own)
        description: "List SkyGen commands",
        params: [{ name: "page", type: "int", optional: true }],
    },
    (ctx, page = 1) => {
        const all = visibleCommands(ctx.player);
        const pages = Math.max(1, Math.ceil(all.length / 8));
        const p = Math.min(Math.max(1, page), pages);
        const lines = all.slice((p - 1) * 8, p * 8).map((d) => `§f${usageOf(d.name)} §8- §7${d.description}`);
        ctx.player.sendMessage(`§8--- §bSkyGen commands §7(${p}/${pages}) §8---\n${lines.join("\n")}`);
    },
);

// ---------------------------------------------------------------------------------------------
// Items and first join
// ---------------------------------------------------------------------------------------------

onItemUseBefore(
    PRIORITY.TOOLS,
    (ev) => {
        const id = ev.itemStack?.typeId;
        if (id !== "sg:menu" && id !== "sg:admin_panel") return false;
        ev.cancel = true;
        const player = ev.source;
        // forms cannot be shown from the read-only before-event context
        system.run(() => flow(player, id === "sg:menu" ? openPlayerMenu : openAdminPanel));
        return true;
    },
    "menus.itemUse",
);

world.afterEvents.playerSpawn.subscribe((ev) => {
    if (!ev.initialSpawn) return;
    const player = ev.player;
    const s = settings();
    if (s.giveMenuItemOnJoin && !player.getDynamicProperty("sg:gotmenu")) {
        player.setDynamicProperty("sg:gotmenu", true);
        giveTool(player, "sg:menu");
    }
    if (!isAdmin(player)) {
        info(player, `Welcome to ${s.serverName}§r§7! Open the menu with §f/menu§7 or double-tap sneak.`);
        return;
    }
    // No chat lines for admins on join (the owner: "I dont want this popup when joining"). A world
    // nobody has set up still gets the wizard offered once, to the first admin in.
    offerWizardOnce(player, (p) => afterJoinCutscene(p, (q) => flow(q, (target) => openWizard(target, undefined))));
});

export { DEFAULTS };
