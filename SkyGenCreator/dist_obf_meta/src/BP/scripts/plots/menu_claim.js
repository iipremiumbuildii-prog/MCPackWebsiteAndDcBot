// plots/menu_claim.js — two plot-menu screens: "Claim a Plot" and "Upgrade Plot" (owner only;
// once, the most the balance covers, or a chosen number at once - see the Upgrade Plot section).
//
// Claim a Plot lists EVERY space (paged), each with its status: free (tap to claim), claimed by
// <name> (tap to visit, under the visiting rules), closed, yours, or not open to claims - plus a
// "Nearest free plot" shortcut. Claiming with a save loads the whole saved cell into the chosen
// space's cell; without one the space is taken as it is (its unclaimed state) at its base width. A
// plot that is already placed is moved: its old space is saved and restored first.
import { fmtMoney } from "../core/money.js";
import { confirm, err, info, menu, modal, ok } from "../core/ui.js";
import { system, world } from "@minecraft/server";
import { goToPlot, homeDest, loadError, nearestFreePlot, requestLoad } from "./claim.js";
import { isBusy, slotLoaded } from "./jobs.js";
import { displayName, plotKeyOf, visitsOpen } from "./keys.js";
import { closedLeftMs, fmtLeft } from "./lock.js";
import { saveMismatch } from "./restore.js";
import { hasSave, manifestOf } from "./saves.js";
import { batchCost, checkUpgrades, openBatchOf, requestUpgrade, requestUpgrades, upgradeInfo } from "./upgrade_plot.js";
import { cfg, listPlots, plotName, slotOf } from "./plots.js";
import { acExempt } from "../anticheat/movement_exempt.js";

export const PAGE_SIZE = 18;
const LINE = 24; // visible characters a button line may use (the harness enforces it)

/** Clip plain text to n visible characters. */
export function clip(text, n) {
    const plain = String(text ?? "").replace(/§./g, "");
    return plain.length > n ? `${plain.slice(0, n - 1)}…` : plain;
}

/** A space as the claim list sees it: { status line, what a tap does }. */
export function spaceStatus(player, slot, key = plotKeyOf(player.id)) {
    if (slot.ownerId === key) return { line: "§aYours - tap to go", tap: "go" };
    if (slot.ownerId) {
        const name = displayName(slot.ownerId, slot.ownerName);
        const left = closedLeftMs(slot.ownerId);
        if (left > 0) return { line: `§cClosed · ${clip(name, 15)}`, tap: "visit", closed: left };
        return { line: `§eclaimed by ${clip(name, 13)}`, tap: "visit" };
    }
    if (slot.reserved || isBusy(slot.id)) return { line: "§eBeing claimed…", tap: "none" };
    if (slot.noClaim) return { line: "§7Not open to claims", tap: "none" };
    if (saveMismatch(manifestOf(key), slot)) return { line: "§7Free - can't hold yours", tap: "none" };
    return { line: "§aFree - tap to claim", tap: "claim" };
}

/** Claim (or move to) this space; the player is teleported there when it is ready. */
export function claimSpace(player, slot) {
    const res = requestLoad(player, slot, (out) => {
        if (!player.isValid) return;
        if (!out.ok) return err(player, loadError(out));
        ok(player, `${plotName(slot)} is yours.`);
        goToPlot(player, slot);
    });
    if (!res.ok) return err(player, res.error);
    return info(
        player,
        `${res.moving ? "Moving your plot to" : hasSave(res.key) ? "Placing your plot in" : "Claiming"} §e${plotName(slot)}§7…` +
            (res.price > 0 ? ` Charged ${fmtMoney(res.price)}.` : ""),
    );
}

/** Visit somebody's plot from the list, under the same rules as Visit a Friend. */
export function visitSpace(player, slot) {
    if (cfg().visitsEnabled === false) return err(player, "Plot visiting is turned off on this server.");
    if (!visitsOpen(slot)) return err(player, `${plotName(slot)} does not take visitors right now.`);
    const left = closedLeftMs(slot.ownerId);
    if (left > 0) info(player, `§f${displayName(slot.ownerId, slot.ownerName)}§7's plot is closed for ${fmtLeft(left)}: you can only look.`);
    return goToPlot(player, slot, `${displayName(slot.ownerId, slot.ownerName)}'s plot`);
}

function tapSpace(player, slot) {
    const s = spaceStatus(player, slot);
    if (s.tap === "claim") return claimSpace(player, slot);
    if (s.tap === "visit") return visitSpace(player, slot);
    if (s.tap === "go") return goToPlot(player, slot);
    return info(player, `${plotName(slot)}: ${s.line.replace(/§./g, "")}.`);
}

