// crates/player.js - what players see: a crate's rewards with their chances, their virtual keys,
// buying keys, entering a code, "how to get keys", and the player-menu entry listing every crate.
import { fmtMoney } from "../core/money.js";
import { isAdmin } from "../core/perm.js";
import { describeReward } from "../core/rewards.js";
import { menu } from "../core/ui.js";
import { openCrateAdmin } from "./admin.js";
import { BUY_AMOUNTS, buyButtonText, buyFlow } from "./buy.js";
import { buyKeysFlow, crateKeysForSale, KEYSHOP_BUTTONS, openKeyShop } from "./keyshop.js";
import { chancePercent, MULTI_MAX, openVirtual } from "./open.js";
import { enterCode } from "./redeem.js";
import {
    acceptsCodes, acceptsKeys, displayName, getCrate, getVirtualKeys, keyName, keysForSale, listCrates, virtualKeys,
} from "./store.js";

export const PREVIEW_BUTTONS = {
    openOne: (n) => `§aOpen with a virtual key\n§8${n} left`,
    openMany: (n) => `§aOpen ${n} virtual keys`,
    buy: buyButtonText,
    enterCode: "§bEnter a code",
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

function howToLines(crate, at) {
    const out = [];
    if (acceptsKeys(crate)) out.push(at ? "§7Hold a key and use it on this crate to open it." : "§7Hold a key and use it on the crate to open it.");
    if (acceptsCodes(crate)) out.push(`§7Have a code? Enter it here, or type §f/crate redeem ${crate.id}§7.`);
    return out;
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
    const soon = crate.comingSoon;
    const keys = acceptsKeys(crate);
    const n = keys ? virtualKeys(player, crate.id) : 0;
    const here = !!at || crate.remoteOpen;
    const again = () => openPreview(player, crateId, { at, back });
    const lines = [
        soon ? "§eComing soon! §7Here is what it will give:\n" : null,
        "§6Rewards",
        rewardLines(crate),
        "",
        keys ? `§7Your virtual ${keyName(crate)}s: §f${n}` : null,
        keys && n > 0 && !here && !soon ? "§7Open them at the crate." : null,
        keysForSale(crate) ? `§7Keys cost §a${fmtMoney(crate.keyPrice)}§7 each.` : null,
        ...(soon ? [] : howToLines(crate, at)),
        "",
        keys ? "§6How to get keys" : "§6How to get codes",
        `§7${crate.howTo}`,
    ];
    const many = Math.min(MULTI_MAX, n);
    const price = crate.keyPrice;
    const buttons = [
        !soon && acceptsCodes(crate) && { text: PREVIEW_BUTTONS.enterCode, run: () => enterCode(player, crate.id, at) },
        !soon && here && n >= 1 && { text: PREVIEW_BUTTONS.openOne(n), run: () => openVirtual(player, crate.id, 1, at) },
        !soon && here && n >= 2 && { text: PREVIEW_BUTTONS.openMany(many), run: () => openVirtual(player, crate.id, many, at) },
        // Back to this form afterwards (bought or not), so a key just bought can be opened at once.
        ...(keysForSale(crate)
            ? BUY_AMOUNTS.map((k) => ({
                  text: PREVIEW_BUTTONS.buy(k, price),
                  run: async () => {
                      await buyFlow(player, crate.id, k, price);
                      return again();
                  },
              }))
            : []),
        keysForSale(crate) && {
            text: KEYSHOP_BUTTONS.fromCrate,
            run: async () => {
                await buyKeysFlow(player, crate.id);
                return again();
            },
        },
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
        buttons: [
            ...crates.map((c) => {
                const n = virtualKeys(player, c.id);
                const sub = c.comingSoon ? "§8Coming soon" : acceptsKeys(c) ? `§8${n} virtual key${n === 1 ? "" : "s"}` : "§8Opens with a code";
                return {
                    text: `${displayName(c)}\n${sub}`,
                    run: () => openPreview(player, c.id, { back: self }),
                };
            }),
            // Last, so every crate keeps its place in the list.
            crateKeysForSale().length > 0 && { text: KEYSHOP_BUTTONS.open, run: () => openKeyShop(player, self) },
        ],
        back,
    });
}
