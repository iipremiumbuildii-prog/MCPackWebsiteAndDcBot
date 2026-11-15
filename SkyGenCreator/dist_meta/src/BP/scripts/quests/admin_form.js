// quests/admin_form.js - the details form shared by the quest and achievement editors, and small
// helpers both admin screens use.
import { BlockTypes } from "@minecraft/server";
import { requireAdmin } from "../core/perm.js";
import { describeRewards } from "../core/rewards.js";
import { err, modal } from "../core/ui.js";
import { parseCount } from "../core/util.js";
import { DEFAULT_RANKS } from "../eco/ranks.js";
import { MAX_IDS, MAX_TARGET, OBJECTIVES, PERIODS, PERIOD_LABEL, goalText, parseIds, parseRanks } from "./defs.js";

export const ADMIN_ICONS = {
    add: "textures/ui/color_plus",
    edit: "textures/items/book_writable",
    rewards: "textures/items/cake",
    delete: "textures/ui/trash_default",
    settings: "textures/ui/settings_glyph_color_2x",
    restore: "textures/ui/refresh",
    quests: "textures/ui/icon_book_writable",
    achievements: "textures/ui/permissions_op_crown",
    codes: "textures/items/name_tag",
    timer: "textures/ui/timer",
};

// A button action that re-checks admin at the moment it is tapped (a stale panel must not work
// for someone who was demoted while it was open).
export function adminOnly(player, fn) {
    return () => (requireAdmin(player) ? fn() : undefined);
}

function targetLabel(type) {
    if (type === "earn") return "Amount of money (1500, 10k, 2.5m)";
    if (type === "playtime") return "Minutes of play time (60 = one hour)";
    return `How many ${OBJECTIVES[type].unit}`;
}

const ID_HELP = {
    block: ["Only these blocks (ids, comma separated; empty = any block)", "oak_log, birch_log"],
    item: ["Only these foods/drinks (item ids, comma separated; empty = any)", "golden_apple, cooked_beef"],
    mob: ["Only these mobs (ids, comma separated; empty = any mob)", "zombie, skeleton"],
};

// The block (or item) in the player's hand, as a filter id; undefined when it does not fit.
function heldId(player, kind) {
    const stack = player.getComponent("minecraft:inventory")?.container?.getItem(player.selectedSlotIndex);
    if (!stack) return undefined;
    if (kind === "block") return BlockTypes.get(stack.typeId) ? stack.typeId : undefined;
    return stack.typeId;
}

// Ask for name / target / (period) / (ids) / (ranks) / enabled. Resolves to clean values, or
// undefined when the form was closed or something was wrong (the player has been told what).
export async function detailsForm(player, { title, type, def, quest }) {
    const o = OBJECTIVES[type];
    const kind = o.filter;
    const help = ID_HELP[kind];
    const res = await modal(player, {
        title,
        fields: [
            { key: "name", type: "text", label: "Name", value: def?.name ?? "", placeholder: quest ? "Gen Grinder" : "Rookie Miner" },
            { key: "target", type: "text", label: targetLabel(type), value: def ? String(def.target) : "", placeholder: "500" },
            quest && {
                key: "period",
                type: "dropdown",
                label: "How often",
                options: PERIODS.map((p) => PERIOD_LABEL[p]),
                value: Math.max(0, PERIODS.indexOf(def?.period ?? "daily")),
            },
            help && { key: "ids", type: "text", label: help[0], value: (def?.ids ?? []).join(", "), placeholder: help[1] },
            (kind === "block" || kind === "item") && { key: "hand", type: "toggle", label: "Also add the one I am holding", value: false },
            quest && {
                key: "ranks",
                type: "text",
                label: `Only for these ranks (rank ids, comma separated; empty = everyone). Ids: ${DEFAULT_RANKS.map((r) => r.id).join(", ")}`,
                value: (def?.ranks ?? []).join(", "),
            },
            { key: "enabled", type: "toggle", label: "Enabled", value: def ? def.enabled !== false : true },
        ],
    });
    if (!res || !requireAdmin(player)) return undefined;
    if (!res.name) return void err(player, "Give it a name.");
    const target = parseCount(res.target); // a whole count (or whole dollars for Earn)
    if (!Number.isFinite(target) || target < 1 || target > MAX_TARGET) return void err(player, `"${res.target}" is not a target - use a whole number from 1.`);
    let ids = [];
    if (kind) {
        const parsed = parseIds(res.ids, kind);
        if (parsed.bad.length) return void err(player, `Not a known ${kind} id: ${parsed.bad.join(", ")}`);
        ids = parsed.ids;
        if (res.hand) {
            const held = heldId(player, kind);
            if (!held) return void err(player, kind === "block" ? "What you are holding is not a block." : "You are not holding anything.");
            if (!ids.includes(held)) ids.push(held);
        }
        if (ids.length > MAX_IDS) return void err(player, `At most ${MAX_IDS} ids.`);
    }
    return {
        name: res.name,
        target,
        period: quest ? PERIODS[res.period] ?? "daily" : undefined,
        ids,
        ranks: quest ? parseRanks(res.ranks) : [],
        enabled: !!res.enabled,
    };
}

// Summary block for a quest or achievement screen.
export function summaryOf(def, quest) {
    const lines = [`§7Objective: §f${goalText(def)}`];
    if (quest) {
        lines.push(`§7How often: §f${PERIOD_LABEL[def.period] ?? def.period}`);
        lines.push(`§7Ranks: §f${def.ranks?.length ? def.ranks.join(", ") : "everyone"}`);
    }
    lines.push(`§7Status: ${def.enabled === false ? "§cdisabled" : "§aenabled"}`);
    lines.push(`§7Rewards: ${def.rewards?.length ? describeRewards(def.rewards) : "§cnone yet - add some"}`);
    return lines.join("\n");
}
