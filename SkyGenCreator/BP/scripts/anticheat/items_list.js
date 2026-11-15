// anticheat/items_list.js - the Illegal Items check's own small screen: the families of the default
// list are toggles on the check's settings (drawn by the core menu); here an admin adds any other item
// id to remove ("extra"), or an id that must never be removed even when its family is on ("allow").
// Both lists are part of the check's config (core.js setCheckCfg), so Reset to Defaults clears them.
import { ItemTypes } from "@minecraft/server";
import { requireAdmin } from "../core/perm.js";
import { clip, err, menu, modal, ok } from "../core/ui.js";
import { withNamespace } from "../core/util.js";
import { checkCfg, setCheckCfg } from "./core.js";
import { packMemory } from "./items_pack.js";
import { ILLEGAL, isPackItemId, refreshPackItems } from "./items_scan.js";

export const LIST_MAX = 60; // per list: far more than a server needs, small enough for one form
const ID_RE = /^[a-z0-9_.-]+:[a-z0-9_./-]+$/;
const LISTS = { extra: "§cremoved", allow: "§aalways allowed" };

const short = (id) => String(id).replace(/^minecraft:/, "");

/** Add (or move) an id to one list; returns an error text or "" when done. */
export function addListedId(id, list) {
    const full = withNamespace(String(id ?? "").trim());
    if (!ID_RE.test(full)) return `"${id}" is not an item id (like minecraft:tnt or tnt).`;
    if (!ItemTypes.get(full)) return `The game has no item "${full}".`;
    if (!(list in LISTS)) return "Unknown list.";
    const cfg = checkCfg(ILLEGAL);
    const other = list === "extra" ? "allow" : "extra";
    const mine = (cfg[list] ?? []).filter((x) => x !== full);
    if (mine.length >= LIST_MAX) return `That list is full (${LIST_MAX}).`;
    setCheckCfg(ILLEGAL, { [list]: [...mine, full], [other]: (cfg[other] ?? []).filter((x) => x !== full) });
    refreshPackItems();
    return "";
}

export function removeListedId(id, list) {
    const cfg = checkCfg(ILLEGAL);
    setCheckCfg(ILLEGAL, { [list]: (cfg[list] ?? []).filter((x) => x !== id) });
}

const SHOW_GIVEN = 12;

function body(cfg) {
    const extra = cfg.extra ?? [];
    const allow = cfg.allow ?? [];
    const removed = new Set(extra);
    const given = packMemory().filter((id) => !removed.has(id));
    const givenText = given.length ? `${given.slice(0, SHOW_GIVEN).map(short).join(", ")}${given.length > SHOW_GIVEN ? ` +${given.length - SHOW_GIVEN} more` : ""}` : "none";
    return [
        "§7The default families (command blocks, barrier, bedrock...) are the toggles under Edit Settings.",
        "§7Here: any other item to take away, and items never taken away even when their family is on.",
        "§7Gen products, gen eggs and anything a kit, crate, shop or reward hands out - or ever did - are never taken.",
        "§7Put such an item on the removed list to take it again once nothing hands it out any more.",
        "",
        `§fRemoved too: §7${extra.length ? extra.map(short).join(", ") : "none"}`,
        `§fAlways allowed: §7${allow.length ? allow.map(short).join(", ") : "none"}`,
        `§fHanded out by the pack: §7${givenText}`,
    ].join("\n");
}

async function askList(player, title, fields) {
    const res = await modal(player, {
        title,
        fields: [...fields, { key: "list", type: "dropdown", label: "§fPut it on", options: ["Remove it from players", "Never remove it"], value: 0 }],
        submit: "Add",
    });
    return res && requireAdmin(player) ? res : undefined;
}

function report(player, id, list, problem) {
    if (problem) return err(player, problem);
    const full = withNamespace(id);
    const note = list === "extra" && isPackItemId(full) ? " A pack feature hands it out, so it stays while it does." : "";
    return ok(player, `${short(full)} is now ${list === "extra" ? "removed from players" : "always allowed"}.${note}`);
}

async function addById(player, back) {
    const res = await askList(player, "Add an Item", [{ key: "id", type: "text", label: "§fItem id\n§7minecraft:tnt, or just tnt", placeholder: "minecraft:tnt" }]);
    if (res) {
        const list = res.list === 1 ? "allow" : "extra";
        report(player, res.id, list, addListedId(res.id, list));
    }
    return back();
}

async function addHeld(player, back) {
    const inv = player.getComponent("minecraft:inventory")?.container;
    const held = inv?.getItem(player.selectedSlotIndex);
    if (!held) {
        err(player, "Hold the item you want to add first.");
        return back();
    }
    const res = await askList(player, "Add Held Item", []);
    if (res) {
        const list = res.list === 1 ? "allow" : "extra";
        report(player, held.typeId, list, addListedId(held.typeId, list));
    }
    return back();
}

/** The screen: add by id, add the held item, and every listed id (tap to take it off its list). */
export function openItemList(player, back) {
    if (!requireAdmin(player)) return undefined;
    const again = () => openItemList(player, back);
    const cfg = checkCfg(ILLEGAL);
    const entry = (id, list) => ({
        text: `${clip(short(id))}\n§8${list === "extra" ? "removed" : "allowed"} - tap to drop`,
        run: () => {
            if (!requireAdmin(player)) return undefined;
            removeListedId(id, list);
            ok(player, `${short(id)} is off the ${list === "extra" ? "removed" : "always allowed"} list.`);
            return again();
        },
    });
    return menu(player, {
        title: "Illegal Item List",
        body: body(cfg),
        buttons: [
            { text: "§lAdd an Item§r\n§8type its id", icon: "textures/ui/color_plus", run: () => (requireAdmin(player) ? addById(player, again) : undefined) },
            { text: "§lAdd Held Item§r\n§8the item in your hand", icon: "textures/ui/icon_recipe_item", run: () => (requireAdmin(player) ? addHeld(player, again) : undefined) },
            ...(cfg.extra ?? []).map((id) => entry(id, "extra")),
            ...(cfg.allow ?? []).map((id) => entry(id, "allow")),
        ],
        back,
    });
}
