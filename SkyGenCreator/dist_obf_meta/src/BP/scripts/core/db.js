import { system, world } from "@minecraft/server";

// World dynamic properties hold at most 32767 BYTES per string and "§" is two bytes, so values are
// split on a conservative character count. Layout: "sg:<key>" = chunk count, "sg:<key>#<i>" = chunk i.
const CHUNK_CHARS = 10000;
const PREFIX = "sg:";

const dirty = new Set();
let flushScheduled = false;

function readRaw(key) {
    const head = world.getDynamicProperty(PREFIX + key);
    if (typeof head !== "number") return undefined;
    let text = "";
    for (let i = 0; i < head; i++) {
        const part = world.getDynamicProperty(`${PREFIX}${key}#${i}`);
        if (typeof part !== "string") return undefined;
        text += part;
    }
    return text;
}

function writeRaw(key, text) {
    const old = world.getDynamicProperty(PREFIX + key);
    const count = Math.ceil(text.length / CHUNK_CHARS);
    for (let i = 0; i < count; i++) {
        world.setDynamicProperty(`${PREFIX}${key}#${i}`, text.slice(i * CHUNK_CHARS, (i + 1) * CHUNK_CHARS));
    }
    if (typeof old === "number") {
        for (let i = count; i < old; i++) world.setDynamicProperty(`${PREFIX}${key}#${i}`, undefined);
    }
    world.setDynamicProperty(PREFIX + key, count);
}

export function loadJSON(key, fallback) {
    try {
        const text = readRaw(key);
        if (text === undefined) return fallback;
        return JSON.parse(text);
    } catch (e) {
        console.warn(`[SkyGen] could not read "${key}", using defaults: ${e}`);
        return fallback;
    }
}

export function saveJSON(key, value) {
    writeRaw(key, JSON.stringify(value));
}

export function deleteKey(key) {
    const old = world.getDynamicProperty(PREFIX + key);
    if (typeof old !== "number") return;
    for (let i = 0; i < old; i++) world.setDynamicProperty(`${PREFIX}${key}#${i}`, undefined);
    world.setDynamicProperty(PREFIX + key, undefined);
}

// Every stored key that starts with `prefix` (chunk entries excluded).
export function listKeys(prefix) {
    const out = [];
    for (const id of world.getDynamicPropertyIds()) {
        if (!id.startsWith(PREFIX + prefix) || id.includes("#")) continue;
        out.push(id.slice(PREFIX.length));
    }
    return out;
}

export function flushAll() {
    for (const store of dirty) store.flush();
}

function scheduleFlush() {
    if (flushScheduled) return;
    flushScheduled = true;
    system.runTimeout(() => {
        flushScheduled = false;
        flushAll();
    }, 40);
}

// A JSON document cached in memory. Read `.data`, mutate it, then call `.save()`; writes are
// batched (about two seconds) so a burst of changes costs one stringify. Never touches the world
// until first use, which keeps construction legal during early execution.
export class Store {
    constructor(key, fallback) {
        this.key = key;
        this.fallback = fallback;
        this.cache = undefined;
    }

    get data() {
        if (this.cache === undefined) {
            const base = typeof this.fallback === "function" ? this.fallback() : this.fallback;
            this.cache = loadJSON(this.key, base);
        }
        return this.cache;
    }

    set data(value) {
        this.cache = value;
        this.save();
    }

    save() {
        dirty.add(this);
        scheduleFlush();
    }

    flush() {
        dirty.delete(this);
        if (this.cache === undefined) return;
        try {
            saveJSON(this.key, this.cache);
        } catch (e) {
            console.warn(`[SkyGen] failed to save "${this.key}": ${e}`);
        }
    }

    reset() {
        this.cache = undefined;
        dirty.delete(this);
        deleteKey(this.key);
    }
}

system.beforeEvents.shutdown.subscribe(() => flushAll());

// Per-player JSON blob kept in the player's own dynamic properties, so it follows them and costs
// nothing while they are offline. Small objects only (one property, no chunking).
export function getPlayerData(player, key, fallback) {
    try {
        const text = player.getDynamicProperty(PREFIX + key);
        return typeof text === "string" ? JSON.parse(text) : fallback;
    } catch {
        return fallback;
    }
}

export function setPlayerData(player, key, value) {
    player.setDynamicProperty(PREFIX + key, value === undefined ? undefined : JSON.stringify(value));
}
