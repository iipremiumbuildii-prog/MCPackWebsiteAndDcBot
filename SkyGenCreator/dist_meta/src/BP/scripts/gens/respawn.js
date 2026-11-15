import { confirm, err, info, menu, modal, ok } from "../core/ui.js";
import { baseTicks, fmtSecs, genOpts, parseSeconds } from "./levels.js";
import {
    defaultDelayTicks,
    getGenType,
    getGenTypes,
    MAX_DELAY_TICKS,
    MIN_DELAY_TICKS,
    setDefaultDelay,
    setTypeDelay,
    useDefaultDelayEverywhere,
} from "./registry.js";

// Admin > Gens > Miner Times: the default miner time every "use the default" block type follows,
// plus a per-type override list. Mined gens respawn at once (levels.js delayOf), so this time only
// paces the auto miner. Everything here only WRITES the setting and the type flags; the time is read
// in exactly one place, levels.js baseTicks(), so the auto miner, the gen menu and the admin ladder
// all move together.

const RANGE = `${fmtSecs(MIN_DELAY_TICKS)} - ${fmtSecs(MAX_DELAY_TICKS)} seconds, decimals allowed`;

function blockTypes() {
    return getGenTypes().filter((t) => t.mode === "block");
}

/** Button text for one type in the list: its current time, and "(default)" when it follows it. */
export function typeRowText(t) {
    return `${t.name}\n§8${fmtSecs(baseTicks(t))}s${t.defaultDelay ? " (default)" : ""}`;
}

function aboutText() {
    const def = defaultDelayTicks();
    const o = genOpts();
    const types = blockTypes();
    const following = types.filter((t) => t.defaultDelay).length;
    const minerSecs = ((Math.max(MIN_DELAY_TICKS, def) / 20) * o.autoMinerSlowdown).toFixed(1);
    return [
        `§7Default miner time: §f${fmtSecs(def)}s§7 - §f${following}§7 of §f${types.length}§7 gen types follow it, and every block type made from now on starts on it.`,
        "",
        "§7Mined gens respawn instantly. This time only sets the auto miner's pace:",
        `§7the auto miner works §f${o.autoMinerSlowdown}x§7 slower than mining by hand (on the default: one batch every §f${minerSecs}s§7 at level 0).`,
        `§7Each Miner Speed level multiplies it by x${o.speedFactor}.`,
        "",
        '§8Drop machines (only while "Allow gens that pop items out" is on in Gen settings) keep their own drop interval - this section does not change them.',
    ].join("\n");
}

export async function respawnMenu(player, back) {
    const again = (p) => respawnMenu(p, back);
    const types = blockTypes();
    const own = types.filter((t) => !t.defaultDelay).length;
    await menu(player, {
        title: "Miner Times",
        body: aboutText(),
        buttons: [
            { text: `Default miner time\n§8${fmtSecs(defaultDelayTicks())}s`, icon: "textures/ui/settings_glyph_color_2x", run: (p) => defaultForm(p, again) },
            { text: `Default for all types\n§8${own} use their own time`, icon: "textures/ui/world_glyph_color", run: (p) => allToDefault(p, again) },
            ...types.map((t) => ({ text: typeRowText(t), run: (p) => typeForm(p, t.id, again) })),
        ],
        back,
    });
}

async function defaultForm(player, back) {
    const res = await modal(player, {
        title: "Default miner time",
        submit: "Save",
        fields: [{ key: "secs", type: "text", label: `Base seconds for the auto miner (${RANGE})`, value: fmtSecs(defaultDelayTicks()) }],
    });
    if (!res) return back?.(player);
    const ticks = parseSeconds(res.secs);
    if (Number.isNaN(ticks)) {
        err(player, `"${res.secs}" is not a time between ${RANGE.replace(", decimals allowed", "")}.`);
        return back?.(player);
    }
    setDefaultDelay(ticks);
    const n = blockTypes().filter((t) => t.defaultDelay).length;
    ok(player, `Default miner time is now §f${fmtSecs(ticks)}s§a - §f${n}§a gen types follow it.`);
    return back?.(player);
}

async function allToDefault(player, back) {
    const own = blockTypes().filter((t) => !t.defaultDelay);
    if (!own.length) {
        info(player, "Every gen type already uses the default miner time.");
        return back?.(player);
    }
    const yes = await confirm(
        player,
        "Default for all types",
        `§f${own.length}§r gen type${own.length === 1 ? "" : "s"} will switch to the default miner time (§f${fmtSecs(defaultDelayTicks())}s§r), including the built-in ones with tuned times. Drop machines are not affected.`,
        `Change ${own.length}`,
        "Cancel",
    );
    if (!yes) return back?.(player);
    const n = useDefaultDelayEverywhere();
    ok(player, `§f${n}§a gen type${n === 1 ? " now uses" : "s now use"} the default miner time.`);
    return back?.(player);
}

async function typeForm(player, id, back) {
    const t = getGenType(id);
    if (!t || t.deleted) {
        err(player, "That gen type is gone.");
        return back?.(player);
    }
    const res = await modal(player, {
        title: `${t.name}: miner time`,
        submit: "Save",
        fields: [
            { key: "useDefault", type: "toggle", label: `Use the default miner time (§f${fmtSecs(defaultDelayTicks())}s§r)`, value: t.defaultDelay },
            { key: "secs", type: "text", label: `Its own miner time when the toggle is off (${RANGE})`, value: fmtSecs(t.delay) },
        ],
    });
    if (!res) return back?.(player);
    if (res.useDefault) {
        setTypeDelay(id, "default");
        ok(player, `§f${t.name}§a follows the default miner time (§f${fmtSecs(defaultDelayTicks())}s§a).`);
        return back?.(player);
    }
    const ticks = parseSeconds(res.secs);
    if (Number.isNaN(ticks)) {
        err(player, `"${res.secs}" is not a time between ${RANGE.replace(", decimals allowed", "")}.`);
        return back?.(player);
    }
    setTypeDelay(id, ticks);
    ok(player, `§f${t.name}§a miner time is now §f${fmtSecs(ticks)}s§a.`);
    return back?.(player);
}
