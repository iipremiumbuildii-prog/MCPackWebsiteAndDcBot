// crates/player.js - what players see: a crate's rewards with their chances, their virtual keys,
// "how to get keys", and the player-menu entry listing every crate.
import { isAdmin } from "../core/perm.js";
import { describeReward } from "../core/rewards.js";
import { menu } from "../core/ui.js";
import { openCrateAdmin } from "./admin.js";
import { chancePercent, MULTI_MAX, openVirtual } from "./open.js";
import { displayName, getCrate, getVirtualKeys, keyName, listCrates, virtualKeys } from "./store.js";

export const PREVIEW_BUTTONS = {
    openOne: (n) => `§aOpen with a virtual key (${n} left)`,
    openMany: (n) => `§aOpen ${n} virtual keys`,
    edit: "§6Edit this crate",
    close: "Close",
};

function pctText(p) {
    return `${p < 10 ? p.toFixed(1) : Math.round(p)}%`;
}

export function rewardLines(crate) {
    if (!crate.rewards.length) return "§7No rewards yet.";
    return crate.rewards.map((r) => `§8- §r${describeReward(r)} §8(${pctText(chancePercent(crate, r))})`).join("\n");
}

/**
 * The crate's own form. `at` = the crate block the player tapped ({ dimension, location }), which
 * is what lets virtual keys be spent here (or anywhere, if the crate allows remote opening).
 * @param {import("@minecraft/server").Player} player
 * @param {string} crateId
 * @param {{ at?: { dimension: any, location: any }, back?: Function }} [options]
 */
export function openPreview(player, crateId, { at, back } = {}) {
    const crate = getCrate(crateId);
    if (!crate) return undefined;
    const n = virtualKeys(player, crate.id);
    const here = !!at || crate.remoteOpen;
    const lines = [
        "§6Rewards",
        rewardLines(crate),
        "",
        `§7Your virtual ${keyName(crate)}s: §f${n}`,
        n > 0 && !here ? "§7Open them at the crate." : null,
        !at ? "§7Hold a key and use it on the crate to open it." : "§7Hold a key and use it on this crate to open it.",
        "",
        "§6How to get keys",
        `§7${crate.howTo}`,
    ];
    const many = Math.min(MULTI_MAX, n);
    const buttons = [
        here && n >= 1 && { text: PREVIEW_BUTTONS.openOne(n), run: () => openVirtual(player, crate.id, 1, at) },
        here && n >= 2 && { text: PREVIEW_BUTTONS.openMany(many), run: () => openVirtual(player, crate.id, many, at) },
        isAdmin(player) && { text: PREVIEW_BUTTONS.edit, run: () => openCrateAdmin(player, crate.id) },
        !back && { text: PREVIEW_BUTTONS.close },
    ];
    return menu(player, { title: displayName(crate), body: lines.filter((l) => l !== null).join("\n"), buttons, back });
}

export function openCratesPlayerMenu(player, back) {
    const crates = listCrates();
    const total = Object.values(getVirtualKeys(player)).reduce((s, v) => s + (Number(v) || 0), 0);
    const self = () => openCratesPlayerMenu(player, back);
    return menu(player, {
        title: "Crates",
        body: crates.length
            ? `§7Tap a crate to see what it can give. Your virtual keys: §f${total}`
            : "§7There are no crates on this server yet.",
        buttons: crates.map((c) => {
            const n = virtualKeys(player, c.id);
            return {
                text: `${displayName(c)}\n§8${n} virtual key${n === 1 ? "" : "s"}`,
                run: () => openPreview(player, c.id, { back: self }),
            };
        }),
        back,
    });
}
