// staff/invsee_sync.js - the two-way sync of the /invsee chest (staff/invsee_chest.js runs it every tick
// for each open session, and once more when a session ends).
//
// THE VIEWER HOLDS COPIES; the player's own slots are the only real items. Each cell of the page (map:
// staff/invsee_slots.js) is compared with the player's slot and with `last` - what both sides agreed on
// after the previous tick:
//   - only the viewer changed (the admin took / put / swapped): written to the player's slot. Armour
//     slots take only armour that fits, one at a time; a refused move changes neither side (what was
//     put goes back to the admin, what they picked up in that click is taken back), like vanilla.
//   - only the player's slot changed (they moved, used, picked up something): copied into the viewer.
//   - both changed in the same tick: THE PLAYER WINS. What the admin took is taken back, what they put
//     is given back, and the viewer shows the player's slot.
//   - the player has left: the admin's last unsynced move is undone the same way (nothing is copied).
//   - the admin has left: their last move still reaches the player; anything refused lands by the viewer.
// Undone moves are settled for the whole page at once, because within one tick the admin can carry what
// they took anywhere: into another cell (that put is then cancelled instead of reaching the player), onto
// a control or locked cell (cancelled against what they owe), onto the cursor, into their inventory or
// onto the ground (taken back from there, in that order). Nothing is ever written to both sides from one
// stack, so every item exists exactly once.
// A non-stackable copy carries a mark (staff/invsee_marks.js): a look-alike in its place is a swap, and a
// copy to take back is found by its mark, never confused with the admin's own look-alike.
// Filler, info, labels and buttons are the viewer's own items (staff/invsee_ids.js): a label or stray
// viewer item counts as an empty cell; a control that leaves its cell is put back (anything of the
// admin's dropped on it goes back to them) and, for a button, reported as a click.
import { system } from "@minecraft/server";
import { inAnyFamily } from "../anticheat/items_families.js";
import { keepItems } from "../anticheat/items_permit.js";
import { isInvseeItem, UI_ITEMS } from "./invsee_ids.js";
import { clean, markable, markedCopy, markOf, stripCopies } from "./invsee_marks.js";
import {
    agreed,
    controlId,
    controlStack,
    cursorHasUi,
    delta,
    dropAt,
    FILLER,
    fitError,
    giveTo,
    isLock,
    isMapped,
    labelStack,
    lockedStack,
    PAGES,
    readReal,
    reclaim,
    removeDroppedUi,
    sameKind,
    sameStack,
    slotName,
    stripUi,
    VIEW_SIZE,
    withAmount,
    writeReal,
} from "./invsee_slots.js";
import { addLog } from "./logs.js";

const LOCKED = "locked"; // `last` of an ender chest slot the player has not bought (echest's lock item)

/** The viewer's container; once it has gone, what it held just before (invsee_chest.js), read-only. */
export function viewContainer(s) {
    try {
        const c = s.view?.isValid ? s.view.getComponent("minecraft:inventory")?.container : undefined;
        if (c && c.isValid !== false) return c;
    } catch {
        // unloaded or removed: the snapshot below, if one was taken
    }
    return s.snap && { getItem: (k) => s.snap[k]?.clone(), setItem: () => {} };
}

// The spec of cell k on the session's page (no ender chest component: no ender chest button).
function specAt(s, k) {
    const spec = PAGES[s.page][k];
    return spec.kind === "button" && spec.to?.startsWith("ender") && !s.hasEnder ? FILLER : spec;
}

// What a mapped cell shows for agreed content L, and the id of the viewer item it shows (if one).
function shown(spec, L) {
    if (L === LOCKED) return lockedStack();
    if (L) return L;
    return spec.kind === "equip" ? labelStack(spec) : undefined;
}
function shownId(spec, L) {
    if (L === LOCKED) return UI_ITEMS.locked;
    return !L && spec.kind === "equip" ? spec.label : undefined;
}

// Cell k shows `stack`: a non-stackable copy with a fresh mark, remembered as the cell's token.
function place(s, view, k, stack) {
    const m = markedCopy(stack);
    s.tok[k] = m.tok;
    view.setItem(k, m.stack);
}

/** The whole page drawn again from the player's slots (only right after a full sync: nothing pending is lost). */
export function paint(s) {
    const c = viewContainer(s);
    if (!c) return;
    s.tok ??= [];
    for (let k = 0; k < VIEW_SIZE; k++) {
        const spec = specAt(s, k);
        if (isMapped(spec)) {
            const R = readReal(s.target, spec);
            s.last[k] = spec.kind === "ender" && isLock(R) ? LOCKED : agreed(R);
            place(s, c, k, shown(spec, s.last[k]));
        } else {
            s.last[k] = undefined;
            s.tok[k] = undefined;
            c.setItem(k, controlStack(spec, s.targetName, s.page));
        }
    }
}

