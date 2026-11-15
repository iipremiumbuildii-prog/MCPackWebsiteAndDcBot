// plots/admin_plot.js — Admin > Plots > All plots > <a plot>: that one space's own config screen.
// Who holds it, its width and upgrades, whether it is closed; rename it, switch claiming off, give
// it its own base width, save / clear / restore its two unclaimed states, force-release it (the
// holder's build is saved first), teleport, price, template, delete (a held space is saved and
// handed back first - a player's save is never deleted from here).
import { fmtMoney } from "../core/money.js";
import { err, info, menu, modal, ok } from "../core/ui.js";
import { duration, vecStr } from "../core/util.js";
import { isCellSlot } from "./cells.js";
import { KIND_TEXT, saveStateOf } from "./admin_state.js";
import { confirmDelete, doTemplate, forceUnload, openPriceForm, stateOf, teleportTo } from "./admin.js";
import { queueClear } from "./jobs.js";
import { displayName } from "./keys.js";
import { closedLeftMs, fmtLeft } from "./lock.js";
import { manifestOf } from "./saves.js";
import { deleteFreeState, freeStateOf } from "./states.js";
import { presetOf } from "./presets.js";
import { baseWidthOf, plotName, setBaseWidth, setClaimable, setPlotLabel, sizeOfSlot } from "./plots.js";

function saved(slot, kind) {
    const st = freeStateOf(slot, kind);
    return st ? `§asaved§7 ${duration((Date.now() - st.savedAt) / 1000)} ago` : "§cnone";
}

export function plotConfigBody(slot) {
    const size = sizeOfSlot(slot);
    const m = slot.ownerId ? manifestOf(slot.ownerId) : undefined;
    const closed = slot.ownerId ? closedLeftMs(slot.ownerId) : 0;
    const lines = [
        `§7Holder: ${slot.ownerId ? `§f${displayName(slot.ownerId, slot.ownerName)}` : "§anobody (free)"}§7 · ${stateOf(slot)}`,
        isCellSlot(slot)
            ? `§7Build area: §f${size.x}x${size.z}§7 · upgrades: §f${slot.level ?? 0}§7 · base width: §f${baseWidthOf(slot).x}${slot.baseWidth ? "" : " (global)"}`
            : `§cLegacy space§7 (closer than 64 to another): fixed ${size.x}x${size.y}x${size.z} box`,
        `§7Closed to visitors: ${closed > 0 ? `§cfor ${fmtLeft(closed)}` : "§ano"}`,
        `§7Claiming: ${slot.noClaim ? "§coff" : "§aon"}§7 · price: §f${fmtMoney(Math.max(0, slot.price ?? 0))}`,
    ];
    if (isCellSlot(slot)) {
        lines.push(`§7Unclaimed cell: ${saved(slot, "cell")}`);
        lines.push(`§7Unclaimed plot area: ${saved(slot, "area")}`);
        const p = presetOf(slot);
        lines.push(`§7Preset: ${p ? `§f${p.name}§7 (used instead of the two above)` : "§8none - its own states"}`);
        lines.push(`§7Cell: §f${vecStr({ x: slot.cell.x, y: slot.groundY, z: slot.cell.z })}§7 (corner, ground y)`);
    } else {
        lines.push(`§7Box: §f${vecStr(slot.min)} → ${vecStr(slot.max)}`);
    }
    if (m?.savedAt) lines.push(`§7Holder's last save: §f${duration((Date.now() - m.savedAt) / 1000)} ago`);
    return lines.join("\n");
}

export function openPlotConfig(player, slot, back = () => undefined) {
    const again = () => openPlotConfig(player, slot, back);
    const free = !slot.ownerId && !slot.reserved;
    const cell = isCellSlot(slot);
    const act = (fn) => () => {
        fn();
        return again();
    };
    return menu(player, {
        title: plotName(slot),
        body: plotConfigBody(slot),
        buttons: [
            { text: "Teleport here", run: () => teleportTo(player, slot) },
            { text: "Rename", run: () => openRename(player, slot, again) },
            {
                text: slot.noClaim ? "§aAllow claiming\n§8it is off now" : "§eStop claiming\n§8players may claim it now",
                run: act(() => {
                    setClaimable(slot, !!slot.noClaim);
                    ok(player, `${plotName(slot)}: claiming ${slot.noClaim ? "off" : "on"}.`);
                }),
            },
            cell && { text: "Base width\n§8a fresh claim starts at", run: () => openBaseWidth(player, slot, again) },
            { text: "Set price", run: () => openPriceForm(player, slot, again) },
            ...["cell", "area"].map((kind) => cell && free && { text: `Save unclaimed ${kind}\n§8from how it looks now`, run: act(() => saveStateOf(player, slot, kind)) }),
            ...["cell", "area"].map(
                (kind) =>
                    cell &&
                    freeStateOf(slot, kind) && {
                        text: `§cClear unclaimed ${kind}`,
                        run: act(() => {
                            deleteFreeState(slot.id, kind);
                            ok(player, `${plotName(slot)}'s ${KIND_TEXT[kind]} is cleared.`);
                        }),
                    },
            ),
            free && {
                text: "Restore unclaimed now\n§8puts the space back",
                run: act(() => {
                    const res = queueClear(slot, (out) => {
                        if (out.ok) ok(player, `${plotName(slot)} ${out.state ? "is back to its unclaimed state" : "cleared to the template"}.`);
                        else err(player, `Could not restore it: ${out.error ?? out.reason}.`);
                    });
                    if (!res.ok) err(player, res.error);
                }),
            },
            slot.ownerId && {
                text: "§eForce release\n§8saves it, then restores",
                run: act(() => {
                    const res = forceUnload(slot, (out) => {
                        if (out.ok) ok(player, `${plotName(slot)} is free again; the holder's build is saved.`);
                        else err(player, `${plotName(slot)} could not be released: ${out.error ?? out.reason}.`);
                    });
                    if (!res.ok) err(player, res.error);
                    else info(player, "Saving their plot…");
                }),
            },
            { text: "Template from this space", run: () => doTemplate(player, slot, again) },
            { text: "§cDelete this space", run: () => confirmDelete(player, slot, back) },
        ],
        back,
    });
}

async function openRename(player, slot, back) {
    const res = await modal(player, {
        title: `Rename ${plotName(slot)}`,
        fields: [{ key: "name", type: "text", label: "Name (blank = the default name)", value: slot.label ?? "" }],
    });
    if (!res) return back();
    setPlotLabel(slot, res.name);
    ok(player, `The space is now called §f${plotName(slot)}§a.`);
    return back();
}

async function openBaseWidth(player, slot, back) {
    const res = await modal(player, {
        title: `Base width of ${plotName(slot)}`,
        fields: [
            { key: "own", type: "toggle", label: "Its own base width (off = the global one)", value: !!slot.baseWidth },
            { key: "width", type: "slider", label: "Base width", min: 2, max: 64, value: baseWidthOf(slot).x },
        ],
    });
    if (!res) return back();
    setBaseWidth(slot, res.own ? res.width : undefined);
    ok(player, `${plotName(slot)}: a fresh claim starts ${baseWidthOf(slot).x}x${baseWidthOf(slot).z}${slot.ownerId ? " (after the current holder releases it)" : ""}.`);
    return back();
}
