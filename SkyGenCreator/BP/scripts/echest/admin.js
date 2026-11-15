// echest/admin.js - Admin > Players & Staff > Ender Chest Slots: on/off, starting slots, base price,
// growth, closing the chest on a click, a player's unlocked count, and the price table.
// Turning it OFF takes every lock item out (online players now, the rest when they join) and never
// touches anything else in an ender chest. Lowering a player's count locks the slots above it; items
// already in them are moved to free space, or stay until the player takes them out.
import { world } from "@minecraft/server";
import { fmtMoney } from "../core/money.js";
import { requireAdmin } from "../core/perm.js";
import { confirm, err, menu, modal, ok } from "../core/ui.js";
import { parseAmount } from "../core/util.js";
import { echestCfg, LIMITS, priceTable, resetEchestCfg, setEchestCfg, setUnlockedCount, unlockedCount } from "./config.js";
import { SLOTS } from "./ids.js";
import { syncPlayer } from "./slots.js";

/** Every online player's ender chest made to match the settings (after an admin change). */
export function syncAll() {
    const cfg = echestCfg();
    for (const p of world.getAllPlayers()) syncPlayer(p, cfg);
}

/** The price table as text lines (also printed by the tests). */
export function priceTableText(cfg = echestCfg()) {
    let total = 0;
    const lines = priceTable(cfg).map(({ slot, price }) => {
        total += price;
        return `§fSlot ${slot}: §a${fmtMoney(price)}`;
    });
    lines.push(`§7All ${SLOTS - cfg.start} slots: ${fmtMoney(total)}`);
    return lines;
}

/** Parse the growth field: "1.4", "1.4x" or "40%" (= 1.4). NaN when it is not a number. */
export function parseGrowth(text) {
    const t = String(text ?? "").trim().toLowerCase();
    const pct = /^(\d+(?:\.\d+)?)\s*%$/.exec(t);
    if (pct) return 1 + Number(pct[1]) / 100;
    const m = /^(\d+(?:\.\d+)?)\s*x?$/.exec(t);
    return m ? Number(m[1]) : NaN;
}

async function editSettings(player, back) {
    const cfg = echestCfg();
    const res = await modal(player, {
        title: "Ender Chest Settings",
        fields: [
            { key: "enabled", type: "toggle", label: "§fLocked slots on\n§7Off = every slot open, all lock items removed (no items lost)", value: cfg.enabled },
            { key: "start", type: "slider", label: "§fStarting slots", min: 0, max: SLOTS, value: cfg.start },
            { key: "base", type: "text", label: "§fPrice of the first slot to buy", placeholder: "1000", value: String(cfg.base) },
            { key: "growth", type: "text", label: "§fEach next slot costs x times the last\n§71.4 = +40%, 1 = all the same price", placeholder: "1.4", value: String(cfg.growth) },
            { key: "closeChest", type: "toggle", label: "§fClicking a lock closes the ender chest\n§7Off = the confirm waits until they close it", value: cfg.closeChest },
        ],
        submit: "Save",
    });
    if (!res || !requireAdmin(player)) return back();
    const base = parseAmount(res.base);
    const growth = parseGrowth(res.growth);
    if (!Number.isFinite(base) || base < LIMITS.baseMin || base > LIMITS.baseMax || base !== Math.round(base)) {
        err(player, `The first price must be a whole amount from ${fmtMoney(LIMITS.baseMin)} to ${fmtMoney(LIMITS.baseMax)}.`);
        return back();
    }
    if (!Number.isFinite(growth) || growth < LIMITS.growthMin || growth > LIMITS.growthMax) {
        err(player, `The growth must be from ${LIMITS.growthMin} to ${LIMITS.growthMax} (like 1.4).`);
        return back();
    }
    setEchestCfg({ enabled: !!res.enabled, start: res.start, base, growth, closeChest: !!res.closeChest });
    syncAll();
    ok(player, res.enabled ? "Ender chest settings saved." : "Locked slots are OFF - every lock item was taken out.");
    return back();
}

async function setPlayerSlots(player, back) {
    const players = world.getAllPlayers();
    if (!players.length) return back();
    const cfg = echestCfg();
    const res = await modal(player, {
        title: "Set a Player's Slots",
        fields: [
            { key: "who", type: "dropdown", label: "§fPlayer (online)", options: players.map((p) => `${p.name} (${unlockedCount(p, cfg)})`), value: 0 },
            { key: "n", type: "slider", label: `§fUnlocked slots\n§7Never fewer than the ${cfg.start} starting slots`, min: cfg.start, max: SLOTS, value: cfg.start },
        ],
        submit: "Set",
    });
    if (!res || !requireAdmin(player)) return back();
    const target = players[res.who];
    if (!target?.isValid) {
        err(player, "That player left.");
        return back();
    }
    setUnlockedCount(target, res.n);
    syncPlayer(target);
    ok(player, `${target.name} now has ${unlockedCount(target)}/${SLOTS} ender chest slots.`);
    return back();
}

export function openEchestAdmin(player, back) {
    if (!requireAdmin(player)) return undefined;
    const again = () => openEchestAdmin(player, back);
    const cfg = echestCfg();
    const body = [
        cfg.enabled ? "§aLocked slots are ON." : "§cLocked slots are OFF - every slot is open.",
        `§fPlayers start with §e${cfg.start}§f slots; the rest cost ${fmtMoney(cfg.base)} rising x${cfg.growth} a slot.`,
        "",
        ...priceTableText(cfg),
    ].join("\n");
    return menu(player, {
        title: "Ender Chest Slots",
        body,
        buttons: [
            { text: "Settings\n§8on/off, start, prices", icon: "textures/ui/settings_glyph_color_2x", run: () => editSettings(player, again) },
            { text: "Set a Player's Slots\n§8online players", icon: "textures/ui/permissions_member_star", run: () => setPlayerSlots(player, again) },
            {
                text: "Reset to Defaults\n§8$1,000 x1.4, 3 slots",
                icon: "textures/ui/refresh_light",
                run: async () => {
                    if (await confirm(player, "Reset Settings", "Back to the default prices and 3 starting slots? Players keep the slots they bought.", "Reset")) {
                        if (!requireAdmin(player)) return undefined;
                        resetEchestCfg();
                        syncAll();
                        ok(player, "Ender chest settings are back to the defaults.");
                    }
                    return again();
                },
            },
        ],
        back,
    });
}