// The cell shows what was agreed again, unless it still does (a non-stackable: still its own marked copy).
function repaint(io, c) {
    const { s } = io;
    const L = s.last[c.k];
    const ui = shownId(c.spec, L);
    if (ui || !L) {
        if (ui ? c.raw?.typeId !== ui : c.raw) io.view.setItem(c.k, shown(c.spec, L));
        s.tok[c.k] = undefined;
        return;
    }
    const own = !markable(L) || (s.tok[c.k] !== undefined && markOf(c.raw) === s.tok[c.k]);
    if (!own || c.force || !sameStack(c.shows, L)) place(s, io.view, c.k, L);
}

function tell(io, text) {
    try {
        io.admin?.onScreenDisplay.setActionBar(`§c${text}`);
    } catch {
        // left in between
    }
}

// A stack the admin put that does not stay: back to them (no admin any more: on the ground by the viewer).
function giveBack(io, stack) {
    if (!stack) return;
    if (io.admin) giveTo(io.admin, stack);
    else dropAt(io.where.dimension, io.where.location, stack);
}

// Did the admin change the cell? A non-stackable copy is only unchanged while it is the very copy placed there.
function moved(c) {
    return !sameStack(c.V, c.L) || (!!c.V && c.tok !== undefined && markOf(c.raw) !== c.tok);
}

// The admin's move in a cell: { taken, put }. A look-alike in place of the copy is all taken and all put.
function moveOf(c) {
    const d = delta(c.L, c.V);
    return d.taken || d.put ? d : { taken: c.L.clone(), put: c.V.clone(), same: false };
}

// What cell k holds now, what the admin did there (`d`) and whether that can stand (`accept`): only when
// the player kept the slot as agreed and it fits. `next` = what the cell agrees on if the move does not stand.
function readCell(io, k, spec) {
    const { s, target } = io;
    const raw = io.view.getItem(k);
    const L = s.last[k];
    const ui = isInvseeItem(raw);
    if (ui && raw.typeId !== shownId(spec, L)) io.stray = true;
    const V = ui ? undefined : clean(raw); // a label counts as empty
    const c = { k, spec, raw, shows: V, V, L, tok: s.tok[k], d: {} }; // V: what reaches the player (cutPut may trim it)
    if (c.tok !== undefined && markOf(raw) !== c.tok) io.copyOut = true; // the marked copy left its cell
    const R = target ? readReal(target, spec) : undefined;
    // An ender chest slot the player has not bought: read-only, whatever the admin did there is undone. One
    // bought while the view is open becomes an ordinary cell; one that locks under the admin's hand undoes the move.
    if (L === LOCKED || (target && spec.kind === "ender" && isLock(R))) {
        if (L === LOCKED) c.d = { put: c.V?.clone() };
        else if (moved(c)) c.d = moveOf(c);
        c.refused = !!(c.d.taken || c.d.put);
        c.next = !target || isLock(R) ? LOCKED : R;
        return c;
    }
    // touched by the player even if it reads the same (a look-alike swap, invsee_chest.js onTargetSlot): read again
    c.force = !!s.dirty?.has(spec.kind === "equip" ? "equip" : `inv${spec.index}`) && spec.kind !== "ender";
    const rChanged = !!target && (c.force || !sameStack(R, L));
    c.next = rChanged ? R : L;
    if (!moved(c)) return c;
    c.d = moveOf(c);
    c.why = target && !rChanged && c.d.put ? fitError(spec, c.V) : "";
    c.accept = !!target && !rChanged && !c.why; // else: the player left, changed the slot too (the player wins), or it does not fit
    c.refused = !c.accept;
    return c;
}

function syncControl(io, k, spec) {
    const raw = io.view.getItem(k);
    if (raw?.typeId === controlId(spec)) return;
    if (raw && !isInvseeItem(raw)) owe(io.back, clean(raw), markOf(raw)); // the admin's own item dropped on a control
    io.stray = true;
    if (io.live) io.view.setItem(k, controlStack(spec, io.s.targetName, io.s.page));
    if (spec.kind === "button") io.actions.push(spec);
}

// --- settling the page -------------------------------------------------------------------------------

// A stack owed in the settlement: `n` of it, known by its copy mark when it has one.
function owe(list, stack, tok, where) {
    if (stack) list.push({ stack, n: stack.amount, tok, where });
}
// Is `stack` (carrying `mark`) the owed item? A marked copy only by its mark, anything else by kind.
const isOwed = (o, stack, mark) => !!stack && (o.tok !== undefined ? mark === o.tok : sameKind(stack, o.stack));

// Takes the admin owes cancel against stacks they put elsewhere this tick (`against`); `cut` is told how much.
function net(owed, against, cut) {
    for (const o of owed) {
        for (const b of against) {
            if (o.n <= 0) break;
            if (b.n <= 0 || !isOwed(o, b.stack, b.tok)) continue;
            const n = Math.min(o.n, b.n);
            o.n -= n;
            b.n -= n;
            cut?.(b.c, n);
        }
    }
}

