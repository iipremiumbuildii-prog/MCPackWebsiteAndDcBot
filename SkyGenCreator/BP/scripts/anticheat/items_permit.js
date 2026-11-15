// anticheat/items_permit.js - what one player is allowed past the ITEMS checks (anticheat/items.js):
//
// The creative pass of the Creative Lock. A pack feature that puts a player in creative ON PURPOSE
// calls permitGameMode() right before its own setGameMode, and the lock leaves that player alone:
// today that is the staff menu's Game Mode screen (staff/tools.js openGameMode), which any moderator
// may use on anyone. The pass is a player dynamic property, so it survives a relog. It ends when the
// player goes back to survival or adventure (anticheat/items.js clears it on playerGameModeChange); a
// trip through spectator keeps it, so staff/control.js endSpectate can put a moderator back in creative.
//
// The keep list: item ids this player may hold even when they are on the Illegal Items list, because
// they got them honestly - what they held when they left creative with permission (a builder's
// barriers, a moderator's light blocks), what staff gave back from Taken Items, and what Discord
// staff gave them (discord/give.js, a console "give" from Discord). Also a player dynamic property.
//
// A leaf module on purpose (no pack imports beyond core/util.js): staff/tools.js and discord/ import it
// without pulling the whole anti-cheat (and its staff/ imports) into an import cycle.
import { GameMode, world } from "@minecraft/server";
import { withNamespace } from "../core/util.js";

export const CREATIVE_PASS = "ac:creative_ok";
export const KEPT_ITEMS = "ac:kept_items";
// Every spawn egg and every default family fit with room to spare; ~30 bytes an id keeps the property
// far below the 32 KB a dynamic property string may hold.
export const KEPT_MAX = 300;

/** Call right before a pack feature's own setGameMode(mode): creative gets the pass, anything else is a no-op. */
export function permitGameMode(player, mode) {
    if (mode !== GameMode.Creative) return;
    try {
        player.setDynamicProperty(CREATIVE_PASS, true);
    } catch {
        // the player left in between - nothing to permit
    }
}

export function hasCreativePass(player) {
    try {
        return player.getDynamicProperty(CREATIVE_PASS) === true;
    } catch {
        return false;
    }
}

/** Remove the pass (not inside a before-event: it writes a dynamic property). */
export function clearCreativePass(player) {
    try {
        if (player.getDynamicProperty(CREATIVE_PASS) !== undefined) player.setDynamicProperty(CREATIVE_PASS, undefined);
    } catch {
        // the player left in between
    }
}

// --- the keep list ---------------------------------------------------------------------------------

const keptCache = new Map(); // player id -> Set, read once per session and kept in step with writes

/** The ids this player may keep (a Set; read-only use - add through keepItems). */
export function keptItems(player) {
    let set = keptCache.get(player.id);
    if (set) return set;
    set = new Set();
    try {
        const raw = player.getDynamicProperty(KEPT_ITEMS);
        if (typeof raw === "string") for (const id of JSON.parse(raw)) if (typeof id === "string") set.add(id);
    } catch {
        // unreadable: an empty list (the check is then as strict as for anyone else)
    }
    keptCache.set(player.id, set);
    return set;
}

/** Add item ids to the player's keep list (not inside a before-event: it writes a dynamic property). */
export function keepItems(player, ids) {
    const set = keptItems(player);
    let added = false;
    for (const raw of ids) {
        if (!raw || set.size >= KEPT_MAX) continue;
        const id = withNamespace(raw);
        if (set.has(id)) continue;
        set.add(id);
        added = true;
    }
    if (!added) return;
    try {
        player.setDynamicProperty(KEPT_ITEMS, JSON.stringify([...set]));
    } catch {
        // the player left in between: the session copy goes with them
    }
}

/** Empty the player's keep list (a reset). */
export function clearKeptItems(player) {
    keptCache.delete(player.id);
    try {
        player.setDynamicProperty(KEPT_ITEMS, undefined);
    } catch {
        // the player left in between
    }
}

/** Forget the session copy of a player who left. */
export function forgetKept(playerId) {
    keptCache.delete(playerId);
}

const TOKEN_RE = /"([^"]*)"|(\S+)/g;

/**
 * A console command run for staff (discord/actions.js): "give <target> <item>" or "replaceitem entity
 * <target> <slot type> <slot> <item>" (also after "execute ... run") puts the item on the keep list of
 * the online player(s) it names - a selector (@a, @p...) counts every online player. Call it BEFORE
 * the command runs.
 */
export function keepCommandGive(text) {
    const m = /(?:^|\s|\/)(give|replaceitem)\s+(.+)$/.exec(String(text ?? "").trim());
    if (!m) return;
    const toks = [...m[2].matchAll(TOKEN_RE)].map((t) => t[1] ?? t[2]);
    const [target, item] = m[1] === "give" ? [toks[0], toks[1]] : toks[0] === "entity" ? [toks[1], toks[4]] : [];
    if (!target || !item || !/^[a-z0-9_.:-]+$/i.test(item)) return;
    const players = world.getAllPlayers();
    const low = target.toLowerCase();
    for (const p of target.startsWith("@") ? players : players.filter((x) => x.name.toLowerCase() === low)) keepItems(p, [item]);
}
