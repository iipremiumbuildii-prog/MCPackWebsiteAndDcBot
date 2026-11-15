// bosses/gates_arena_admin.js - Admin > Classes & PvP > Bosses > Boss Gates > <boss> > Arena: where a gate
// challenge sends players (gates_arena.js). Every point is where the admin stands when they tap (no typed
// coordinates): Set arena spawn here (where challengers land, facing the way the admin looks), Set boss
// spawn here (where the boss appears), Set return point here (optional; unset = back in front of the gate),
// Radius (how far from the boss spawn still counts as "in the arena"), Teleport there, Clear.
import { world } from "@minecraft/server";
import { requireAdmin } from "../core/perm.js";
import { confirm, err, menu, modal, ok } from "../core/ui.js";
import { exempt } from "../anticheat/core.js";
import { bossById } from "./data.js";
import { arenaMissing, arenaOf, clearArena, clearReturn, RADIUS_DEFAULT, RADIUS_MAX, RADIUS_MIN, setArenaPoint, setArenaRadius } from "./gates_arena.js";
import { sessionOf } from "./gates_session.js";

const DIM_NAMES = { "minecraft:overworld": "Overworld", "minecraft:nether": "Nether", "minecraft:the_end": "The End" };
const xyz = (p) => `${Math.floor(p.x)}, ${Math.floor(p.y)}, ${Math.floor(p.z)}`;

/** One line on a boss's arena for admin screens. */
export function arenaLine(bossId) {
    const missing = arenaMissing(bossId);
    if (!missing.length) {
        const a = arenaOf(bossId);
        return `§aready§7 (${DIM_NAMES[a.dim] ?? a.dim}, boss at ${xyz(a.boss)}, radius ${a.radius})`;
    }
    return `§cnot ready§7 - set ${missing.join(" and ")}`;
}

function body(bossId) {
    const a = arenaOf(bossId);
    const name = bossById(bossId)?.name ?? bossId;
    const where = (p) => (p ? `§f${xyz(p)}` : "§cnot set");
    return (
        `§7A challenge at a ${name} gate teleports the challenger here and the ${name} comes out at the boss spawn after a short countdown. ` +
        "Walk to each spot and tap its button: the spot is where you stand (the arena spawn also keeps the way you look).\n\n" +
        `§fArena spawn: ${where(a?.spawn)}\n§fBoss spawn: ${where(a?.boss)}\n` +
        `§fReturn point: ${a?.ret ? `§f${xyz(a.ret)} (${DIM_NAMES[a.ret.dim] ?? a.ret.dim})` : "§7not set - players go back in front of the gate they used"}\n` +
        `§fRadius: §7${a?.radius ?? RADIUS_DEFAULT} blocks around the boss spawn (further out counts as having left)\n` +
        `§fDimension: §7${a?.dim ? DIM_NAMES[a.dim] ?? a.dim : "-"}\n\n${arenaLine(bossId)}` +
        (sessionOf(bossId) ? "\n§eA fight is running in this arena right now." : "")
    );
}

/** The arena screen of one boss. */
export function openArenaAdmin(player, bossId, back) {
    const again = () => openArenaAdmin(player, bossId, back);
    const admin = (fn) => () => (requireAdmin(player) ? fn() : undefined);
    const name = bossById(bossId)?.name ?? bossId;
    const set = (which, label) =>
        admin(() => {
            const res = setArenaPoint(bossId, which, player);
            if (!res.ok) return err(player, "That point can't be set.");
            ok(player, `${name}: ${label} set at ${xyz(player.location)}.`);
            if (res.note) err(player, res.note);
            return again();
        });
    const a = arenaOf(bossId);
    return menu(player, {
        title: `${name}: Arena`,
        body: body(bossId),
        buttons: [
            { text: "Set arena spawn here\n§7where players land", icon: "textures/ui/FriendsIcon", run: set("spawn", "arena spawn") },
            { text: "Set boss spawn here\n§7where the boss appears", icon: bossById(bossId)?.icon, run: set("boss", "boss spawn") },
            { text: "Set return point\n§7optional, here", icon: "textures/ui/arrow_left", run: set("ret", "return point") },
            a?.ret && {
                text: "Clear return point\n§7back to the gate",
                icon: "textures/ui/refresh_light",
                run: admin(() => {
                    clearReturn(bossId);
                    ok(player, `${name}: players go back in front of the gate they used.`);
                    return again();
                }),
            },
            { text: `Radius: ${a?.radius ?? RADIUS_DEFAULT}\n§7how big the arena is`, icon: "textures/ui/settings_glyph_color_2x", run: admin(() => editRadius(player, bossId, again)) },
            a?.spawn && {
                text: "Teleport there\n§7to the arena spawn",
                icon: "textures/ui/world_glyph_color",
                run: admin(() => {
                    exempt(player, "move", 60);
                    player.teleport({ x: a.spawn.x, y: a.spawn.y, z: a.spawn.z }, { dimension: world.getDimension(a.dim), rotation: { x: 0, y: a.spawn.ry } });
                    return undefined;
                }),
            },
            a && {
                text: "Clear Arena\n§7forget every point",
                icon: "textures/ui/trash_default",
                run: admin(async () => {
                    if (!(await confirm(player, `${name}: Arena`, `Forget the ${name}'s arena? Its gates can't be challenged until you set it again.`, "Clear"))) return again();
                    if (!requireAdmin(player)) return undefined;
                    clearArena(bossId);
                    ok(player, `${name}: arena cleared.`);
                    return again();
                }),
            },
        ],
        back,
    });
}

async function editRadius(player, bossId, back) {
    const a = arenaOf(bossId);
    const res = await modal(player, {
        title: "Arena radius",
        fields: [
            {
                key: "radius",
                type: "slider",
                label: "Blocks around the boss spawn that count as the arena\n§7A challenger further out (or dead) has left; nobody left for 30s ends the fight.",
                min: RADIUS_MIN,
                max: RADIUS_MAX,
                step: 1,
                value: a?.radius ?? RADIUS_DEFAULT,
            },
        ],
        submit: "Save",
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const r = setArenaRadius(bossId, res.radius);
    ok(player, `Arena radius: ${r} blocks.`);
    return back();
}
