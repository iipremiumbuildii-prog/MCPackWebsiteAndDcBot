import { system } from "@minecraft/server";
import { deleteKey, listKeys, loadJSON, saveJSON, Store } from "../core/db.js";
import { warnThrottled } from "../core/events.js";
import { dimIndex, parsePosKey, posKey } from "../core/util.js";

// A busy SkyGen world holds thousands of gens, which is far too much to keep in one dynamic
// property: every single placement would re-stringify the whole world. Records are therefore
// sharded by dimension and 64x64 block region ("gens:<d>:<rx>:<rz>"), so a placement only ever
// rewrites the neighbourhood it happened in. Everything is mirrored in one flat Map for O(1)
// lookups during the break/interact events, which must stay cheap.
//
// Record shape (short keys - this is what gets stringified thousands of times):
//   { t: typeId, o: ownerId, n?: ownerName, r?: readyAt tick, d?: next drop tick }
//   Every gen has an owner. (Ownerless "public gens" were removed at the owner's request: setGen
//   refuses one, and initStorage drops any an older world still holds - the block stays as an
//   ordinary block that no longer regrows.)
const REGION = 64;
const PREFIX = "gens:";
const FLUSH_TICKS = 40;

const index = new Map(); // posKey -> record (the very object the shard object holds)
const shards = new Map(); // shard key -> { [posKey]: record }
const dirty = new Set(); // shard keys waiting to be written
const counts = new Map(); // owner id -> how many gens they own
const ownerNames = new Map(); // owner id -> last seen name (offline owners still show up)

let keyCache; // snapshot of index keys, walked by the round-robin sweep
let version = 0; // bumped whenever the set of gens changes, so callers can cache a derived list
let flushQueued = false;
let loaded = false;

// Trust is per OWNER, not per gen: trusting a friend once lets them mine every gen you own,
// including the ones you place later.  { [ownerId]: [{ i: playerId, n: name }] }
const trustStore = new Store("gentrust", () => ({}));

function shardKey(dimOrId, pos) {
    return `${PREFIX}${dimIndex(dimOrId)}:${Math.floor(pos.x / REGION)}:${Math.floor(pos.z / REGION)}`;
}

function shardKeyOf(key) {
    const p = key.split(",");
    return `${PREFIX}${p[0]}:${Math.floor(+p[1] / REGION)}:${Math.floor(+p[3] / REGION)}`;
}

function shard(sk) {
    let obj = shards.get(sk);
    if (!obj) {
        obj = {};
        shards.set(sk, obj);
    }
    return obj;
}

function bump(ownerId, delta) {
    if (!ownerId) return;
    const next = (counts.get(ownerId) ?? 0) + delta;
    if (next > 0) counts.set(ownerId, next);
    else counts.delete(ownerId);
}

// --- reading -------------------------------------------------------------------------------

export function getGen(dimOrId, pos) {
    return index.get(posKey(dimOrId, pos));
}

export function getGenByKey(key) {
    return index.get(key);
}

export function genKeys() {
    if (!keyCache) keyCache = [...index.keys()];
    return keyCache;
}

export function genCount() {
    return index.size;
}

// Changes whenever a gen is added or removed. droppers.js uses it to avoid rebuilding its machine
// list (a scan of every gen in the world) on every pass through a static world.
export function genVersion() {
    return version;
}

export function countOf(ownerId) {
    return counts.get(ownerId) ?? 0;
}

export function ownerNameOf(ownerId) {
    return ownerNames.get(ownerId);
}

// [{ id, name, count }] sorted by count, biggest first.
export function topOwners(limit = 10) {
    return [...counts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, limit)
        .map(([id, count]) => ({ id, name: ownerNames.get(id) ?? "§8(unknown)", count }));
}

export function countsByType() {
    const out = new Map();
    for (const rec of index.values()) out.set(rec.t, (out.get(rec.t) ?? 0) + 1);
    return out;
}

// Every gen inside a box, as [{ key, pos, rec }]. Used by plots/ to move the gens that stand on a
// plot along with it, which happens on every autosave, save, clear and move. Records are already
// bucketed into 64x64 shards, so only the handful of shards the box touches are walked - scanning
// the whole index cost 11 ms per call in a 20,000-gen world (tools/perf_gens.mjs).
export function gensInBox(dimOrId, min, max) {
    const d = dimIndex(dimOrId);
    const out = [];
    const rxMin = Math.floor(min.x / REGION);
    const rxMax = Math.floor(max.x / REGION);
    const rzMin = Math.floor(min.z / REGION);
    const rzMax = Math.floor(max.z / REGION);
    for (let rx = rxMin; rx <= rxMax; rx++) {
        for (let rz = rzMin; rz <= rzMax; rz++) {
            const obj = shards.get(`${PREFIX}${d}:${rx}:${rz}`);
            if (!obj) continue;
            for (const key of Object.keys(obj)) {
                const rec = index.get(key);
                if (!rec) continue; // deleted: the shard entry is gone too, this is belt and braces
                const p = key.split(",");
                const pos = { x: +p[1], y: +p[2], z: +p[3] };
                if (pos.x < min.x || pos.x > max.x) continue;
                if (pos.y < min.y || pos.y > max.y) continue;
                if (pos.z < min.z || pos.z > max.z) continue;
                out.push({ key, pos, rec });
            }
        }
    }
    return out;
}