export function openClaimMenu(player, back, page = 0) {
    const key = plotKeyOf(player.id);
    const mine = slotOf(key);
    const all = listPlots();
    const pages = Math.max(1, Math.ceil(all.length / PAGE_SIZE));
    const p = Math.min(Math.max(0, page), pages - 1);
    const shown = all.slice(p * PAGE_SIZE, (p + 1) * PAGE_SIZE);
    const nearest = nearestFreePlot(player, key);
    const free = all.filter((s) => spaceStatus(player, s, key).tap === "claim").length;
    const what = hasSave(key) ? "§7Your saved plot is loaded into the space you pick." : "§7A free space is yours as it is.";
    return menu(player, {
        title: pages > 1 ? `Claim a Plot (${p + 1}/${pages})` : "Claim a Plot",
        body: all.length
            ? `§7${all.length} plots, §a${free}§7 free. ${what}${mine ? `\n§eYours is in ${plotName(mine)}: claiming another moves it.` : ""}\n§7Tap a claimed plot to visit it.`
            : "§7There are no plot spaces yet.",
        buttons: [
            p === 0 && nearest && { text: `§aNearest free plot\n§7${clip(plotName(nearest), LINE)}`, run: () => claimSpace(player, nearest) },
            ...shown.map((slot) => ({
                text: `${clip(plotName(slot), LINE)}\n${spaceStatus(player, slot, key).line}`,
                run: () => tapSpace(player, slot),
            })),
            p > 0 && { text: "Previous page", run: () => openClaimMenu(player, back, p - 1) },
            p < pages - 1 && { text: "Next page", run: () => openClaimMenu(player, back, p + 1) },
        ],
        back,
    });
}

// ---------------------------------------------------------------------------------------------
// Upgrade Plot (owner only): "Upgrade once" (one tap), "Max affordable" (the most upgrades in a
// row the balance covers) or "Choose how many" (a slider over every upgrade still possible, each
// step's new size and running TOTAL listed above it). A batch is confirmed with its size change
// and total, charged once and built ring by ring (upgrade_plot.js requestUpgrades); a ring that
// cannot be built is refunded with the rest.
// ---------------------------------------------------------------------------------------------

const size = (s) => `${s.w}x${s.d}`;
const plural = (n) => `${n} upgrade${n === 1 ? "" : "s"}`;

export async function confirmUpgrade(player, back) {
    const u = upgradeInfo(player);
    if (u.error) return err(player, u.error);
    const now = { w: u.width, d: u.depth };
    if (u.left < 1) return info(player, `Your plot is already as big as it can get (${size(now)}).`);
    if (openBatchOf(u.key)) return info(player, "Your plot is being upgraded right now. Open this again when it is done.");
    const first = u.steps[0];
    const most = u.steps[u.afford - 1];
    return menu(player, {
        title: "Upgrade Plot",
        body:
            `§7Build area: §f${size(now)}§7 (§f${u.left}§7 more to §f${size(u.steps[u.left - 1])}§7)\n` +
            `§7Upgrades done: §f${u.level}§7 of §f${u.level + u.left}\n` +
            `§7Your balance: §f${fmtMoney(u.balance)}\n` +
            "§7Each upgrade lays a new ring of ground round the edge; nothing you built is touched.",
        buttons: [
            { text: `§aUpgrade once\n§7${clip(`${size(first)} for ${fmtMoney(first.cost)}`, LINE)}`, run: () => upgradeNearPlot(player, 1, u.level) },
            u.afford >= 2 && { text: `§eMax affordable\n§7${clip(`${plural(u.afford)} → ${size(most)}`, LINE)}`, run: () => confirmUpgrades(player, u, u.afford) },
            u.left >= 2 && { text: `§bChoose how many\n§71 to ${u.left} at once`, run: () => chooseUpgrades(player, u) },
        ],
        back,
    });
}

// A slider 1..left; the label lists what each number buys: the new size and the TOTAL price
// (a line the balance does not cover is red).
async function chooseUpgrades(player, u) {
    const from = size({ w: u.width, d: u.depth });
    const lines = u.steps.map((s, i) => {
        const total = batchCost(u.steps, i + 1);
        return `${total <= u.balance ? "§f" : "§c"}${plural(i + 1)}: ${from} → ${size(s)} for ${fmtMoney(total)}`;
    });
    const res = await modal(player, {
        title: "Upgrade Plot",
        fields: [
            {
                key: "n",
                type: "slider",
                label: `§7Your balance: §f${fmtMoney(u.balance)}\n${lines.join("\n")}\n§7How many upgrades?`,
                min: 1,
                max: u.left,
                value: Math.min(u.left, Math.max(1, u.afford)),
            },
        ],
        submit: "Continue",
    });
    if (!res) return undefined;
    return confirmUpgrades(player, u, Math.min(u.left, Math.max(1, Math.round(Number(res.n) || 1))));
}

