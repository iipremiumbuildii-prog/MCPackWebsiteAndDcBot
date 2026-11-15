// crates/blocks.js - crate blocks in the world: using one (open / enter a code / preview), hitting
// one (preview), protecting it from players and explosions, and keeping key items from being
// placed as blocks.
//
// A crate block is often a CONTAINER (chest, barrel, shulker box). Its own inventory must never
// open: the use handler below claims EVERY use of a crate block - any item, empty hand, sneaking or
// not, admin or not, every repeat of a held button - and cancels it. The only handlers that run
// before it are the pack's own wands (PRIORITY.WAND), and every one of them cancels the use too.
//
// The before-event handlers only read, set ev.cancel and hand the real work to system.run().
import { BlockTypes, system, world } from "@minecraft/server";
import { onBreakBefore, onInteractBefore, PRIORITY, safe } from "../core/events.js";
import { isAdmin } from "../core/perm.js";
import { err, flow, ok } from "../core/ui.js";
import { keyCrateOf, takeHeldKeys } from "./keys.js";
import { removeLabels } from "./labels.js";
import { isOpening, keyOpenProblem, MULTI_MAX, openAnimated, openMany } from "./open.js";
import { openPreview } from "./player.js";
import { enterCode } from "./redeem.js";
import { crateIdAt, getCrate, keyName, plainName, removeCrateBlock } from "./store.js";

// Before the sell wand (TOOLS) and gen eggs (GENS) - a crate is usually a chest, and inside a
// protected spawn (PROTECT) it must still open - but after the selection wands (WAND), which
// claim only while one is held.
const CRATE_PRIORITY = PRIORITY.TOOLS - 1;
const NOTICE_TICKS = 40;
const lastNotice = new Map(); // player id -> tick of the last refusal message

function notice(player, text) {
    const now = system.currentTick;
    if (now - (lastNotice.get(player.id) ?? -1000) < NOTICE_TICKS) return;
    lastNotice.set(player.id, now);
    err(player, text);
}

/**
 * The work behind one tap on a crate block, a tick after the click.
 * `snap` = what the click saw in the hand ({ typeId, amount, crate } or undefined).
 */
export function useCrate(player, crateId, { slot, snap, sneaking, at }) {
    if (!player.isValid) return;
    const crate = getCrate(crateId);
    if (!crate) return;
    if (snap?.crate && snap.crate !== crateId) {
        const other = getCrate(snap.crate);
        notice(player, other ? `That is a ${keyName(other)} - it opens the ${plainName(other)} crate.` : "That key's crate no longer exists.");
        return;
    }
    if (snap?.crate !== crateId) {
        // No key in hand: a code-only crate asks for the code at once, anything else shows its form.
        if (crate.openWith === "code" && !crate.comingSoon) flow(player, (p) => enterCode(p, crateId, at));
        else flow(player, (p) => openPreview(p, crateId, { at }));
        return;
    }
    const problem = keyOpenProblem(crate);
    if (problem) {
        notice(player, problem); // coming soon, or a code-only crate: the key is not touched
        return;
    }
    if (isOpening(player)) {
        notice(player, "Wait for your crate to finish opening.");
        return;
    }
    const want = sneaking ? Math.min(MULTI_MAX, snap.amount) : 1;
    const n = takeHeldKeys(player, crateId, slot, snap, want);
    if (!n) {
        notice(player, "Your hand changed before the key was used - nothing was taken. Try again.");
        return;
    }
    if (want === 1) openAnimated(player, crate, "key", at);
    else openMany(player, crate, n, "key", at);
}

onInteractBefore(
    CRATE_PRIORITY,
    (ev) => {
        const crateId = crateIdAt(ev.block.dimension, ev.block.location);
        if (!crateId) return false;
        ev.cancel = true; // the block's own use (a chest opening) is replaced by the crate
        if (!ev.isFirstEvent) return true;
        const player = ev.player;
        const held = ev.itemStack;
        const snap = held ? { typeId: held.typeId, amount: held.amount, crate: keyCrateOf(held) } : undefined;
        const use = {
            slot: player.selectedSlotIndex,
            snap,
            sneaking: player.isSneaking,
            at: { dimension: ev.block.dimension, location: { ...ev.block.location } },
        };
        system.run(safe("crates.use", () => useCrate(player, crateId, use)));
        return true;
    },
    "crates.interact",
);