// `n` of what an accepted cell got was a copy taken from a cell whose move is undone: the cell keeps the rest.
function cutPut(c, n) {
    const put = c.d.put.amount - n;
    const left = c.V.amount - n;
    c.d = { ...c.d, put: put > 0 ? withAmount(c.d.put, put) : undefined };
    c.V = left > 0 ? withAmount(c.V, left) : undefined;
}

// An accepted move reaches the player (unless all it put was cancelled). The game can still refuse it:
// then it is undone like any other.
function apply(io, c, owed) {
    if (!c.d.taken && !c.d.put) return;
    if (writeReal(io.target, c.spec, c.V)) {
        io.log.push({ took: c.d.taken, put: c.d.put, where: slotName(c.spec) });
        c.next = c.V;
        if (c.spec.kind === "inv") (io.s.wrote ??= new Map()).set(c.spec.index, system.currentTick); // not the player's doing
        return;
    }
    tell(io, "The game would not put that item there.");
    owe(owed, c.d.taken, c.tok, slotName(c.spec));
    owe(io.back, c.d.put, markOf(c.raw));
}

// Every move of the page at once (see the top).
function settle(io, cells) {
    const owed = [];
    for (const c of cells) {
        if (!c.refused) continue;
        if (c.why) tell(io, c.why);
        owe(owed, c.d.taken, c.tok, slotName(c.spec));
        owe(io.back, c.d.put, markOf(c.raw));
    }
    net(owed, io.back);
    const puts = cells.filter((c) => c.accept && c.d.put).map((c) => ({ stack: c.d.put, n: c.d.put.amount, tok: markOf(c.raw), c }));
    net(owed, puts, cutPut);
    for (const c of cells) if (c.accept) apply(io, c, owed);
    net(owed, io.back);
    for (const o of owed) {
        if (o.n <= 0) continue;
        const short = io.admin ? reclaim(io.admin, o.stack, o.tok, o.n) : o.n;
        if (short > 0) io.log.push({ lost: { typeId: o.stack.typeId, amount: short }, where: o.where });
    }
    for (const b of io.back) if (b.n > 0) giveBack(io, b.n === b.stack.amount ? b.stack : withAmount(b.stack, b.n));
}

// Every take and put in the staff log, like the form's take / copy / clear. Items the Illegal Items
// check could take (a builder's barrier...) go on the receiver's keep list: staff moved them on purpose.
function writeLog(io) {
    const { s } = io;
    const who = io.admin?.name ?? s.adminName;
    const keepAdmin = [];
    const keepTarget = [];
    for (const e of io.log) {
        if (e.took) {
            s.took++;
            addLog("mod", who, `took ${e.took.amount}x ${e.took.typeId} from ${s.targetName} (chest view, ${e.where})`);
            if (inAnyFamily(e.took.typeId)) keepAdmin.push(e.took.typeId);
        }
        if (e.put) {
            s.put++;
            addLog("mod", who, `put ${e.put.amount}x ${e.put.typeId} into ${s.targetName}'s ${e.where} (chest view)`);
            if (inAnyFamily(e.put.typeId)) keepTarget.push(e.put.typeId);
        }
        if (e.lost) addLog("mod", who, `chest view of ${s.targetName}: ${e.lost.amount}x ${e.lost.typeId} changed on both sides at once and could not be taken back (${e.where})`);
    }
    if (keepAdmin.length && io.admin) keepItems(io.admin, keepAdmin);
    if (keepTarget.length && io.target) keepItems(io.target, keepTarget);
}

/**
 * One pass over every cell of the session's page (see the top). `admin` / `target` undefined = that side
 * has left. Returns { actions (button specs clicked), log } or undefined when the viewer is gone.
 */
export function sync(s, admin, target) {
    const view = viewContainer(s);
    if (!view) return undefined;
    s.tok ??= [];
    const alive = !!s.view?.isValid;
    if (alive) {
        s.at = { dimension: s.view.dimension, location: { ...s.view.location } };
        s.snap = undefined; // a snapshot only stands for a viewer that went before this sync could read it
    }
    const where = s.at;
    const io = { s, view, admin, target, where, live: !!(admin && target && alive), actions: [], log: [], back: [], stray: false, copyOut: false };
    const cells = [];
    for (let k = 0; k < VIEW_SIZE; k++) {
        const spec = specAt(s, k);
        if (isMapped(spec)) cells.push(readCell(io, k, spec));
        else syncControl(io, k, spec);
    }
    settle(io, cells);
    for (const c of cells) {
        s.last[c.k] = c.next === c.L || c.next === LOCKED ? c.next : agreed(c.next); // an unchanged cell keeps its copy (and its cached details)
        if (io.live) repaint(io, c);
    }
    s.dirty?.clear(); // slots of other pages are read afresh when their page is painted
    if (admin && (io.stray || cursorHasUi(admin))) {
        stripUi(admin);
        if (where) removeDroppedUi(where.dimension, where.location);
    }
    // a marked copy the admin took is cleaned once it lands in their inventory (the cursor cannot be written)
    if (admin && (s.marks || io.copyOut)) s.marks = stripCopies(admin);
    writeLog(io);
    return io;
}
