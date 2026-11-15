// bosses/gates_admin.js - Admin > Classes & PvP > Bosses > Boss Gates: place a boss's gate in front of you
// (no typed coordinates), remove one (the nearest within REMOVE_RADIUS, or from the list), set a gate's
// challenge cost (its boss's summon item, the default, or money) and cooldown, and lift the one-gate-per-boss
// limit. Every action re-checks admin rights when it is tapped (core/perm.js requireAdmin).
import { requireAdmin } from "../core/perm.js";
import { confirm, err, menu, modal, ok } from "../core/ui.js";
import { fmtMoney } from "../core/money.js";
import { bossById } from "./data.js";
import { forgetGate } from "./gates_challenge.js";
import { bossOf, COOLDOWN_MAX, COST_MAX, forwardOf, GATES, gateOfBoss } from "./gates_data.js";
import {
    allowMore,
    costOf,
    gateById,
    gateEntity,
    gatesOfBoss,
    placeGate,
    REMOVE_RADIUS,
    removeGate,
    removeNearest,
    setAllowMore,
    setGateCost,
} from "./gates_store.js";

export const GATE_ICON = "textures/items/ender_eye";
const DIM_NAMES = { "minecraft:overworld": "Overworld", "minecraft:nether": "Nether", "minecraft:the_end": "The End" };
const FACING = { "0,1": "south", "0,-1": "north", "1,0": "east", "-1,0": "west" };

const at = (g) => `${Math.floor(g.x)}, ${g.y}, ${Math.floor(g.z)}`;
const facing = (rot) => {
    const f = forwardOf(rot);
    return FACING[`${Math.round(f.x)},${Math.round(f.z)}`] ?? `${Math.round(rot)} degrees`;
};

function costLabel(g) {
    const c = costOf(g);
    return c.mode === "money" ? `${fmtMoney(c.money)}` : `1x ${gateOfBoss(g.boss)?.itemName ?? "summon item"}`;
}

export function openGatesAdmin(player, back) {
    const again = () => openGatesAdmin(player, back);
    const admin = (fn) => () => (requireAdmin(player) ? fn() : undefined);
    const more = allowMore();
    return menu(player, {
        title: "Boss Gates",
        body:
            "§7A boss gate is a big, unkillable shrine. Players tap it for the boss's lore, health, drops and top slayers, and " +
            "can §fChallenge§7 it: that costs one of the boss's summon items (or the money you set for that gate) and the boss " +
            "comes out of the portal, ready to fight. Class drops, the 3% floor and the void / lava rules work as for any boss.\n\n" +
            "§fPlace a gate:§7 stand where players should face it, look the way it should stand, and pick the boss, then " +
            "§fPlace Here§7 - it appears a few blocks in front of you, facing you. Keep the space in front of it clear and floored: " +
            "that is where the boss comes out. A gate that goes missing is put back when a player comes near.\n\n" +
            `§fMore gates per boss: ${more ? "§aon" : "§coff"}`,
        buttons: [
            ...GATES.map((spec) => {
                const n = gatesOfBoss(spec.boss).length;
                const boss = bossOf(spec);
                return {
                    text: `${boss.name}\n§7${n ? `${n} placed` : "not placed yet"}`,
                    icon: boss.icon,
                    run: admin(() => openBossGates(player, spec, again)),
                };
            }),
            {
                text: `Remove Nearest\n§7within ${REMOVE_RADIUS} blocks`,
                icon: "textures/ui/trash_default",
                run: admin(async () => {
                    const res = removeNearest(player);
                    if (res.ok) ok(player, `Removed the ${res.name}.`);
                    else err(player, res.msg);
                    return again();
                }),
            },
            {
                text: `More Gates: ${more ? "on" : "off"}\n§7${more ? "tap: one per boss" : "tap: allow several"}`,
                icon: "textures/ui/color_plus",
                run: admin(() => {
                    const now = setAllowMore(!more);
                    ok(player, now ? "Several gates per boss are allowed now." : "One gate per boss again (gates already placed stay).");
                    return again();
                }),
            },
        ],
        back,
    });
}

