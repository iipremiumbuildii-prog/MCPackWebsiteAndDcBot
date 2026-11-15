// anticheat/menu_players.js - Recent Flags and Player Lookup (VL per check, reset VL, clear flags,
// the ac:bypass tag) for the Anti-Cheat menu, plus the text helpers /ac shares with them.
import { world } from "@minecraft/server";
import { requireAdmin } from "../core/perm.js";
import { confirm, err, menu, modal, ok } from "../core/ui.js";
import { BYPASS_TAG, bypassReason, getCheck, resetAllVl, resetVl, vlOf } from "./core.js";
import { clearFlags, flagsOf, recentFlags } from "./core_log.js";

function act(player, fn) {
    return () => (requireAdmin(player) ? fn() : undefined);
}

export function ago(t) {
    const s = Math.max(0, Math.round((Date.now() - t) / 1000));
    if (s < 60) return `${s}s ago`;
    if (s < 3600) return `${Math.floor(s / 60)}m ago`;
    if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
    return `${Math.floor(s / 86400)}d ago`;
}

export function flagLine(f, withName = true) {
    const who = withName ? `§f${f.n} ` : "";
    const times = f.k > 1 ? ` §7x${f.k}` : "";
    return `${who}§e${f.name}§7${f.d ? ` (${f.d})` : ""} VL ${f.v}${times} §7- ${ago(f.t)}`;
}

/** { checkId: vl } of a player as "Name VL" lines, highest first. */
export function vlLines(target) {
    const table = Object.entries(vlOf(target)).sort((a, b) => b[1] - a[1]);
    return table.map(([id, v]) => `§f${getCheck(id)?.name ?? id}§7: §c${v}`);
}

export function totalVl(target) {
    return Object.values(vlOf(target)).reduce((a, b) => a + b, 0);
}

export function openRecentFlags(player, back) {
    const again = () => openRecentFlags(player, back);
    const list = recentFlags(25);
    const body = list.length ? list.map((f) => flagLine(f)).join("\n") : "§7No flags yet. Flags show up here when a player fails a check.";
    return menu(player, {
        title: "Recent Flags",
        body,
        buttons: [
            list.length && {
                text: "§cClear All Flags",
                run: act(player, async () => {
                    if (await confirm(player, "Clear Flags", "Remove every flag from the list? Violation levels stay.", "Clear")) {
                        if (!requireAdmin(player)) return undefined;
                        clearFlags();
                        ok(player, "The flag list is empty.");
                    }
                    return again();
                }),
            },
        ],
        back,
    });
}

// Online players first (highest VL first); anyone else is found by name in the flag list.
export function openLookup(player, back) {
    const again = () => openLookup(player, back);
    const online = world.getAllPlayers().sort((a, b) => totalVl(b) - totalVl(a) || a.name.localeCompare(b.name));
    return menu(player, {
        title: "Player Lookup",
        body: "§7Pick a player to see their violation level (VL) per check. VL drops a little every 30 seconds.",
        buttons: [
            { text: "§lFind by Name§r\n§8also offline players", icon: "textures/ui/magnifyingGlass", run: act(player, () => findByName(player, again)) },
            ...online.slice(0, 40).map((p) => {
                const total = Math.round(totalVl(p) * 10) / 10;
                const n = Object.keys(vlOf(p)).length;
                return { text: `${p.name}\n§8${total ? `VL ${total}, ${n} check${n === 1 ? "" : "s"}` : "clean"}`, run: act(player, () => openPlayer(player, { id: p.id, name: p.name }, again)) };
            }),
            {
                text: "§cReset Everyone's VL",
                run: act(player, async () => {
                    if (await confirm(player, "Reset VL", "Put every player's violation level back to 0? The flag list stays.", "Reset")) {
                        if (!requireAdmin(player)) return undefined;
                        resetAllVl();
                        ok(player, "Every violation level is back to 0.");
                    }
                    return again();
                }),
            },
        ],
        back,
    });
}

async function findByName(player, back) {
    const res = await modal(player, { title: "Find a Player", fields: [{ key: "name", type: "text", label: "Player name", placeholder: "Steve" }], submit: "Find" });
    if (!res || !res.name) return back();
    const target = findTarget(res.name);
    if (!target) {
        err(player, `No online player or flag record named "${res.name}".`);
        return back();
    }
    return openPlayer(player, target, back);
}

/** { id, name, player? } for a name: an online player, else the newest flag with that name. */
export function findTarget(name) {
    const low = String(name ?? "").trim().toLowerCase();
    if (!low) return undefined;
    const p = world.getAllPlayers().find((x) => x.name.toLowerCase() === low);
    if (p) return { id: p.id, name: p.name, player: p };
    const f = recentFlags(1000).find((x) => String(x.n).toLowerCase() === low);
    return f ? { id: f.p, name: f.n } : undefined;
}

/** Toggle the bypass tag on an online player. Returns the new state, or undefined if offline. */
export function toggleBypass(target) {
    const p = target.player ?? world.getAllPlayers().find((x) => x.id === target.id);
    if (!p) return undefined;
    if (p.hasTag(BYPASS_TAG)) {
        p.removeTag(BYPASS_TAG);
        return false;
    }
    p.addTag(BYPASS_TAG);
    return true;
}

export function openPlayer(player, target, back) {
    const again = () => openPlayer(player, target, back);
    const online = world.getAllPlayers().find((x) => x.id === target.id);
    const lines = vlLines(target.id);
    const flags = flagsOf(target.id, 8);
    const why = online ? bypassReason(online) : "";
    const body = [
        `§7Player: §f${target.name}${online ? "" : " §7(offline)"}`,
        online ? `§7Checked: ${why ? `§eno (${why})` : "§ayes"}` : "",
        "",
        lines.length ? `§7Violation levels:\n${lines.join("\n")}` : "§7No violation level right now.",
        "",
        flags.length ? `§7Their last flags:\n${flags.map((f) => flagLine(f, false)).join("\n")}` : "§7No flags recorded.",
    ]
        .filter((l, i, all) => l !== "" || all[i - 1] !== "")
        .join("\n");
    return menu(player, {
        title: target.name,
        body,
        buttons: [
            {
                text: "§lReset VL§r\n§8every check to 0",
                run: act(player, () => {
                    resetVl(target.id);
                    ok(player, `${target.name}'s violation levels are reset.`);
                    return again();
                }),
            },
            online && {
                text: `§lBypass: ${online.hasTag(BYPASS_TAG) ? "§aON" : "§7off"}§r\n§8never checked when on`,
                run: act(player, () => {
                    const on = toggleBypass({ ...target, player: online });
                    ok(player, `${target.name} ${on ? "is no longer checked (ac:bypass)" : "is checked again"}.`);
                    return again();
                }),
            },
            flags.length && {
                text: "§cClear Their Flags",
                run: act(player, () => {
                    clearFlags(target.id);
                    ok(player, `${target.name}'s flags are cleared.`);
                    return again();
                }),
            },
        ],
        back,
    });
}