async function confirmUpgrades(player, u, n) {
    // A slider pick the balance does not cover (its line is red) is refused here, not confirmed.
    const can = checkUpgrades(player, n, { level: u.level });
    if (!can.ok) return err(player, can.error);
    const to = u.steps[n - 1];
    const total = batchCost(u.steps, n);
    const which = n === 1 ? `Upgrade §f${u.level + 1}` : `Upgrades §f${u.level + 1}-${u.level + n}`;
    const yes = await confirm(
        player,
        "Upgrade Plot?",
        `§f${plural(n)}: ${size({ w: u.width, d: u.depth })} → §a${size(to)}§f for ${fmtMoney(total)}\n` +
            `§7${which}§7 of §f${u.level + u.left}§7, each at its own price. Your balance: §f${fmtMoney(u.balance)}\n` +
            "§7Charged once, then the rings are laid one by one; nothing you built is touched. " +
            "An upgrade that cannot be built is refunded.",
        n === 1 ? "Upgrade" : `Upgrade x${n}`,
        "Cancel",
    );
    if (!yes) return undefined;
    return upgradeNearPlot(player, n, u.level);
}

// The owner: "tp the player to load the plot to make it bigger". A plot too far away to build on is
// loaded by taking its owner there first; the upgrade (or the whole batch) then runs once its
// chunks are in (checked every half second, for up to 10 s). `level`: what the player was shown -
// the request is refused if the plot moved on since. Every other refusal (money, busy, size) comes
// first: nobody is taken across the world to be told no.
function upgradeNearPlot(player, n = 1, level = undefined, tries = 0) {
    if (tries === 0) {
        const can = checkUpgrades(player, n, { level });
        if (!can.ok) return err(player, can.error);
    }
    const slot = slotOf(plotKeyOf(player.id));
    if (slot && !slotLoaded(slot) && tries < 20) {
        if (tries === 0) {
            try {
                const dest = homeDest(slot);
                acExempt(player, "move", 40); // taken to their plot: not a movement cheat
                player.teleport(dest.pos, { dimension: world.getDimension(dest.dim), rotation: dest.rot });
                info(player, "Taking you to your plot to build the new ground...");
            } catch {
                return err(player, "Could not take you to your plot - TP to Plot, then upgrade again.");
            }
        }
        system.runTimeout(() => {
            if (player.isValid) upgradeNearPlot(player, n, level, tries + 1);
        }, 10);
        return undefined;
    }
    if (n <= 1) {
        const res = requestUpgrade(player, { level });
        if (!res.ok) return err(player, res.error);
        return ok(player, `Plot upgraded to ${res.width}x${res.depth} for ${fmtMoney(res.cost)}.`);
    }
    const id = player.id;
    const res = requestUpgrades(player, n, (out) => upgradesDone(id, player, out), { level });
    if (!res.ok) return err(player, res.error);
    return info(player, `Building ${plural(n)}: ${size(res.from)} → ${size(res.to)}. Charged ${fmtMoney(res.total)}.`);
}

// The batch's end, told to whoever is online with that id now: a relog makes a new Player object.
// Offline: nothing here - a refund waits for their join and is told then (upgrade_plot.js).
function upgradesDone(id, player, out) {
    const to = player.isValid ? player : world.getAllPlayers().find((p) => p.id === id);
    if (!to) return undefined;
    const now = `${out.w}x${out.d}`;
    if (out.ok) return ok(to, `Plot upgraded ${out.built} times: it is ${now} now.`);
    const built = out.built ?? 0;
    const why = out.error ?? "Something went wrong.";
    const paid = out.refunded > 0 ? fmtMoney(out.refunded) : "";
    if (built > 0) {
        const back = paid ? ` ${paid} for the other ${plural((out.asked ?? built) - built)} is back in your balance.` : "";
        return err(to, `Only ${built} of ${plural(out.asked)} could be built (it is ${now} now). ${why}${back}`);
    }
    return err(to, `No upgrade could be built. ${why}${paid ? ` ${paid} is back in your balance.` : ""}`);
}
