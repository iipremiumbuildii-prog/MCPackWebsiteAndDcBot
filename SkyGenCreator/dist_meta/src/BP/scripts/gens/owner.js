// gens/owner.js - "whose gen is this?" A player who goes for a gen that is not theirs is told whose it
// is: hitting it, breaking it, an admin picking it up, and getting hold of the egg an admin picked up
// off somebody else's gen (it says "Owner: <name>", gens/eggs.js) - off the ground, out of a chest or
// any other way. Their own gen or egg: nothing. Who MAY mine or pick up a gen is still decided by
// mine.js and actions.js exactly as before; this file only says whose it is.
//
// A notice is the action bar (the action-bar HUD stands aside for it, hud/hud.js suspendHud) plus,
// the first time for that owner, one chat line. A player gets at most one notice every NOTICE_TICKS,
// and the chat line about the same owner only again after AGAIN_TICKS - counted per OWNER, not per
// gen, so going along a row of somebody's gens (or a teammate mining a friend's gens on a team plot)
// fills nothing. A notice raised inside a read-only before event is shown a tick later.
import { system, world } from "@minecraft/server";
import { warnThrottled } from "../core/events.js";
import { err } from "../core/ui.js";
import { suspendHud } from "../hud/hud.js";
import { getKnown } from "../staff/players.js";
import { eggOwnerOf } from "./eggs.js";
import { ownerNameOf } from "./storage.js";

const NOTICE_TICKS = 40; // 2 s
const AGAIN_TICKS = 20 * 60; // the same owner's gens: the chat line (and an allowed miner's action bar) once a minute
const EGG_AGAIN_TICKS = 20 * 300; // the same owner's egg: once in five minutes - moving it about says nothing
const TOLD_MAX = 32; // owners remembered per player; the oldest is forgotten first

const lastNotice = new Map(); // player id -> tick of their last notice
// player id -> Map(what -> tick told in full), what = "gen:<owner id>" or "egg:<owner name>"
const told = new Map();

function toldAt(playerId, what) {
    return told.get(playerId)?.get(what);
}

function remember(playerId, what, now) {
    let m = told.get(playerId);
    if (!m) told.set(playerId, (m = new Map()));
    m.delete(what); // re-inserted, so the Map's first key is always the oldest
    m.set(what, now);
    if (m.size > TOLD_MAX) m.delete(m.keys().next().value);
}

/**
 * The owner's name: the record's own, the last name storage saw for that id, the known-players
 * register (staff/players.js), an online player with that id - or undefined.
 */
export function genOwnerName(rec) {
    if (!rec?.o) return undefined;
    if (rec.n) return rec.n;
    const seen = ownerNameOf(rec.o);
    if (seen) return seen;
    try {
        const known = getKnown(rec.o)?.n;
        if (known) return known;
    } catch (e) {
        warnThrottled("gens.owner.known", e);
    }
    return world.getAllPlayers().find((p) => p.id === rec.o)?.name;
}

const belongsText = (name, colour = "§c") => `${colour}This gen belongs to §f${name ?? "another player"}${colour}.`;

function actionBar(player, text) {
    suspendHud(player, NOTICE_TICKS);
    player.onScreenDisplay.setActionBar(text);
}

/**
 * Tell `player` whose gen `rec` is. kind "refused": they may not mine it - red, with a chat line the
 * first time for that owner. kind "info": they may (trusted, an admin, others-can-mine, a team plot) -
 * a grey action bar only, once a minute per owner. Nothing for their own gen. Safe inside a before event.
 * @returns {boolean} whether a notice was queued
 */
export function tellOwner(player, rec, kind = "refused") {
    if (!rec?.o || rec.o === player.id) return false;
    const now = system.currentTick;
    if (now - (lastNotice.get(player.id) ?? -1e9) < NOTICE_TICKS) return false;
    const what = `gen:${rec.o}`;
    const at = toldAt(player.id, what);
    const fresh = at === undefined || now - at >= AGAIN_TICKS;
    if (!fresh && kind !== "refused") return false;
    lastNotice.set(player.id, now);
    if (fresh) remember(player.id, what, now);
    const owner = { o: rec.o, n: rec.n }; // a snapshot: the record may be gone a tick from now
    system.run(() => {
        if (!player.isValid) return;
        const name = genOwnerName(owner);
        try {
            actionBar(player, belongsText(name, kind === "refused" ? "§c" : "§7"));
            if (fresh && kind === "refused") err(player, `This gen belongs to §f${name ?? "another player"}§c.`);
        } catch (e) {
            warnThrottled("gens.owner.tell", e);
        }
    });
    return true;
}

/**
 * An admin just picked up `name`'s gen (actions.js names them in its own chat line): the action bar,
 * always - it is one deliberate click - and the egg they now hold needs no notice of its own.
 */
export function tellPickedUp(player, name) {
    const now = system.currentTick;
    lastNotice.set(player.id, now);
    if (name) remember(player.id, `egg:${name}`, now);
    try {
        actionBar(player, `§eThis gen belonged to §f${name ?? "another player"}§e.`);
    } catch (e) {
        warnThrottled("gens.owner.pickup", e);
    }
}

/**
 * Somebody's egg (see eggs.js setEggOwner) reached `player`'s inventory. Normal context only. The 2 s
 * limit holds here too: a handful of different owners' eggs taken out of a chest at once is ONE line,
 * and the eggs not named are not remembered, so the next time one of them moves it is its turn.
 */
export function tellEggOwner(player, name) {
    if (!name || name === player.name) return false;
    const now = system.currentTick;
    if (now - (lastNotice.get(player.id) ?? -1e9) < NOTICE_TICKS) return false;
    const at = toldAt(player.id, `egg:${name}`);
    if (at !== undefined && now - at < EGG_AGAIN_TICKS) return false;
    remember(player.id, `egg:${name}`, now);
    lastNotice.set(player.id, now);
    actionBar(player, belongsText(name));
    err(player, `This gen egg belongs to §f${name}§c.`);
    return true;
}

// Every way an item reaches an inventory - picked up, taken out of a chest, handed over - ends here.
// Most stacks carry no lore at all, so this is one getLore() call for nearly everything.
world.afterEvents.playerInventoryItemChange.subscribe((ev) => {
    try {
        const name = eggOwnerOf(ev.itemStack);
        if (name && ev.player?.isValid) tellEggOwner(ev.player, name);
    } catch (e) {
        warnThrottled("gens.owner.egg", e);
    }
});

world.afterEvents.playerLeave.subscribe((ev) => {
    lastNotice.delete(ev.playerId);
    told.delete(ev.playerId);
});