// Every gen owned by a player, as [{ key, dimId, pos, rec }].
export function gensOf(ownerId) {
    const out = [];
    for (const [key, rec] of index) {
        if (rec.o !== ownerId) continue;
        const { dimId, pos } = parsePosKey(key);
        out.push({ key, dimId, pos, rec });
    }
    return out;
}

// --- writing -------------------------------------------------------------------------------

export function setGen(dimOrId, pos, rec) {
    if (!rec?.o) {
        warnThrottled("gens.setGen.ownerless", new Error(`refused an ownerless gen record (${rec?.t}) - public gens are not supported`));
        return undefined;
    }
    const key = posKey(dimOrId, pos);
    const old = index.get(key);
    if (old) bump(old.o, -1);
    index.set(key, rec);
    shard(shardKeyOf(key))[key] = rec;
    bump(rec.o, 1);
    if (rec.o && rec.n) ownerNames.set(rec.o, rec.n);
    if (!old) keyCache = undefined;
    version++;
    markDirty(key);
    return rec;
}

export function deleteGen(dimOrId, pos) {
    const key = posKey(dimOrId, pos);
    return deleteGenByKey(key);
}

export function deleteGenByKey(key) {
    const rec = index.get(key);
    if (!rec) return false;
    bump(rec.o, -1);
    index.delete(key);
    delete shard(shardKeyOf(key))[key];
    keyCache = undefined;
    version++;
    markDirty(key);
    return true;
}

/** Hand a standing gen to another owner (gens/reset.js). Its level, storage and miner stay. */
export function setGenOwner(key, ownerId, ownerName) {
    const rec = index.get(key);
    if (!rec || !ownerId) return false;
    bump(rec.o, -1);
    rec.o = ownerId;
    if (ownerName) rec.n = ownerName;
    else delete rec.n;
    bump(ownerId, 1);
    if (ownerName) ownerNames.set(ownerId, ownerName);
    version++;
    markDirty(key);
    return true;
}

// Call after mutating a record in place (readyAt, next drop, owner change).
export function markDirty(key) {
    dirty.add(shardKeyOf(key));
    if (flushQueued) return;
    flushQueued = true;
    system.runTimeout(() => {
        flushQueued = false;
        flushShards();
    }, FLUSH_TICKS);
}

export function flushShards() {
    if (!dirty.size) return;
    for (const sk of dirty) {
        try {
            const obj = shards.get(sk);
            if (!obj || Object.keys(obj).length === 0) {
                shards.delete(sk);
                deleteKey(sk);
            } else {
                saveJSON(sk, obj);
            }
        } catch (e) {
            warnThrottled("gens.flush", e);
        }
    }
    dirty.clear();
}

// --- trust ---------------------------------------------------------------------------------

export function getTrust(ownerId) {
    return trustStore.data[ownerId] ?? [];
}

export function isTrusted(ownerId, playerId) {
    return getTrust(ownerId).some((t) => t.i === playerId);
}

export function addTrust(ownerId, playerId, name) {
    if (ownerId === playerId) return false;
    const list = (trustStore.data[ownerId] ??= []);
    if (list.some((t) => t.i === playerId)) return false;
    list.push({ i: playerId, n: name });
    trustStore.save();
    return true;
}

export function removeTrust(ownerId, playerId) {
    const list = trustStore.data[ownerId];
    if (!list) return false;
    const i = list.findIndex((t) => t.i === playerId);
    if (i < 0) return false;
    list.splice(i, 1);
    if (!list.length) delete trustStore.data[ownerId];
    trustStore.save();
    return true;
}

/** A reset (gens/reset.js): everyone this player trusted, and every list that trusts them. */
export function dropTrustOf(playerId) {
    let n = trustStore.data[playerId]?.length ?? 0;
    delete trustStore.data[playerId];
    for (const [owner, list] of Object.entries(trustStore.data)) {
        const left = list.filter((t) => t.i !== playerId);
        if (left.length === list.length) continue;
        n += list.length - left.length;
        if (left.length) trustStore.data[owner] = left;
        else delete trustStore.data[owner];
    }
    trustStore.flush();
    return n;
}

// --- startup -------------------------------------------------------------------------------

export function initStorage() {
    if (loaded) return;
    loaded = true;
    let bad = 0;
    let ownerless = 0;
    for (const sk of listKeys(PREFIX)) {
        const obj = loadJSON(sk, undefined);
        if (!obj || typeof obj !== "object") {
            bad++;
            continue;
        }
        shards.set(sk, obj);
        for (const [key, rec] of Object.entries(obj)) {
            if (!rec || typeof rec.t !== "string") continue;
            if (!rec.o) {
                // a public gen from before they were removed: forget it, keep the block
                delete obj[key];
                dirty.add(sk);
                ownerless++;
                continue;
            }
            index.set(key, rec);
            bump(rec.o, 1);
            if (rec.o && rec.n) ownerNames.set(rec.o, rec.n);
        }
    }
    keyCache = undefined;
    version++;
    console.warn(`[SkyGen] gens: loaded ${index.size} gens from ${shards.size} regions${bad ? ` (${bad} unreadable)` : ""}.`);
    if (ownerless) {
        console.warn(`[SkyGen] gens: removed ${ownerless} old public gen(s) - public gens are no longer supported.`);
        flushShards();
    }
}

// A crash-free shutdown still has up to two seconds of unwritten placements in memory.
system.beforeEvents.shutdown.subscribe(() => flushShards());