/** One boss's gates: Place Here, and each placed gate. */
export function openBossGates(player, spec, back) {
    const again = () => openBossGates(player, spec, back);
    const admin = (fn) => () => (requireAdmin(player) ? fn() : undefined);
    const list = gatesOfBoss(spec.boss);
    const full = list.length > 0 && !allowMore();
    const lines = list.map(
        (g) => `§f${g.id}§7 at ${at(g)} (${DIM_NAMES[g.dim] ?? g.dim}), facing ${facing(g.rot)} - ${costLabel(g)}, ${costOf(g).cooldown}s cooldown`,
    );
    return menu(player, {
        title: spec.name,
        body: `§7${spec.lore}\n\n${lines.length ? lines.join("\n") : "§7Not placed yet."}`,
        buttons: [
            {
                text: full ? "Place Here\n§7one is placed already" : "Place Here\n§7in front of you",
                icon: "textures/ui/color_plus",
                run: admin(() => {
                    const res = placeGate(player, spec.boss);
                    if (!res.ok) return err(player, res.msg);
                    ok(player, `The ${spec.name} stands at ${at(res.gate)}, facing you. Players tap it to open it.`);
                    if (res.note) err(player, res.note);
                    return undefined;
                }),
            },
            ...list.map((g) => ({ text: `Gate ${g.id}\n§7${at(g)}`, icon: GATE_ICON, run: admin(() => openGateEdit(player, g, again)) })),
        ],
        back,
    });
}

/** One gate: its place and cost, Cost & Cooldown, Remove. */
export function openGateEdit(player, gate, back) {
    const g = gateById(gate?.id);
    if (!g) {
        err(player, "That gate is gone.");
        return back?.();
    }
    const spec = gateOfBoss(g.boss);
    const again = () => openGateEdit(player, g, back);
    const admin = (fn) => () => (requireAdmin(player) ? fn() : undefined);
    const c = costOf(g);
    const standing = !!gateEntity(g);
    return menu(player, {
        title: `${spec.name} (${g.id})`,
        body:
            `§7At §f${at(g)}§7 in the ${DIM_NAMES[g.dim] ?? g.dim}, facing ${facing(g.rot)}.\n` +
            `§7Challenge cost: §f${costLabel(g)}\n§7Cooldown: §f${c.cooldown}s\n` +
            (standing ? "§aThe gate is standing." : "§eThe gate is not loaded (or missing): it is put back when a player comes near."),
        buttons: [
            { text: "Cost & Cooldown\n§7summon item or money", icon: "textures/ui/settings_glyph_color_2x", run: admin(() => editCost(player, g, again)) },
            {
                text: "Remove Gate\n§7takes it away",
                icon: "textures/ui/trash_default",
                run: admin(async () => {
                    if (!(await confirm(player, spec.name, `Remove the ${spec.name} at ${at(g)}?`, "Remove"))) return again();
                    if (!requireAdmin(player)) return undefined;
                    removeGate(g.id);
                    forgetGate(g.id);
                    ok(player, `Removed the ${spec.name}.`);
                    return back?.();
                }),
            },
        ],
        back,
    });
}

async function editCost(player, g, back) {
    const spec = gateOfBoss(g.boss);
    const c = costOf(g);
    const res = await modal(player, {
        title: `${spec.name}: cost`,
        fields: [
            {
                key: "mode",
                type: "dropdown",
                label: "What a challenge costs",
                options: [`One ${spec.itemName} (default)`, "Money (the amount below)"],
                value: c.mode === "money" ? 1 : 0,
            },
            { key: "money", type: "text", label: `Money cost (0-${COST_MAX})\n§7Only used when the cost is Money. 0 = free.`, placeholder: "5000", value: String(c.money) },
            {
                key: "cooldown",
                type: "text",
                label: `Cooldown between challenges, seconds (0-${COOLDOWN_MAX})\n§7Counted from each challenge, for everyone.`,
                placeholder: "60",
                value: String(c.cooldown),
            },
        ],
        submit: "Save",
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const money = res.money === "" ? undefined : Number(res.money);
    const cooldown = res.cooldown === "" ? undefined : Number(res.cooldown);
    const next = setGateCost(g.id, {
        mode: res.mode === 1 ? "money" : "item",
        money: Number.isFinite(money) ? money : undefined,
        cooldown: Number.isFinite(cooldown) ? cooldown : undefined,
    });
    if (!next) {
        err(player, "That gate is gone.");
        return undefined;
    }
    const boss = bossById(g.boss);
    ok(player, `${boss?.name ?? spec.name}'s gate: a challenge costs ${costLabel(g)}, ${next.cooldown}s cooldown.`);
    return back();
}