// Players cannot break a crate. An admin can, but only while sneaking - an admin testing a crate in
// survival must not lose it (and its label) to one stray click.
onBreakBefore(
    CRATE_PRIORITY,
    (ev) => {
        const crateId = crateIdAt(ev.block.dimension, ev.block.location);
        if (!crateId) return false;
        const player = ev.player;
        const admin = isAdmin(player);
        if (admin && player.isSneaking) return false;
        ev.cancel = true;
        system.run(() =>
            notice(player, admin ? "Sneak while breaking to remove a crate block, or use Admin > Rewards & Events > Crates." : "Crates cannot be broken."),
        );
        return true;
    },
    "crates.break",
);

// A crate block an admin really broke stops being a crate.
world.afterEvents.playerBreakBlock.subscribe(
    safe("crates.broken", (ev) => {
        const dim = ev.block.dimension;
        const pos = ev.block.location;
        const crateId = removeCrateBlock(dim, pos);
        if (!crateId) return;
        removeLabels(dim, pos);
        const crate = getCrate(crateId);
        ok(ev.player, `That block is no longer the ${crate ? plainName(crate) : crateId} crate.`);
    }),
);

// --- hit to preview ------------------------------------------------------------------------------
// Hitting (left-clicking) a crate block shows its rewards and chances; using it still opens it.
// entityHitBlock is an AFTER event (2.1.0 has no before one), so this is normal context. A held
// click can report several hits and one click can also arrive as a break attempt, hence a short
// per-player cooldown and never a second preview while one is still on screen.
const HIT_COOLDOWN = 20;
const lastHit = new Map(); // player id -> tick of the last hit preview
const previewing = new Set(); // player ids with a hit preview (or a flow started from it) open
// The pack's own tools keep their left click on a crate too (wand corners, the brush).
const TOOL_RE = /^sg:(\w*wand|brush)$/;

function heldTypeId(player) {
    try {
        return player.getComponent("minecraft:inventory")?.container?.getItem(player.selectedSlotIndex)?.typeId;
    } catch {
        return undefined; // a player mid-leave has no inventory to read
    }
}

world.afterEvents.entityHitBlock.subscribe(
    safe("crates.hit", (ev) => {
        const player = /** @type {import("@minecraft/server").Player} */ (ev.damagingEntity);
        if (player?.typeId !== "minecraft:player") return;
        const block = ev.hitBlock;
        const crateId = crateIdAt(block.dimension, block.location);
        if (!crateId) return;
        if (TOOL_RE.test(heldTypeId(player) ?? "")) return;
        if (player.isSneaking && isAdmin(player)) return; // an admin sneak-breaking it on purpose
        const now = system.currentTick;
        if (previewing.has(player.id) || now - (lastHit.get(player.id) ?? -1000) < HIT_COOLDOWN) return;
        lastHit.set(player.id, now);
        previewing.add(player.id);
        const at = { dimension: block.dimension, location: { ...block.location } };
        flow(player, async (p) => {
            try {
                await openPreview(p, crateId, { at });
            } finally {
                previewing.delete(p.id);
                lastHit.set(p.id, system.currentTick);
            }
        });
    }),
);

world.afterEvents.playerLeave.subscribe((ev) => {
    lastHit.delete(ev.playerId);
    lastNotice.delete(ev.playerId);
});

// Explosions leave crate blocks standing.
world.beforeEvents.explosion.subscribe(
    safe("crates.explosion", (ev) => {
        const blocks = ev.getImpactedBlocks();
        const kept = blocks.filter((b) => !crateIdAt(ev.dimension, b.location));
        if (kept.length !== blocks.length) ev.setImpactedBlocks(kept);
    }),
);

// A key made of a placeable item (the default tripwire hook is one) would be placed as a block and
// lose its hidden line - the player would lose the key. Using a key on any other block does nothing.
const placeable = new Map(); // item id -> is also a block id
function isPlaceable(typeId) {
    if (!placeable.has(typeId)) placeable.set(typeId, BlockTypes.get(typeId) !== undefined);
    return placeable.get(typeId);
}

onInteractBefore(
    PRIORITY.LATE,
    (ev) => {
        const held = ev.itemStack;
        if (!held || !isPlaceable(held.typeId) || !keyCrateOf(held)) return false;
        ev.cancel = true;
        if (ev.isFirstEvent) {
            const player = ev.player;
            system.run(() => notice(player, "That is a crate key - use it on its crate. Switch items to use other blocks."));
        }
        return true;
    },
    "crates.keyguard",
);
