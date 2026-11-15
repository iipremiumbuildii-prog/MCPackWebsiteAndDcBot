// bosses/gates_admin.js - Admin > Classes & PvP > Bosses > Boss Gates: place a boss's gate in front of you
// (no typed coordinates), set up each boss's ARENA (gates_arena_admin.js), remove gates (the nearest one,
// one from its screen, or all of them), set a gate's price, cooldown and "Bring nearby players", and lift
// the one-gate-per-boss limit. Every action re-checks admin rights when it is tapped (core/perm.js).
import { requireAdmin } from "../core/perm.js";
import { confirm, err, menu, modal, ok } from "../core/ui.js";
import { fmtMoney } from "../core/money.js";
import { bossById } from "./data.js";
import { arenaLine, openArenaAdmin } from "./gates_arena_admin.js";
import { bossOf, COOLDOWN_MAX, COST_MAX, forwardOf, GATES, gateOfBoss } from "./gates_data.js";
import { REMOVE_RADIUS, removeAllGates, removeGate, removeNearest } from "./gates_remove.js";
import { allGates, allowMore, costOf, defaultPrice, gateById, gateEntity, gatesOfBoss, placeGate, setAllowMore, setGateCost } from "./gates_store.js";

export const GATE_ICON = "textures/items/ender_eye";
const DIM_NAMES = { "minecraft:overworld": "Overworld", "minecraft:nether": "Nether", "minecraft:the_end": "The End" };
const FACING = { "0,1": "south", "0,-1": "north", "1,0": "east", "-1,0": "west" };

const at = (g) => `${Math.floor(g.x)}, ${Math.floor(g.y)}, ${Math.floor(g.z)}`;
const facing = (rot) => {
    const f = forwardOf(rot);
    return FACING[`${Math.round(f.x)},${Math.round(f.z)}`] ?? `${Math.round(rot)} degrees`;
};
const priceLabel = (g) => {
    const p = costOf(g).price;
    return p > 0 ? fmtMoney(p) : "free";
};

export function openGatesAdmin(player, back) {
    const again = () => openGatesAdmin(player, back);
    const admin = (fn) => () => (requireAdmin(player) ? fn() : undefined);
    const more = allowMore();
    return menu(player, {
        title: "Boss Gates",
        body:
            "§7A boss gate is a big, unkillable shrine. Players tap it for the boss's lore, health, drops and top slayers, and " +
            "can §fChallenge§7 it for the gate's price in money: they are teleported to that boss's §farena§7 and the boss " +
            "comes out there after a short countdown. Class drops, the 3% floor and the void / lava rules work as for any boss.\n\n" +
            "§fSet up a boss:§7 pick it, then §fArena§7 - stand where players should land and tap Set arena spawn here, then " +
            "stand where the boss should appear and tap Set boss spawn here.\n" +
            "§fPlace a gate:§7 pick the boss, look the way it should stand, tap §fPlace Here§7 - it appears a few blocks in " +
            "front of you, facing you.\n" +
            "§fRemove a gate:§7 tap it and pick Remove Gate, or stand next to it and use Remove Nearest.\n\n" +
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
                run: admin(() => {
                    const res = removeNearest(player);
                    if (res.ok) ok(player, `Removed the ${res.name}.`);
                    else err(player, res.msg);
                    return again();
                }),
            },
            {
                text: "Remove All Gates\n§7every gate, for good",
                icon: "textures/ui/trash_default",
                run: admin(async () => {
                    const body = `Remove EVERY boss gate (${allGates().length} placed, and any other gate entity that is loaded)? Arenas, prices and slayer counts are kept.`;
                    if (!(await confirm(player, "Remove All Gates", body, "Remove All"))) return again();
                    if (!requireAdmin(player)) return undefined;
                    const res = removeAllGates();
                    ok(player, `Removed ${res.records} gate${res.records === 1 ? "" : "s"} (${res.entities} more gate entit${res.entities === 1 ? "y" : "ies"} cleared). Gates in unloaded places go when they load.`);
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

/** One boss: Arena, Place Here, and each placed gate. */
export function openBossGates(player, spec, back) {
    const again = () => openBossGates(player, spec, back);
    const admin = (fn) => () => (requireAdmin(player) ? fn() : undefined);
    const list = gatesOfBoss(spec.boss);
    const full = list.length > 0 && !allowMore();
    const lines = list.map((g) => `§f${g.id}§7 at ${at(g)} (${DIM_NAMES[g.dim] ?? g.dim}), facing ${facing(g.rot)} - ${priceLabel(g)}, ${costOf(g).cooldown}s cooldown`);
    return menu(player, {
        title: spec.name,
        body: `§7${spec.lore}\n\n§fArena: ${arenaLine(spec.boss)}\n§fDefault price: §7${fmtMoney(defaultPrice(spec.boss))}\n\n${lines.length ? lines.join("\n") : "§7No gate placed yet."}`,
        buttons: [
            { text: "Arena\n§7where the fight happens", icon: "textures/ui/world_glyph_color", run: admin(() => openArenaAdmin(player, spec.boss, again)) },
            {
                text: full ? "Place Here\n§7one is placed already" : "Place Here\n§7in front of you",
                icon: "textures/ui/color_plus",
                run: admin(() => {
                    const res = placeGate(player, spec.boss);
                    if (!res.ok) return err(player, res.msg);
                    ok(player, `The ${spec.name} stands at ${at(res.gate)}, facing you. Players tap it to open it.`);
                    return undefined;
                }),
            },
            ...list.map((g) => ({ text: `Gate ${g.id}\n§7${at(g)}`, icon: GATE_ICON, run: admin(() => openGateEdit(player, g, again)) })),
        ],
        back,
    });
}

/** One gate: its place and price, Price & Cooldown, Arena, Remove. */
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
            `§7Challenge price: §f${priceLabel(g)}\n§7Cooldown: §f${c.cooldown}s\n§7Bring nearby players: §f${c.bring ? "on" : "off"}\n` +
            `§7Arena: ${arenaLine(g.boss)}\n` +
            (standing ? "§aThe gate is standing." : "§eThe gate is not loaded (or missing): it is put back when a player comes near."),
        buttons: [
            { text: "Price & Cooldown\n§7money, bring players", icon: "textures/ui/settings_glyph_color_2x", run: admin(() => editCost(player, g, again)) },
            { text: "Arena\n§7where the fight happens", icon: "textures/ui/world_glyph_color", run: admin(() => openArenaAdmin(player, g.boss, again)) },
            {
                text: "Remove Gate\n§7takes it away",
                icon: "textures/ui/trash_default",
                run: admin(async () => {
                    if (!(await confirm(player, spec.name, `Remove the ${spec.name} at ${at(g)}? It is taken away for good.`, "Remove"))) return again();
                    if (!requireAdmin(player)) return undefined;
                    removeGate(g.id);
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
        title: `${spec.name}: price`,
        fields: [
            {
                key: "price",
                type: "text",
                label: `Challenge price in money (0-${COST_MAX})\n§7Paid once per challenge, given back if the fight can't start. 0 = free. Default ${fmtMoney(defaultPrice(g.boss))}.`,
                placeholder: String(defaultPrice(g.boss)),
                value: String(c.price),
            },
            {
                key: "cooldown",
                type: "text",
                label: `Cooldown between challenges, seconds (0-${COOLDOWN_MAX})\n§7Counted from each challenge, for everyone.`,
                placeholder: "60",
                value: String(c.cooldown),
            },
            { key: "bring", type: "toggle", label: "Bring nearby players\n§7Others who tap this gate during the fight can Join Fight for free.", value: c.bring },
        ],
        submit: "Save",
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const price = res.price === "" ? undefined : Number(res.price);
    const cooldown = res.cooldown === "" ? undefined : Number(res.cooldown);
    const next = setGateCost(g.id, {
        price: Number.isFinite(price) ? price : undefined,
        cooldown: Number.isFinite(cooldown) ? cooldown : undefined,
        bring: !!res.bring,
    });
    if (!next) {
        err(player, "That gate is gone.");
        return undefined;
    }
    const boss = bossById(g.boss);
    ok(player, `${boss?.name ?? spec.name}'s gate: a challenge costs ${priceLabel(g)}, ${next.cooldown}s cooldown, bring nearby players ${next.bring ? "on" : "off"}.`);
    return back();
}
