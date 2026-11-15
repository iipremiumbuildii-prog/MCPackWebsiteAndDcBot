// Honest mock of @minecraft/server 2.1.0 for the offline SkyGen Creator harness.
// Everything an event, enum or read-only rule can be wrong about is derived at load time from the
// real typings (see typings.mjs) instead of hand-typed here, so this file cannot silently answer to
// an API that Mojang never shipped. What this file does NOT model is listed in harness/README.txt.
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseTypings, parseVanillaIds } from "./typings.mjs";
import { blockFromRay } from "./ray_molang.js";
import { enchantFamily, packHasEnchantable, takesEnchant } from "./enchant_slots.js";
export { MolangVariableMap } from "./ray_molang.js";

const HERE = fileURLToPath(new URL(".", import.meta.url));
// The beta typings live inside the project (check_beta/, byte-identical to the old ../typings copy
// that stayed behind in the Temp scratchpad when the project moved to C:\Users\Jordan\SkyGenCreator).
const T = parseTypings(fileURLToPath(new URL("../../check_beta/api-server-2.11.0-beta.d.ts", import.meta.url)));

function loadVanillaIds(rel) {
    try {
        return parseVanillaIds(fileURLToPath(new URL(rel, import.meta.url)));
    } catch (e) {
        console.warn(`[mock] could not read ${rel}, custom/vanilla id checks will be permissive: ${e.message}`);
        return new Set();
    }
}
const VANILLA_BLOCK_IDS = loadVanillaIds("../../check/node_modules/@minecraft/vanilla-data/lib/mojang-block.d.ts");
const VANILLA_ITEM_IDS = loadVanillaIds("../../check/node_modules/@minecraft/vanilla-data/lib/mojang-item.d.ts");
const VANILLA_ENCHANT_IDS = loadVanillaIds("../../check/node_modules/@minecraft/vanilla-data/lib/mojang-enchantment.d.ts");

// Pack-defined ids (BP/items, BP/entities) are real too - a fresh pack with no data files yet should
// honestly fail to look up "sg:wand" until the data builder adds it, not fall back to pretending.
function scanPackIds(dir, kind) {
    const out = new Set();
    let entries;
    try {
        entries = readdirSync(dir, { withFileTypes: true, recursive: true });
    } catch {
        return out;
    }
    for (const ent of entries) {
        if (!ent.isFile() || !ent.name.endsWith(".json")) continue;
        try {
            const json = JSON.parse(readFileSync(`${ent.parentPath ?? ent.path}/${ent.name}`, "utf8"));
            const id = json?.[kind]?.description?.identifier;
            if (id) out.add(id);
        } catch {
            // malformed data JSON is guard.mjs's job to report, not the mock's
        }
    }
    return out;
}
const PACK_ITEM_IDS = scanPackIds(fileURLToPath(new URL("../../BP/items", import.meta.url)), "minecraft:item");
const PACK_ENTITY_IDS = scanPackIds(fileURLToPath(new URL("../../BP/entities", import.meta.url)), "minecraft:entity");

// What the real Dimension.spawnEntity refuses: an entity whose definition says "is_summonable": false
// (minecraft:small_fireball, fireball, thrown_trident, ender_pearl ... - /summon refuses them too).
// Vanilla's flags come from the game's own behavior packs (harness/data/vanilla_entities.json, built
// by scratchpad/investigate/gen_vanilla_entities.mjs: s = is_summonable, p = has minecraft:projectile);
// a BP/entities file with the same identifier replaces vanilla's definition, as in the game. An id in
// neither stays permissive (unknown ids are not modelled). The SkyGen owner's first in-game projectile
// ability ("Emberline: Nothing could be thrown here.") failed on exactly this while the old,
// permissive mock let every test pass.
function loadVanillaEntities() {
    try {
        return JSON.parse(readFileSync(fileURLToPath(new URL("../data/vanilla_entities.json", import.meta.url)), "utf8")).entities ?? {};
    } catch (e) {
        console.warn(`[mock] could not read harness/data/vanilla_entities.json, spawnEntity is permissive: ${e.message}`);
        return {};
    }
}
function scanPackEntityFlags(dir) {
    const out = new Map();
    let entries;
    try {
        entries = readdirSync(dir, { withFileTypes: true, recursive: true });
    } catch {
        return out;
    }
    for (const ent of entries) {
        if (!ent.isFile() || !ent.name.endsWith(".json")) continue;
        try {
            const def = JSON.parse(readFileSync(`${ent.parentPath ?? ent.path}/${ent.name}`, "utf8"))?.["minecraft:entity"];
            const id = def?.description?.identifier;
            if (!id) continue;
            const groups = Object.values(def.component_groups ?? {});
            const p = !!def.components?.["minecraft:projectile"] || groups.some((g) => !!g?.["minecraft:projectile"]);
            // inv: the minecraft:inventory component (base components only), for dressSpawned
            const inv = def.components?.["minecraft:inventory"];
            out.set(id, { s: def.description.is_summonable === true, p, ...(inv ? { inv } : {}) });
        } catch {
            // guard.mjs reports malformed JSON
        }
    }
    return out;
}
const VANILLA_ENTITIES = loadVanillaEntities();
const PACK_ENTITY_FLAGS = scanPackEntityFlags(fileURLToPath(new URL("../../BP/entities", import.meta.url)));
function entityFlags(id) {
    return PACK_ENTITY_FLAGS.get(id) ?? VANILLA_ENTITIES[id];
}

// The real module's error class for a refused spawn (index.d.ts: class EntitySpawnError extends Error).
export class EntitySpawnError extends Error {
    constructor(message) {
        super(message);
        this.name = "EntitySpawnError";
    }
}
// A pack block (BP/blocks) is a real block, and the game gives every custom block an item of the same id.
const PACK_BLOCK_IDS = scanPackIds(fileURLToPath(new URL("../../BP/blocks", import.meta.url)), "minecraft:block");
const ALL_BLOCK_IDS = new Set([...VANILLA_BLOCK_IDS, ...PACK_BLOCK_IDS]);
const ALL_ITEM_IDS = new Set([...VANILLA_ITEM_IDS, ...PACK_ITEM_IDS, ...PACK_BLOCK_IDS]);

function normId(id) {
    return typeof id === "string" && !id.includes(":") ? `minecraft:${id}` : id;
}

// --- enums, sourced only from the parsed typings --------------------------------------------
function E(name) {
    const members = T.enums.get(name);
    if (!members) throw new Error(`[mock] typings parse found no enum "${name}" - check api-server-2.1.0.d.ts`);
    return Object.freeze(Object.fromEntries(members));
}
export const CommandPermissionLevel = E("CommandPermissionLevel");
export const CustomCommandParamType = E("CustomCommandParamType");
export const CustomCommandStatus = E("CustomCommandStatus");
export const CustomCommandSource = E("CustomCommandSource");
export const PlayerPermissionLevel = E("PlayerPermissionLevel");
export const GameMode = E("GameMode");
export const Direction = E("Direction");
export const DisplaySlotId = E("DisplaySlotId");
export const ObjectiveSortOrder = E("ObjectiveSortOrder");
export const StructureRotation = E("StructureRotation");
export const StructureMirrorAxis = E("StructureMirrorAxis");
export const StructureSaveMode = E("StructureSaveMode");
export const EquipmentSlot = E("EquipmentSlot");
export const ItemLockMode = E("ItemLockMode");
export const BlockVolumeIntersection = E("BlockVolumeIntersection");
export const EntityDamageCause = E("EntityDamageCause");
export const DyeColor = E("DyeColor");
export const Difficulty = E("Difficulty");
export const WeatherType = E("WeatherType");
export const HudElement = E("HudElement");
export const HudVisibility = E("HudVisibility");
export const ScoreboardIdentityType = E("ScoreboardIdentityType");
// Camera / input surface (cinema/).
export const EasingType = E("EasingType");
export const InputPermissionCategory = E("InputPermissionCategory");
export const InputButton = E("InputButton");
export const ButtonState = E("ButtonState");
// Device kind (core/platform.js).
export const PlatformType = E("PlatformType");

// --- phase enforcement: early | readonly | normal --------------------------------------------
let basePhase = "early";
let excursion = null;
function currentPhase() {
    return excursion ?? basePhase;
}
function runExcursion(name, fn) {
    const prev = excursion;
    excursion = name;
    try {
        return fn();
    } finally {
        excursion = prev;
    }
}
function guard(cls, member, fn) {
    const key = `${cls}.${member}`;
    return function guarded(...args) {
        const phase = currentPhase();
        if (phase === "early" && !T.earlyOk.has(key)) {
            throw new Error(
                `[mock] early-execution violation: ${key}() is not /*EARLY-OK*/ in @minecraft/server 2.1.0. ` +
                    `Module top level (and system.beforeEvents.startup) may only declare things, subscribe, and use system.run*.`,
            );
        }
        if (phase === "readonly" && T.noReadonly.has(key)) {
            throw new Error(
                `[mock] read-only violation: ${key}() cannot run inside a before-event or command callback. ` +
                    `Defer the change with system.run(() => ...).`,
            );
        }
        return fn.apply(this, args);
    };
}

function checkDynamicPropertyValue(value) {
    if (typeof value === "string" && Buffer.byteLength(value, "utf8") > 32767) {
        throw new Error("[mock] dynamic property string exceeds 32767 bytes");
    }
}

// --- harness bookkeeping ----------------------------------------------------------------------
const exceptions = [];
let warnings = [];
const realWarn = console.warn.bind(console);
console.warn = (...args) => {
    warnings.push(args.map((a) => (a instanceof Error ? (a.stack ?? String(a)) : String(a))).join(" "));
};

let currentTick = 0;
const timers = []; // { id, dueTick, interval, fn }
const jobs = []; // { id, gen }
let nextTimerId = 1;
const JOB_STEPS_PER_TICK = 2000;

function scheduleTimeout(fn, delay = 0) {
    const id = nextTimerId++;
    timers.push({ id, dueTick: currentTick + delay, interval: undefined, fn });
    return id;
}
function scheduleInterval(fn, interval = 0) {
    const id = nextTimerId++;
    timers.push({ id, dueTick: currentTick + Math.max(1, interval), interval: Math.max(1, interval), fn });
    return id;
}
function clearTimerOrJob(id) {
    const ti = timers.findIndex((t) => t.id === id);
    if (ti >= 0) timers.splice(ti, 1);
    const ji = jobs.findIndex((j) => j.id === id);
    if (ji >= 0) jobs.splice(ji, 1);
}

function runOneTick() {
    currentTick++;
    const due = timers.filter((t) => t.dueTick <= currentTick);
    for (const t of due) {
        if (t.interval === undefined) clearTimerOrJob(t.id);
        else t.dueTick = currentTick + t.interval;
        try {
            runExcursion(null, () => t.fn());
        } catch (e) {
            exceptions.push(e);
        }
    }
    for (const job of [...jobs]) {
        try {
            let steps = 0;
            let res = { done: false };
            while (!res.done && steps < JOB_STEPS_PER_TICK) {
                res = job.gen.next();
                steps++;
            }
            if (res.done) clearTimerOrJob(job.id);
        } catch (e) {
            exceptions.push(e);
            clearTimerOrJob(job.id);
        }
    }
}

// --- world state -------------------------------------------------------------------------------
const dynamicProps = new Map();
const broadcasts = []; // every world.sendMessage(), in order
let timeOfDay = 0; // the day clock world.getTimeOfDay()/setTimeOfDay() read and write
const players = new Map(); // id -> player
const entitiesById = new Map();
let nextEntityNum = 1;

function makeSignalMap(holderName) {
    const names = T.eventHolders.get(holderName) ?? new Map();
    const subs = new Map();
    const holder = {};
    for (const name of names.keys()) {
        const list = [];
        subs.set(name, list);
        holder[name] = {
            subscribe(cb) {
                list.push(cb);
                return cb;
            },
            unsubscribe(cb) {
                const i = list.indexOf(cb);
                if (i >= 0) list.splice(i, 1);
            },
        };
    }
    return { holder, subs };
}
const { holder: worldAfterEvents, subs: worldAfterSubs } = makeSignalMap("WorldAfterEvents");
const { holder: worldBeforeEvents, subs: worldBeforeSubs } = makeSignalMap("WorldBeforeEvents");
const { holder: systemAfterEvents, subs: systemAfterSubs } = makeSignalMap("SystemAfterEvents");
const { holder: systemBeforeEvents, subs: systemBeforeSubs } = makeSignalMap("SystemBeforeEvents");

function dispatchAfter(subs, name, ev) {
    for (const cb of subs.get(name) ?? []) {
        try {
            cb(ev);
        } catch (e) {
            exceptions.push(e);
        }
    }
    return ev;
}
function dispatchBefore(subs, name, ev) {
    return runExcursion("readonly", () => {
        for (const cb of subs.get(name) ?? []) {
            try {
                cb(ev);
            } catch (e) {
                exceptions.push(e);
            }
        }
        return ev;
    });
}

// --- blocks / dimensions ------------------------------------------------------------------------
// The overworld's heightRange exactly as the engine reports it: max is EXCLUSIVE (-64..320 means
// blocks at y -64..319). An older mock said max 319, so the pack's `max - 1` found 318 here and 319
// in game - the harness then tested a different world top from the one players have.
const HEIGHT_RANGE = { min: -64, max: 320 };
const TOP_Y = HEIGHT_RANGE.max - 1; // the highest block
const inHeight = (y) => y >= HEIGHT_RANGE.min && y <= TOP_Y;

// @minecraft/common's InvalidArgumentError, with the engine's own text for a structure volume
// that is not wholly inside the world (createFromWorld and place both throw it; the owner saw
// "InvalidArgumentError: Invalid value passed to argument [2]. Invalid structure bounds. Block
// volume contains blocks that are outside of the world bounds." from a plot save in 1.26.52).
class InvalidArgumentError extends Error {
    constructor(message) {
        super(message);
        this.name = "InvalidArgumentError";
    }
}
function structureBoundsError(arg) {
    return new InvalidArgumentError(
        `Invalid value passed to argument [${arg}]. Invalid structure bounds. Block volume contains blocks that are outside of the world bounds.`,
    );
}
const unloadedChunks = new Set(); // "dimId,cx,cz"
function chunkKey(dimId, x, z) {
    return `${dimId},${Math.floor(x / 16)},${Math.floor(z / 16)}`;
}

// Ticking areas, driven by Dimension.runCommand("tickingarea add|remove ..."): the only command
// the pack needs to see work (plots/forceload.js). A chunk inside an area counts as loaded,
// whatever markUnloaded() says, once `tickingAreaDelay` ticks have passed - the time a real
// server takes to bring the chunks in (setTickingAreaDelay(Infinity) = they never arrive).
// Bedrock allows 10 per world: adding an 11th fails the command, and so does removing a name
// that does not exist - runCommand throws a CommandError for both, as the typings document for
// "erroneous cases". Every other command is still the do-nothing stub. Areas are WORLD state, so
// reloadScripts() keeps them, like a real restart.
const TICKING_AREA_LIMIT = 10;
const tickingAreas = []; // { name, dimId, cx0, cx1, cz0, cz1, readyAt }
let tickingAreaDelay = 2;
function chunkUnloaded(dimId, x, z) {
    if (!unloadedChunks.has(chunkKey(dimId, x, z))) return false;
    const cx = Math.floor(x / 16);
    const cz = Math.floor(z / 16);
    return !tickingAreas.some((a) => a.dimId === dimId && currentTick >= a.readyAt && cx >= a.cx0 && cx <= a.cx1 && cz >= a.cz0 && cz <= a.cz1);
}
function runDimensionCommand(dimId, cmd) {
    const t = String(cmd).trim().split(/\s+/);
    if (t[0] !== "tickingarea") return { successCount: 0 };
    if (t[1] === "add" && t.length >= 9) {
        const n = t.slice(2, 8).map(Number);
        if (n.some((v) => !Number.isFinite(v))) throw new Error(`[mock] CommandError: bad coordinates in "${cmd}"`);
        if (tickingAreas.length >= TICKING_AREA_LIMIT) throw new Error("[mock] CommandError: the maximum number of ticking areas has been reached");
        const [x0, , z0, x1, , z1] = n;
        tickingAreas.push({
            name: t[8],
            dimId,
            cx0: Math.floor(Math.min(x0, x1) / 16),
            cx1: Math.floor(Math.max(x0, x1) / 16),
            cz0: Math.floor(Math.min(z0, z1) / 16),
            cz1: Math.floor(Math.max(z0, z1) / 16),
            readyAt: currentTick + tickingAreaDelay,
        });
        return { successCount: 1 };
    }
    if (t[1] === "remove" && t[2]) {
        const before = tickingAreas.length;
        for (let i = tickingAreas.length - 1; i >= 0; i--) {
            if (tickingAreas[i].name === t[2] && tickingAreas[i].dimId === dimId) tickingAreas.splice(i, 1);
        }
        if (tickingAreas.length === before) throw new Error(`[mock] CommandError: no ticking area named "${t[2]}"`);
        return { successCount: before - tickingAreas.length };
    }
    throw new Error(`[mock] CommandError: unsupported tickingarea syntax "${cmd}"`);
}

function makeBlockPermutation(typeId, states = {}) {
    const id = normId(typeId);
    return {
        type: { id },
        typeId: id,
        getAllStates: () => ({ ...states }),
        getState: (name) => states[name],
        withState: (name, value) => makeBlockPermutation(id, { ...states, [name]: value }),
        matches: (name, wantStates) => {
            if (normId(name) !== id) return false;
            if (!wantStates) return true;
            return Object.entries(wantStates).every(([k, v]) => states[k] === v);
        },
        getTags: () => [],
        hasTag: () => false,
        canBeDestroyedByLiquidSpread: () => false,
        canContainLiquid: () => false,
        isLiquidBlocking: () => false,
        liquidSpreadCausesSpawn: () => false,
        getItemStack: (amount = 1) => itemFormOf(id, amount),
    };
}
// BlockPermutation.getItemStack / Block.getItemStack return `ItemStack | undefined` in 2.1.0: a
// block with no item form (water, fire, portals) has none. The mock only knows ids, so "no item
// with the same id" stands in for "no item form". That is conservative: the real engine maps a few
// blocks to a DIFFERENTLY named item (redstone_wire -> redstone), which the mock reports as none.
function itemFormOf(blockId, amount = 1) {
    return ALL_ITEM_IDS.has(blockId) ? new ItemStack(blockId, amount) : undefined;
}
export const BlockPermutation = {
    resolve: guard("BlockPermutation", "resolve", (id, states) => {
        const norm = normId(id);
        if (!ALL_BLOCK_IDS.has(norm)) {
            throw new Error(`[mock] BlockPermutation.resolve: "${id}" is not a valid block in @minecraft/vanilla-data 1.26.51`);
        }
        return makeBlockPermutation(norm, states);
    }),
};
export const BlockTypes = {
    get: (id) => (ALL_BLOCK_IDS.has(normId(id)) ? { id: normId(id) } : undefined),
    getAll: () => [...ALL_BLOCK_IDS].map((id) => ({ id })),
};
export const ItemTypes = {
    get: (id) => (ALL_ITEM_IDS.has(normId(id)) ? { id: normId(id) } : undefined),
    getAll: () => [...ALL_ITEM_IDS].map((id) => ({ id })),
};
export class EnchantmentType {
    constructor(id) {
        this.id = normId(id);
        this.maxLevel = 5;
    }
}
export const EnchantmentTypes = {
    get: (id) => (VANILLA_ENCHANT_IDS.has(normId(id)) ? new EnchantmentType(id) : undefined),
    getAll: () => [...VANILLA_ENCHANT_IDS].map((id) => new EnchantmentType(id)),
};

function makeDimension(id) {
    const blocks = new Map(); // "x,y,z" -> permutation
    const dim = {
        id,
        heightRange: { ...HEIGHT_RANGE },
        getBlock: guard("Dimension", "getBlock", (loc) => {
            if (!inHeight(loc.y)) {
                throw new Error(`[mock] Dimension.getBlock: y=${loc.y} is outside the height range ${HEIGHT_RANGE.min}..${TOP_Y}`);
            }
            if (chunkUnloaded(id, loc.x, loc.z)) return undefined;
            return makeBlockView(dim, loc, blocks);
        }),
        // Air is the default, so it is stored as "no entry": the map stays sparse however many
        // 64x64 columns the plot suites clear and restore (same answers, far less memory).
        setBlockType: guard("Dimension", "setBlockType", (loc, typeId) => {
            assertInHeight(loc);
            putBlock(blocks, loc, makeBlockPermutation(typeId));
        }),
        setBlockPermutation: guard("Dimension", "setBlockPermutation", (loc, perm) => {
            assertInHeight(loc);
            putBlock(blocks, loc, perm);
        }),
        fillBlocks: guard("Dimension", "fillBlocks", (volume, permOrType, options = {}) => {
            const perm = typeof permOrType === "string" || permOrType?.id ? makeBlockPermutation(permOrType.id ?? permOrType) : permOrType;
            const filter = options.blockFilter ?? {};
            const changed = [];
            for (const loc of iterateVolume(volume)) {
                const inRange = inHeight(loc.y);
                const unloaded = chunkUnloaded(id, loc.x, loc.z);
                if (!inRange || unloaded) {
                    if (options.ignoreChunkBoundErrors) continue;
                    throw new Error(`[mock] Dimension.fillBlocks: ${vecStr(loc)} is ${!inRange ? "outside the height range" : "in an unloaded chunk"}`);
                }
                const existing = blocks.get(posKey(loc));
                const existingId = existing?.typeId ?? "minecraft:air";
                if (filter.includeTypes && !filter.includeTypes.map(normId).includes(existingId)) continue;
                if (filter.excludeTypes && filter.excludeTypes.map(normId).includes(existingId)) continue;
                putBlock(blocks, loc, perm);
                changed.push(loc);
            }
            return new ListBlockVolume(changed);
        }),
        // Real member (Dimension.containsBlock): true when at least one block in the volume passes
        // the filter. Throws for a volume reaching into an unloaded chunk unless allowUnloadedChunks.
        // Only the type filters are modelled (the plots module asks "anything but air?").
        containsBlock: guard("Dimension", "containsBlock", (volume, filter = {}, allowUnloadedChunks = false) => {
            const min = volume.getMin();
            const max = volume.getMax();
            if (!allowUnloadedChunks) {
                for (let x = min.x; x <= max.x; x++) {
                    for (let z = min.z; z <= max.z; z++) {
                        if (chunkUnloaded(id, x, z)) throw new Error(`[mock] Dimension.containsBlock: ${x}, ${z} is in an unloaded chunk`);
                    }
                }
            }
            const inc = filter.includeTypes?.map(normId);
            const exc = filter.excludeTypes?.map(normId);
            const passes = (typeId) => (!inc || inc.includes(typeId)) && (!exc || !exc.includes(typeId));
            const box = { min, max };
            // The empty (air) positions pass too when the filter lets air through.
            const volumeSize = (max.x - min.x + 1) * (max.y - min.y + 1) * (max.z - min.z + 1);
            let stored = 0;
            for (const [key, perm] of blocks) {
                const [x, y, z] = key.split(",").map(Number);
                if (x < box.min.x || x > box.max.x || y < box.min.y || y > box.max.y || z < box.min.z || z > box.max.z) continue;
                if (allowUnloadedChunks && chunkUnloaded(id, x, z)) continue;
                stored++;
                if (passes(perm.typeId)) return true;
            }
            return stored < volumeSize && passes("minecraft:air");
        }),
        // Real 2.1.0 member (Dimension.getTopmostBlock, /*NO-READONLY*/): the highest non-air block
        // in the column, or undefined when the column is empty or the chunk is not loaded.
        getTopmostBlock: guard("Dimension", "getTopmostBlock", (locationXZ, minHeight = HEIGHT_RANGE.min) => {
            if (chunkUnloaded(id, locationXZ.x, locationXZ.z)) return undefined;
            for (let y = TOP_Y; y >= Math.max(minHeight, HEIGHT_RANGE.min); y--) {
                const loc = { x: locationXZ.x, y, z: locationXZ.z };
                const perm = blocks.get(posKey(loc));
                if (perm && perm.typeId !== "minecraft:air") return makeBlockView(dim, loc, blocks);
            }
            return undefined;
        }),
        // Real member (Dimension.getBlockFromRay): the first stopping block along the ray (ray_molang.js)
        getBlockFromRay: guard("Dimension", "getBlockFromRay", (location, direction, options = {}) =>
            blockFromRay(location, direction, options, {
                normId,
                cellAt: (c) => (inHeight(c.y) && !chunkUnloaded(id, c.x, c.z) ? blocks.get(posKey(c)) : undefined),
                view: (c) => makeBlockView(dim, c, blocks),
            }),
        ),
        // A removed entity is never listed - nor read (its dimension would throw, as in game).
        getEntities: guard("Dimension", "getEntities", (options = {}) => filterEntities([...entitiesById.values()].filter((e) => e.isValid !== false && e.dimension === dim), options)),
        getPlayers: guard("Dimension", "getPlayers", (options = {}) => filterEntities([...players.values()].filter((p) => p.dimension === dim), options)),
        // Refuses a type that is not summonable (entityFlags above), like the engine. A projectile
        // gets a minecraft:projectile component and a wolf a minecraft:tameable one (a spawned wolf
        // is a wild one), so the pack's launch and taming code runs against something real.
        spawnEntity: guard("Dimension", "spawnEntity", (typeId, loc) => {
            const tid = normId(typeId);
            const flags = entityFlags(tid);
            if (flags && !flags.s) throw new EntitySpawnError(`[mock] Dimension.spawnEntity: ${tid} is not summonable (its definition has "is_summonable": false)`);
            return dressSpawned(makeEntity(tid, dim, loc), flags);
        }),
        // The real engine cannot put an entity into a chunk that is not loaded - it throws. Only
        // spawnItem models that here, because it is the difference between "the drop happened" and
        // "the drop silently vanished" for world/combatlog.js; spawnEntity is left permissive about
        // chunks so the suites that mark chunks unloaded around structures keep their behaviour.
        spawnItem: guard("Dimension", "spawnItem", (itemStack, loc) => {
            if (chunkUnloaded(id, loc.x, loc.z)) {
                throw new Error(`[mock] Dimension.spawnItem: ${vecStr(loc)} is in an unloaded chunk`);
            }
            const e = makeEntity("minecraft:item", dim, loc);
            e.__itemStack = itemStack;
            e.getComponent = (id) => (id === "minecraft:item" ? { itemStack } : undefined);
            e.hasComponent = (id) => id === "minecraft:item";
            return e;
        }),
        spawnParticle: guard("Dimension", "spawnParticle", () => {}),
        playSound: guard("Dimension", "playSound", () => {}),
        runCommand: guard("Dimension", "runCommand", (cmd) => runDimensionCommand(id, cmd)),
        __blocks: blocks,
    };
    return dim;
}
function posKey(loc) {
    return `${loc.x},${loc.y},${loc.z}`;
}
function putBlock(blocks, loc, perm) {
    if (!perm || perm.typeId === "minecraft:air") blocks.delete(posKey(loc));
    else blocks.set(posKey(loc), perm);
}
function vecStr(loc) {
    return `${loc.x}, ${loc.y}, ${loc.z}`;
}
function assertInHeight(loc) {
    if (!inHeight(loc.y)) {
        throw new Error(`[mock] block op: y=${loc.y} is outside the height range ${HEIGHT_RANGE.min}..${TOP_Y}`);
    }
}
// Block.isSolid (2.11 beta: "solid and impassible - cobblestone and diamond are, a ladder and a fence
// are not"). The mock has no collision data, so it is PESSIMISTIC: everything that is not air, a
// liquid or a known walk-through block (plants, torches, rails, signs, cobweb, portals, ladders,
// fences ...) is solid - slabs, stairs, chests and beds too, so a check that must not treat those as
// full cubes has to say so itself (the anti-cheat's phase check does).
const PASSABLE_RE =
    /flower|tulip|dandelion|poppy|orchid|allium|bluet|daisy|cornflower|lily_of|grass$|fern|sapling|bush|torch|ladder|vine|fence|rail|button|lever|pressure_plate|sign|banner|web|portal|fire$|light_block|structure_void|kelp|seagrass|wheat|carrots|potatoes|beetroot|sugar_cane|mushroom$|petals|redstone_wire|tripwire|string|snow_layer|powder_snow|bubble_column|lichen|roots|sprouts|fungus/;
function solidGuess(typeId) {
    if (typeId === "minecraft:air" || /(^|:)(flowing_)?(water|lava)$/.test(typeId)) return false;
    return !PASSABLE_RE.test(typeId);
}
function makeBlockView(dim, loc, blocks) {
    const perm = blocks.get(posKey(loc)) ?? makeBlockPermutation("minecraft:air");
    return {
        isSolid: solidGuess(perm.typeId),
        dimension: dim,
        location: { ...loc },
        x: loc.x,
        y: loc.y,
        z: loc.z,
        typeId: perm.typeId,
        permutation: perm,
        type: perm.type,
        isAir: perm.typeId === "minecraft:air",
        isLiquid: perm.typeId === "minecraft:water" || perm.typeId === "minecraft:lava",
        isValid: true,
        above: (steps = 1) => dim.getBlock({ x: loc.x, y: loc.y + steps, z: loc.z }),
        below: (steps = 1) => dim.getBlock({ x: loc.x, y: loc.y - steps, z: loc.z }),
        north: (steps = 1) => dim.getBlock({ x: loc.x, y: loc.y, z: loc.z - steps }),
        south: (steps = 1) => dim.getBlock({ x: loc.x, y: loc.y, z: loc.z + steps }),
        east: (steps = 1) => dim.getBlock({ x: loc.x + steps, y: loc.y, z: loc.z }),
        west: (steps = 1) => dim.getBlock({ x: loc.x - steps, y: loc.y, z: loc.z }),
        offset: (o) => dim.getBlock({ x: loc.x + o.x, y: loc.y + o.y, z: loc.z + o.z }),
        matches: (name, states) => perm.matches(name, states),
        hasTag: () => false,
        getTags: () => [],
        getComponent: (id) => makeBlockComponent(dim, loc, blocks, id),
        getItemStack: (amount = 1) => itemFormOf(perm.typeId, amount),
        setType: guard("Block", "setType", (typeId) => blocks.set(posKey(loc), makeBlockPermutation(typeId))),
        setPermutation: guard("Block", "setPermutation", (p) => blocks.set(posKey(loc), p)),
        setWaterlogged: guard("Block", "setWaterlogged", () => {}),
    };
}
// The separator must include ":" - block ids are stored namespaced, so "(^|_)chest$" matched
// "minecraft:trapped_chest" but never "minecraft:chest" or "minecraft:barrel", and every test that
// needed a plain chest silently got a block with no container at all.
const CONTAINER_BLOCK_RE = /(^|[_:])(chest|barrel|hopper|shulker_box)$/;
function makeBlockComponent(dim, loc, blocks, id) {
    if (id !== "minecraft:inventory") return undefined;
    const typeId = blocks.get(posKey(loc))?.typeId ?? "minecraft:air";
    if (!CONTAINER_BLOCK_RE.test(typeId)) return undefined; // only real container blocks have one
    const key = posKey(loc);
    if (!blockContainers.has(key)) blockContainers.set(key, makeContainer(27));
    return { container: blockContainers.get(key) };
}
const blockContainers = new Map();

// --- volumes ---------------------------------------------------------------------------------
function iterateVolume(volume) {
    return volume.getBlockLocationIterator();
}
class BlockVolume {
    constructor(from, to) {
        this.from = { ...from };
        this.to = { ...to };
    }
    getMin() {
        return { x: Math.min(this.from.x, this.to.x), y: Math.min(this.from.y, this.to.y), z: Math.min(this.from.z, this.to.z) };
    }
    getMax() {
        return { x: Math.max(this.from.x, this.to.x), y: Math.max(this.from.y, this.to.y), z: Math.max(this.from.z, this.to.z) };
    }
    getSpan() {
        const min = this.getMin(),
            max = this.getMax();
        return { x: max.x - min.x + 1, y: max.y - min.y + 1, z: max.z - min.z + 1 };
    }
    getCapacity() {
        const s = this.getSpan();
        return s.x * s.y * s.z;
    }
    isInside(loc) {
        const min = this.getMin(),
            max = this.getMax();
        return loc.x >= min.x && loc.x <= max.x && loc.y >= min.y && loc.y <= max.y && loc.z >= min.z && loc.z <= max.z;
    }
    translate(delta) {
        this.from = { x: this.from.x + delta.x, y: this.from.y + delta.y, z: this.from.z + delta.z };
        this.to = { x: this.to.x + delta.x, y: this.to.y + delta.y, z: this.to.z + delta.z };
    }
    getBlockLocationIterator() {
        const min = this.getMin(),
            max = this.getMax();
        const out = [];
        for (let x = min.x; x <= max.x; x++) for (let y = min.y; y <= max.y; y++) for (let z = min.z; z <= max.z; z++) out.push({ x, y, z });
        return out[Symbol.iterator]();
    }
    intersects(other) {
        const a = this,
            b = other;
        const aMin = a.getMin(),
            aMax = a.getMax(),
            bMin = b.getMin(),
            bMax = b.getMax();
        const overlap = !(aMax.x < bMin.x || aMin.x > bMax.x || aMax.y < bMin.y || aMin.y > bMax.y || aMax.z < bMin.z || aMin.z > bMax.z);
        if (!overlap) return BlockVolumeIntersection.Disjoint;
        const contains = bMin.x >= aMin.x && bMax.x <= aMax.x && bMin.y >= aMin.y && bMax.y <= aMax.y && bMin.z >= aMin.z && bMax.z <= aMax.z;
        return contains ? BlockVolumeIntersection.Contains : BlockVolumeIntersection.Intersects;
    }
    doesLocationTouchFaces(loc) {
        return this.isInside(loc);
    }
    doesVolumeTouchFaces() {
        return false;
    }
}
class ListBlockVolume {
    constructor(locations = []) {
        this.locations = [...locations];
    }
    add(locations) {
        this.locations.push(...locations);
    }
    remove(locations) {
        for (const l of locations) {
            const i = this.locations.findIndex((x) => x.x === l.x && x.y === l.y && x.z === l.z);
            if (i >= 0) this.locations.splice(i, 1);
        }
    }
    getBlockLocationIterator() {
        return this.locations[Symbol.iterator]();
    }
    getCapacity() {
        return this.locations.length;
    }
    getMin() {
        return this.locations.reduce((m, l) => ({ x: Math.min(m.x, l.x), y: Math.min(m.y, l.y), z: Math.min(m.z, l.z) }), this.locations[0] ?? { x: 0, y: 0, z: 0 });
    }
    getMax() {
        return this.locations.reduce((m, l) => ({ x: Math.max(m.x, l.x), y: Math.max(m.y, l.y), z: Math.max(m.z, l.z) }), this.locations[0] ?? { x: 0, y: 0, z: 0 });
    }
    getSpan() {
        const min = this.getMin(),
            max = this.getMax();
        return { x: max.x - min.x + 1, y: max.y - min.y + 1, z: max.z - min.z + 1 };
    }
    isInside(loc) {
        return this.locations.some((l) => l.x === loc.x && l.y === loc.y && l.z === loc.z);
    }
    translate(delta) {
        this.locations = this.locations.map((l) => ({ x: l.x + delta.x, y: l.y + delta.y, z: l.z + delta.z }));
    }
}
export { BlockVolume, ListBlockVolume };

// --- items / containers ------------------------------------------------------------------------
function isToolId(typeId) {
    // A pack BLOCK's item (sg:genblock_*) is a block item: it stacks to 64 like any block, never a tool.
    if (PACK_BLOCK_IDS.has(typeId)) return false;
    return /^sg:/.test(typeId) || /(pickaxe|axe|sword|shovel|hoe|bow|trident|shears|flint_and_steel|fishing_rod|shield)$/.test(typeId);
}
// The Perk Shop's Unbreakable Tools needs a "does this item have a durability bar" test too. Armor and
// elytra are not tools (isToolId above is about max stack size, 1 vs 64) but they do have durability.
function hasDurabilityId(typeId) {
    return isToolId(typeId) || /(helmet|chestplate|leggings|boots|elytra)$/.test(typeId);
}
// Real stack sizes (16 for signs, 1 for cakes...) are not in @minecraft/vanilla-data, so the mock
// does not guess them: a test that needs one declares it with __harness.setMaxStack(id, n).
const maxStackOverrides = new Map();
// Same idea for max durability (not in @minecraft/vanilla-data either): __harness.setMaxDurability.
const durabilityOverrides = new Map();
const DEFAULT_MAX_DURABILITY = 250;
// ItemStack.setLore in 2.1.0: "The maximum lore line count is 20. The maximum lore line length is
// 50 characters." (doc comment, @throws ArgumentOutOfBoundsError). Enforced so an over-long line
// fails here instead of only in game.
const LORE_MAX_LINES = 20;
const LORE_MAX_CHARS = 50;
export class ItemStack {
    constructor(itemType, amount = 1) {
        const id = normId(typeof itemType === "string" ? itemType : itemType.id);
        this.typeId = id;
        this.type = { id };
        this.amount = amount;
        this.maxAmount = maxStackOverrides.get(id) ?? (isToolId(id) ? 1 : 64);
        this.isStackable = this.maxAmount > 1;
        this.nameTag = undefined;
        this.keepOnDeath = false;
        this.lockMode = "none";
        this.localizationKey = `item.${id}.name`;
        this._lore = [];
        this._tags = new Set();
        this._dyn = new Map();
    }
    clone() {
        const c = new ItemStack(this.typeId, this.amount);
        c.nameTag = this.nameTag;
        c._lore = [...this._lore];
        c._tags = new Set(this._tags);
        c._dyn = new Map(this._dyn);
        c._damage = this._damage;
        c.keepOnDeath = this.keepOnDeath;
        c.lockMode = this.lockMode;
        // Enchantments are part of the item: the game keeps them through Container.addItem/setItem
        // (which store clones here). Dropping them made every enchanted item lose its enchantments
        // the moment it entered an inventory.
        if (this._ench) c._ench = new Map([...this._ench].map(([k, e]) => [k, { ...e }]));
        // _hidden: data the game keeps on an item but scripts cannot read (a shulker box's contents,
        // an armour trim, a map id...). A test sets it by hand; it travels with every copy and only
        // isStackableWith sees it, as in game.
        c._hidden = this._hidden;
        return c;
    }
    getLore() {
        return [...this._lore];
    }
    setLore(lore = []) {
        const list = lore ?? [];
        if (list.length > LORE_MAX_LINES) {
            throw new Error(`[mock] ArgumentOutOfBoundsError: ItemStack.setLore: ${list.length} lines (max ${LORE_MAX_LINES})`);
        }
        for (const line of list) {
            if (String(line).length > LORE_MAX_CHARS) {
                throw new Error(`[mock] ArgumentOutOfBoundsError: ItemStack.setLore: line is ${String(line).length} characters (max ${LORE_MAX_CHARS}): ${JSON.stringify(line)}`);
            }
        }
        this._lore = [...list];
    }
    getTags() {
        return [...this._tags];
    }
    hasTag(tag) {
        return this._tags.has(tag);
    }
    matches(name) {
        return normId(name) === this.typeId;
    }
    isStackableWith(other) {
        return this.typeId === other.typeId && this.nameTag === other.nameTag && JSON.stringify(this._lore) === JSON.stringify(other._lore) && this._hidden === other._hidden && this.isStackable;
    }
    getComponent(id) {
        // Armour and elytra are enchantable in game too (Protection, Curse of Vanishing...), not only tools.
        if (id === "minecraft:enchantable" && hasDurabilityId(this.typeId) && packHasEnchantable(this.typeId)) {
            this._ench ??= new Map(); // enchantment type id -> {type, level}
            const ench = this._ench;
            const keyOf = (t) => normId(typeof t === "string" ? t : t.id);
            // The real API throws EnchantmentLevelOutOfBoundsError outside 1..type.maxLevel, which
            // is easy to hit from a kit captured off a /give-made item. Silently accepting it here
            // would let code that crashes in game pass every test.
            const checkLevel = (e) => {
                const max = e?.type?.maxLevel ?? 5;
                if (!(e?.level >= 1) || e.level > max) {
                    throw new Error(`[mock] EnchantmentLevelOutOfBoundsError: level ${e?.level} is outside 1..${max}`);
                }
                return e;
            };
            // ...and EnchantmentTypeNotCompatibleError for one the item's slot does not take or that an
            // enchantment on it excludes (enchant_slots.js); canAddEnchantment answers the same question.
            const family = enchantFamily(this.typeId);
            const fits = (e) => takesEnchant(family, keyOf(e.type), [...ench.keys()]);
            const checkFits = (e) => {
                checkLevel(e);
                if (!fits(e)) throw new Error(`[mock] EnchantmentTypeNotCompatibleError: ${keyOf(e.type)} on ${this.typeId}`);
                return e;
            };
            return {
                slots: [],
                addEnchantment: guard("ItemEnchantableComponent", "addEnchantment", (e) => ench.set(keyOf(e.type), checkFits(e))),
                addEnchantments: guard("ItemEnchantableComponent", "addEnchantments", (list) => list.forEach((e) => ench.set(keyOf(e.type), checkFits(e)))),
                canAddEnchantment: (e) => fits(checkLevel(e)),
                getEnchantment: (t) => ench.get(keyOf(t)),
                getEnchantments: () => [...ench.values()],
                hasEnchantment: (t) => ench.has(keyOf(t)),
                removeEnchantment: guard("ItemEnchantableComponent", "removeEnchantment", (t) => ench.delete(keyOf(t))),
                removeAllEnchantments: guard("ItemEnchantableComponent", "removeAllEnchantments", () => ench.clear()),
            };
        }
        if (id === "minecraft:durability" && hasDurabilityId(this.typeId)) {
            const self = this;
            return {
                get damage() {
                    return self._damage ?? 0;
                },
                set damage(v) {
                    self._damage = Math.max(0, Math.trunc(v));
                },
                get maxDurability() {
                    return durabilityOverrides.get(self.typeId) ?? DEFAULT_MAX_DURABILITY;
                },
                getDamageChance: () => 100,
                getDamageChanceRange: () => ({ min: 0, max: 100 }),
            };
        }
        return undefined;
    }
    hasComponent(id) {
        return this.getComponent(id) !== undefined;
    }
    getComponents() {
        return [];
    }
    getCanDestroy() {
        return [];
    }
    getCanPlaceOn() {
        return [];
    }
    setCanDestroy() {}
    setCanPlaceOn() {}
    clearDynamicProperties() {
        this._dyn.clear();
    }
    getDynamicProperty(id) {
        return this._dyn.get(id);
    }
    getDynamicPropertyIds() {
        return [...this._dyn.keys()];
    }
    getDynamicPropertyTotalByteCount() {
        return [...this._dyn.values()].reduce((n, v) => n + (typeof v === "string" ? Buffer.byteLength(v, "utf8") : 8), 0);
    }
    setDynamicProperty(id, value) {
        if (this.isStackable) throw new Error("[mock] ItemStack.setDynamicProperty: not supported on a stackable item (maxAmount > 1)");
        checkDynamicPropertyValue(value);
        if (value === undefined) this._dyn.delete(id);
        else this._dyn.set(id, value);
    }
}

function makeContainer(size) {
    const slots = new Array(size).fill(undefined);
    const container = {
        size,
        get emptySlotsCount() {
            return slots.filter((s) => !s).length;
        },
        isValid: true,
        getItem: (i) => slots[i],
        firstEmptySlot: () => {
            const i = slots.findIndex((s) => !s);
            return i < 0 ? undefined : i;
        },
        firstItem: () => {
            const i = slots.findIndex((s) => s);
            return i < 0 ? undefined : i;
        },
        find: (stack) => {
            const i = slots.findIndex((s) => s && s.isStackableWith(stack));
            return i < 0 ? undefined : i;
        },
        findLast: (stack) => {
            for (let i = slots.length - 1; i >= 0; i--) if (slots[i] && slots[i].isStackableWith(stack)) return i;
            return undefined;
        },
        contains: (stack) => slots.some((s) => s && s.isStackableWith(stack)),
        getSlot: (i) => makeContainerSlot(slots, i),
        setItem: guard("Container", "setItem", (i, stack) => {
            slots[i] = stack ? stack.clone() : undefined;
        }),
        addItem: guard("Container", "addItem", (stack) => {
            let remaining = stack.amount;
            for (let i = 0; i < slots.length && remaining > 0; i++) {
                const s = slots[i];
                if (s && s.isStackableWith(stack) && s.amount < s.maxAmount) {
                    const move = Math.min(s.maxAmount - s.amount, remaining);
                    s.amount += move;
                    remaining -= move;
                }
            }
            for (let i = 0; i < slots.length && remaining > 0; i++) {
                if (!slots[i]) {
                    const put = Math.min(remaining, stack.maxAmount);
                    const c = stack.clone();
                    c.amount = put;
                    slots[i] = c;
                    remaining -= put;
                }
            }
            if (remaining <= 0) return undefined;
            const left = stack.clone();
            left.amount = remaining;
            return left;
        }),
        clearAll: guard("Container", "clearAll", () => slots.fill(undefined)),
        moveItem: guard("Container", "moveItem", (from, to, toContainer) => {
            toContainer.setItem(to, slots[from]);
            slots[from] = undefined;
        }),
        swapItems: guard("Container", "swapItems", (a, otherA, otherContainer) => {
            const tmp = slots[a];
            slots[a] = otherContainer === container ? slots[otherA] : otherContainer.getItem(otherA);
            otherContainer.setItem(otherA, tmp);
        }),
        transferItem: guard("Container", "transferItem", (from, toContainer) => {
            const left = toContainer.addItem(slots[from]);
            slots[from] = left;
            return left;
        }),
        __slots: slots,
    };
    return container;
}
function makeContainerSlot(slots, i) {
    return {
        get typeId() {
            return slots[i]?.typeId;
        },
        get type() {
            return slots[i]?.type;
        },
        get amount() {
            return slots[i]?.amount ?? 0;
        },
        set amount(v) {
            if (slots[i]) slots[i].amount = v;
        },
        get nameTag() {
            return slots[i]?.nameTag;
        },
        set nameTag(v) {
            if (slots[i]) slots[i].nameTag = v;
        },
        get maxAmount() {
            return slots[i]?.maxAmount ?? 64;
        },
        get isStackable() {
            return slots[i]?.isStackable ?? false;
        },
        isValid: true,
        // Both belong to the item in the slot (the real API edits it in place, no setItem needed).
        get keepOnDeath() {
            return slots[i]?.keepOnDeath ?? false;
        },
        set keepOnDeath(v) {
            if (slots[i]) slots[i].keepOnDeath = !!v;
        },
        get lockMode() {
            return slots[i]?.lockMode ?? "none";
        },
        set lockMode(v) {
            if (!Object.values(ItemLockMode).includes(v)) throw new Error(`[mock] ContainerSlot.lockMode: ${v} is not an ItemLockMode`);
            if (slots[i]) slots[i].lockMode = v;
        },
        hasItem: () => !!slots[i],
        getItem: () => slots[i],
        setItem: guard("ContainerSlot", "setItem", (stack) => {
            slots[i] = stack ? stack.clone() : undefined;
        }),
        getLore: () => slots[i]?.getLore() ?? [],
        setLore: guard("ContainerSlot", "setLore", (lore) => slots[i]?.setLore(lore)),
        getTags: () => slots[i]?.getTags() ?? [],
        hasTag: (t) => slots[i]?.hasTag(t) ?? false,
        isStackableWith: (s) => slots[i]?.isStackableWith(s) ?? false,
        getCanDestroy: () => [],
        getCanPlaceOn: () => [],
        setCanDestroy: guard("ContainerSlot", "setCanDestroy", () => {}),
        setCanPlaceOn: guard("ContainerSlot", "setCanPlaceOn", () => {}),
        getDynamicProperty: (id) => slots[i]?.getDynamicProperty(id),
        getDynamicPropertyIds: () => slots[i]?.getDynamicPropertyIds() ?? [],
        getDynamicPropertyTotalByteCount: () => slots[i]?.getDynamicPropertyTotalByteCount() ?? 0,
        setDynamicProperty: (id, v) => slots[i]?.setDynamicProperty(id, v),
        clearDynamicProperties: () => slots[i]?.clearDynamicProperties(),
    };
}

// --- entities / players --------------------------------------------------------------------------
function filterEntities(list, options = {}) {
    let out = list.filter((e) => e.isValid !== false);
    if (options.type) out = out.filter((e) => e.typeId === normId(options.type));
    if (options.excludeTypes) out = out.filter((e) => !options.excludeTypes.map(normId).includes(e.typeId));
    if (options.tags) out = out.filter((e) => options.tags.every((t) => e.hasTag(t)));
    // EntityQueryOptions.volume: the box that starts at `location` and spans `volume` blocks
    // (either sign). The real engine's edge handling is not documented precisely, so callers that
    // care about the exact edge re-check the position themselves.
    if (options.location && options.volume) {
        const l = options.location;
        const v = options.volume;
        const lo = { x: Math.min(l.x, l.x + v.x), y: Math.min(l.y, l.y + v.y), z: Math.min(l.z, l.z + v.z) };
        const hi = { x: Math.max(l.x, l.x + v.x), y: Math.max(l.y, l.y + v.y), z: Math.max(l.z, l.z + v.z) };
        out = out.filter(
            (e) =>
                e.location.x >= lo.x && e.location.x <= hi.x &&
                e.location.y >= lo.y && e.location.y <= hi.y &&
                e.location.z >= lo.z && e.location.z <= hi.z,
        );
    }
    if (options.location && options.maxDistance != null) {
        const { x, y, z } = options.location;
        out = out.filter((e) => Math.hypot(e.location.x - x, e.location.y - y, e.location.z - z) <= options.maxDistance);
    }
    if (options.closest) out = out.slice(0, options.closest);
    if (options.farthest) out = out.slice(-options.farthest);
    return out;
}

function attachEntityCommon(e, typeId, dim, loc) {
    e.typeId = typeId;
    e.id = String(nextEntityNum++);
    e.dimension = dim;
    e.location = { ...loc };
    e.nameTag = "";
    e.isValid = true;
    e.isSneaking = false;
    e._tags = new Set();
    e._dyn = new Map();
    e.hasTag = (t) => e._tags.has(t);
    e.addTag = guard("Entity", "addTag", (t) => (e._tags.add(t), true));
    e.removeTag = guard("Entity", "removeTag", (t) => e._tags.delete(t));
    e.getTags = () => [...e._tags];
    e.getDynamicProperty = (id) => e._dyn.get(id);
    e.getDynamicPropertyIds = () => [...e._dyn.keys()];
    e.getDynamicPropertyTotalByteCount = () => 0;
    e.setDynamicProperty = (id, v) => {
        checkDynamicPropertyValue(v);
        if (v === undefined) e._dyn.delete(id);
        else e._dyn.set(id, v);
    };
    e.clearDynamicProperties = () => e._dyn.clear();
    e.getRotation = () => e._rotation ?? { x: 0, y: 0 };
    e.setRotation = guard("Entity", "setRotation", (r) => (e._rotation = r));
    e.getViewDirection = () => e._viewDirection ?? { x: 0, y: 0, z: 1 };
    // TeleportOptions: the real API moves the entity between dimensions and sets its rotation here,
    // which duels/warps rely on. facingLocation is not modelled (rotation maths, no caller checks it).
    e.teleport = guard("Entity", "teleport", (loc2, options) => {
        e.location = { ...loc2 };
        if (options?.dimension) e.dimension = options.dimension;
        if (options?.rotation) e._rotation = { ...options.rotation };
    });
    e.tryTeleport = guard("Entity", "tryTeleport", (loc2) => ((e.location = { ...loc2 }), true));
    e.kill = guard("Entity", "kill", () => ((e.isValid = false), true));
    e.remove = guard("Entity", "remove", () => (e.isValid = false));
    e.applyDamage = guard("Entity", "applyDamage", () => true);
    e.applyImpulse = guard("Entity", "applyImpulse", () => {});
    e.applyKnockback = guard("Entity", "applyKnockback", () => {});
    e.triggerEvent = guard("Entity", "triggerEvent", () => {});
    // Every command an entity runs is recorded in e.__commands; a test may answer them through
    // e.__onCommand(text) -> CommandResult (e.g. to stand in for slot.enderchest). Default: success 0.
    e.runCommand = guard("Entity", "runCommand", (text) => {
        (e.__commands ??= []).push(text);
        return e.__onCommand?.(text) ?? { successCount: 0 };
    });
    e.matches = (options) => filterEntities([e], options).length > 0;
    e.getComponents = () => [];
    e.hasComponent = (id) => e.getComponent(id) !== undefined;
    e.getComponent = () => undefined;
    e.getBlockFromViewDirection = () => e.__aimedBlockHit;
    // Effects a TEST put on the entity (__harness.setEffect); addEffect below stays a no-op stub, so
    // pack code that adds an effect sees exactly what it saw before these were modelled.
    e.getEffect = (type) => e.__effects?.get(String(type?.id ?? type).replace(/^minecraft:/, ""));
    e.getEffects = () => [...(e.__effects?.values() ?? [])];
    e.addEffect = guard("Entity", "addEffect", () => ({ typeId: "effect" }));
    e.removeEffect = guard("Entity", "removeEffect", () => false);
    // Entity.setOnFire(seconds, useEffects) -> false for seconds <= 0 (no fire immunity/wetness model).
    e.setOnFire = guard("Entity", "setOnFire", (seconds) => {
        if (!e.isValid) throw new Error(`[mock] Entity.setOnFire: ${e.typeId} is no longer valid`);
        if (!(seconds > 0)) return false;
        e.__onFire = seconds;
        return true;
    });
    e.extinguishFire = guard("Entity", "extinguishFire", () => {
        const was = !!e.__onFire;
        e.__onFire = 0;
        return was;
    });
    // Anti-cheat surface (ANTICHEAT_CONTRACT.md). Motion is whatever a test assigns: e._velocity,
    // e._eyeHeight (1.62 = a standing player), and the movement booleans below (players get their
    // own set in makePlayer). getBlockStandingOn: the solid block right under the feet, if any.
    e.getVelocity = () => ({ ...(e._velocity ?? { x: 0, y: 0, z: 0 }) });
    e.clearVelocity = guard("Entity", "clearVelocity", () => (e._velocity = { x: 0, y: 0, z: 0 }));
    e.getHeadLocation = () => ({ x: e.location.x, y: e.location.y + (e._eyeHeight ?? 1.62), z: e.location.z });
    // Entity.getAABB (collision bounds as { center, extent }): a box e._size = { w, h } wide/tall
    // standing on e.location (default 0.6 x 1.8, a standing player / zombie).
    e.getAABB = () => {
        const { w, h } = e._size ?? { w: 0.6, h: 1.8 };
        return { center: { x: e.location.x, y: e.location.y + h / 2, z: e.location.z }, extent: { x: w / 2, y: h / 2, z: w / 2 } };
    };
    e.getBlockStandingOn = () => {
        const at = { x: Math.floor(e.location.x), y: Math.floor(e.location.y - 0.01), z: Math.floor(e.location.z) };
        if (at.y < HEIGHT_RANGE.min || at.y >= HEIGHT_RANGE.max) return undefined;
        const b = e.dimension?.getBlock?.(at);
        return b && b.typeId !== "minecraft:air" ? b : undefined;
    };
    Object.assign(e, { isOnGround: true, isFalling: false, isInWater: false, isSwimming: false, isClimbing: false, isSprinting: false, isSleeping: false });
    entitiesById.set(e.id, e);
    return e;
}
function makeEntity(typeId, dim, loc) {
    return attachEntityCommon({}, typeId, dim, loc);
}

// Dimension.spawnEntity's extras (see there). EntityProjectileComponent: `owner` is a plain property,
// shoot() records each call in __shots and throws once the entity is gone, like the real one.
// EntityTameableComponent.tame(player) -> true, and remembers who (tamedToPlayerId).
function dressSpawned(e, flags) {
    const comps = {};
    if (flags?.p) {
        const proj = {
            typeId: "minecraft:projectile",
            owner: undefined,
            shouldBounceOnHit: false,
            stopOnHit: false,
            __shots: [],
            shoot: guard("EntityProjectileComponent", "shoot", (velocity, options) => {
                if (!e.isValid) throw new Error(`[mock] EntityProjectileComponent.shoot: ${e.typeId} is no longer valid`);
                checkNumbers(velocity, ["x", "y", "z"], "EntityProjectileComponent.shoot velocity");
                proj.__shots.push({ velocity: { ...velocity }, options });
            }),
        };
        comps["minecraft:projectile"] = proj;
        e.__proj = proj;
    }
    if (e.typeId === "minecraft:wolf") {
        const tameable = {
            typeId: "minecraft:tameable",
            isTamed: false,
            tamedToPlayerId: undefined,
            tame: guard("EntityTameableComponent", "tame", (player) => {
                if (!e.isValid) throw new Error("[mock] EntityTameableComponent.tame: the wolf is no longer valid");
                tameable.isTamed = true;
                tameable.tamedToPlayerId = player?.id;
                return true;
            }),
        };
        comps["minecraft:tameable"] = tameable;
    }
    // A pack entity whose definition has minecraft:inventory gets EntityInventoryComponent with a real
    // container of inventory_size slots (staff/invsee_chest.js's viewer). Entity.remove() drops
    // nothing, as in game; nothing here opens a screen - a test fires entityContainerOpened itself.
    if (flags?.inv) {
        const size = Number(flags.inv.inventory_size) || 5;
        comps["minecraft:inventory"] = {
            typeId: "minecraft:inventory",
            isValid: true,
            container: makeContainer(size),
            inventorySize: size,
            containerType: flags.inv.container_type ?? "none",
            private: flags.inv.private === true,
            restrictToOwner: flags.inv.restrict_to_owner === true,
            canBeSiphonedFrom: flags.inv.can_be_siphoned_from === true,
        };
    }
    if (Object.keys(comps).length) {
        e.getComponent = (id) => comps[normId(id)];
        e.getComponents = () => Object.values(comps);
    }
    return e;
}

// --- Player.camera / Player.inputPermissions (2.1.0 Camera, PlayerInputPermissions) ------------------
// Both keep a call log (__log) a test can assert on, plus the one piece of state that matters for
// "never leave a player stuck": is a script camera active (__active), which input categories are
// off (__disabled). That state lives on the player object, and removePlayer()/rejoinPlayer() keep
// the object, so it SURVIVES A RELOG here - the worst case the real game may or may not have.
// Calls on a player who left throw, like the engine's InvalidEntityError.
// Preset ids: the camera_entity presets the 1.26.51 vanilla resource pack ships (cameras.brarchive:
// first_person, third_person, third_person_front, free, fixed_boom, follow_orbit).
const CAMERA_PRESETS = new Set([
    "minecraft:first_person",
    "minecraft:third_person",
    "minecraft:third_person_front",
    "minecraft:free",
    "minecraft:fixed_boom",
    "minecraft:follow_orbit",
]);
function checkNumbers(v, keys, where) {
    if (!v || typeof v !== "object" || !keys.every((k) => Number.isFinite(v[k]))) {
        throw new Error(`[mock] ${where}: expected {${keys.join(", ")}} of finite numbers, got ${JSON.stringify(v)}`);
    }
}
function assertStillHere(p, where) {
    if (!p.isValid) throw new Error(`[mock] InvalidEntityError: ${where} on a player who is no longer in the game`);
}
function makeCamera(p) {
    const log = [];
    const cam = {
        get isValid() {
            return p.isValid;
        },
        __log: log,
        __active: undefined,
        clear: guard("Camera", "clear", () => {
            assertStillHere(p, "Camera.clear");
            log.push({ op: "clear", tick: currentTick });
            cam.__active = undefined;
        }),
        fade: guard("Camera", "fade", (options = {}) => {
            assertStillHere(p, "Camera.fade");
            const t = options.fadeTime;
            if (t) checkNumbers(t, ["fadeInTime", "holdTime", "fadeOutTime"], "Camera.fade fadeTime");
            const c = options.fadeColor;
            if (c) {
                checkNumbers(c, ["red", "green", "blue"], "Camera.fade fadeColor");
                // RGB doc comment: "Valid values are between 0 and 1.0" (not 0..255).
                if ([c.red, c.green, c.blue].some((n) => n < 0 || n > 1)) throw new Error(`[mock] Camera.fade: fadeColor components must be 0..1, got ${JSON.stringify(c)}`);
            }
            log.push({ op: "fade", options, tick: currentTick });
        }),
        setCamera: guard("Camera", "setCamera", (preset, options) => {
            assertStillHere(p, "Camera.setCamera");
            if (!CAMERA_PRESETS.has(preset)) throw new Error(`[mock] Camera.setCamera: "${preset}" is not a camera preset the game ships`);
            if (options) {
                if (options.location !== undefined) checkNumbers(options.location, ["x", "y", "z"], "Camera.setCamera location");
                if (options.rotation !== undefined) checkNumbers(options.rotation, ["x", "y"], "Camera.setCamera rotation");
                if (options.facingLocation !== undefined) checkNumbers(options.facingLocation, ["x", "y", "z"], "Camera.setCamera facingLocation");
                // The options are a union: a rotation AND a facing target matches no single shape.
                if (options.rotation && (options.facingLocation || options.facingEntity)) throw new Error("[mock] Camera.setCamera: rotation and a facing target together match no options type");
                const ease = options.easeOptions;
                if (ease) {
                    if (ease.easeType !== undefined && !Object.values(EasingType).includes(ease.easeType)) throw new Error(`[mock] Camera.setCamera: "${ease.easeType}" is not an EasingType`);
                    if (ease.easeTime !== undefined && !(Number.isFinite(ease.easeTime) && ease.easeTime >= 0)) throw new Error(`[mock] Camera.setCamera: bad easeTime ${ease.easeTime}`);
                }
            }
            log.push({ op: "setCamera", preset, options, tick: currentTick });
            cam.__active = { preset, options };
        }),
        setDefaultCamera: guard("Camera", "setDefaultCamera", (preset, easeOptions) => {
            assertStillHere(p, "Camera.setDefaultCamera");
            if (!CAMERA_PRESETS.has(preset)) throw new Error(`[mock] Camera.setDefaultCamera: "${preset}" is not a camera preset the game ships`);
            log.push({ op: "setDefaultCamera", preset, easeOptions, tick: currentTick });
            cam.__active = { preset };
        }),
    };
    return cam;
}
function makeInputPermissions(p) {
    const categories = Object.values(InputPermissionCategory);
    const disabled = new Set();
    const log = [];
    const check = (c, where) => {
        assertStillHere(p, where);
        if (!categories.includes(c)) throw new Error(`[mock] ${where}: ${c} is not an InputPermissionCategory`);
    };
    return {
        __disabled: disabled,
        __log: log,
        isPermissionCategoryEnabled: guard("PlayerInputPermissions", "isPermissionCategoryEnabled", (c) => {
            check(c, "isPermissionCategoryEnabled");
            return !disabled.has(c);
        }),
        setPermissionCategory: guard("PlayerInputPermissions", "setPermissionCategory", (c, enabled) => {
            check(c, "setPermissionCategory");
            if (typeof enabled !== "boolean") throw new Error("[mock] setPermissionCategory: isEnabled must be a boolean");
            if (enabled) disabled.delete(c);
            else disabled.add(c);
            log.push({ category: c, enabled, tick: currentTick });
        }),
    };
}
const ALL_HUD_ELEMENTS = Object.values(HudElement);
function checkHudElements(list, where) {
    for (const e of list) if (!ALL_HUD_ELEMENTS.includes(e)) throw new Error(`[mock] ScreenDisplay.${where}: ${e} is not a HudElement`);
}

function makePlayer({ name, id, op = false, location = { x: 0, y: 65, z: 0 }, dimension, platform }) {
    const p = attachEntityCommon({}, "minecraft:player", dimension, location);
    p.name = name;
    p.id = id ?? `player:${name}`;
    p.playerPermissionLevel = op ? PlayerPermissionLevel.Operator : PlayerPermissionLevel.Member;
    p.selectedSlotIndex = 0;
    p.messages = [];
    // titles: every setTitle call in order; hidden: the HUD elements a script has hidden.
    p.hud = { actionBar: undefined, title: undefined, subtitle: undefined, titles: [], hidden: new Set() };
    // The eyes: 1.62 above the feet (vanilla standing eye height; the sneaking offset is not modelled).
    p.getHeadLocation = () => ({ x: p.location.x, y: p.location.y + 1.62, z: p.location.z });
    p.camera = makeCamera(p);
    p.inputPermissions = makeInputPermissions(p);
    p._container = makeContainer(36);
    p._ender = makeContainer(27); // EntityEnderInventoryComponent: "always present on players"
    p._equipment = new Map();
    p._health = { current: 20, max: 20 }; // vanilla player default; enough for social/teams.js friendly fire
    p.sendMessage = (msg) => p.messages.push(typeof msg === "string" ? msg : JSON.stringify(msg));
    p.playSound = guard("Player", "playSound", () => {});
    p.getGameMode = () => p._gameMode ?? GameMode.Survival;
    p.setGameMode = guard("Player", "setGameMode", (m) => (p._gameMode = m));
    p.getSpawnPoint = () => p._spawnPoint;
    p.setSpawnPoint = guard("Player", "setSpawnPoint", (sp) => (p._spawnPoint = sp));
    p.spawnParticle = guard("Player", "spawnParticle", () => {});
    p.startItemCooldown = guard("Player", "startItemCooldown", () => {});
    p.getItemCooldown = () => 0;
    p.onScreenDisplay = {
        isValid: true,
        setActionBar: guard("ScreenDisplay", "setActionBar", (t) => (p.hud.actionBar = t)),
        setTitle: guard("ScreenDisplay", "setTitle", (t, opts) => {
            p.hud.titles.push({ text: t, options: opts });
            return (p.hud.title = t) && (p.hud.subtitle = opts?.subtitle);
        }),
        updateSubtitle: guard("ScreenDisplay", "updateSubtitle", (t) => (p.hud.subtitle = t)),
        // No element list = every element (the parameter is optional in 2.1.0).
        setHudVisibility: guard("ScreenDisplay", "setHudVisibility", (visible, elements) => {
            if (visible !== HudVisibility.Hide && visible !== HudVisibility.Reset) throw new Error(`[mock] setHudVisibility: ${visible} is not a HudVisibility`);
            const list = elements ?? ALL_HUD_ELEMENTS;
            checkHudElements(list, "setHudVisibility");
            for (const e of list) {
                if (visible === HudVisibility.Hide) p.hud.hidden.add(e);
                else p.hud.hidden.delete(e);
            }
        }),
        getHiddenHudElements: guard("ScreenDisplay", "getHiddenHudElements", () => [...p.hud.hidden]),
        isForcedHidden: guard("ScreenDisplay", "isForcedHidden", (e) => p.hud.hidden.has(e)),
        resetHudElementsVisibility: guard("ScreenDisplay", "resetHudElementsVisibility", () => p.hud.hidden.clear()),
    };
    p._health = { current: 20, max: 20 };
    p.getComponent = (id) => {
        if (id === "minecraft:inventory") return { container: p._container };
        // __noEnderComponent: a test standing in for a game where the component is missing.
        if (id === "minecraft:ender_inventory") return p.__noEnderComponent ? undefined : { container: p._ender };
        // PlayerCursorInventoryComponent: the item held on the cursor in an open screen (a test sets
        // p._cursor to put one there).
        if (id === "minecraft:cursor_inventory") {
            return {
                typeId: "minecraft:cursor_inventory",
                isValid: true,
                get item() {
                    return p._cursor;
                },
                clear: guard("PlayerCursorInventoryComponent", "clear", () => (p._cursor = undefined)),
            };
        }
        // EntityHealthComponent extends EntityAttributeComponent - the guard keys are the ones the
        // typings actually annotate (resetToMaxValue etc. are declared on the base class).
        if (id === "minecraft:health") {
            return {
                typeId: "minecraft:health",
                isValid: true,
                get currentValue() {
                    return p._health.current;
                },
                defaultValue: 20,
                effectiveMax: p._health.max,
                effectiveMin: 0,
                resetToDefaultValue: guard("EntityAttributeComponent", "resetToDefaultValue", () => (p._health.current = 20)),
                resetToMaxValue: guard("EntityAttributeComponent", "resetToMaxValue", () => (p._health.current = p._health.max)),
                resetToMinValue: guard("EntityAttributeComponent", "resetToMinValue", () => (p._health.current = 0)),
                setCurrentValue: guard("EntityAttributeComponent", "setCurrentValue", (v) => ((p._health.current = v), true)),
            };
        }
        if (id === "minecraft:health") {
            return {
                get currentValue() { return p._health.current; },
                get effectiveMax() { return p._health.max; },
                get effectiveMin() { return 0; },
                get defaultValue() { return p._health.max; },
                setCurrentValue: guard("EntityAttributeComponent", "setCurrentValue", (v) => {
                    p._health.current = Math.max(0, Math.min(p._health.max, v));
                    return true;
                }),
            };
        }
        if (id === "minecraft:equippable") {
            return {
                getEquipment: (slot) => p._equipment.get(slot),
                getEquipmentSlot: (slot) => makeContainerSlot(
                    { get [0]() { return p._equipment.get(slot); }, set [0](v) { p._equipment.set(slot, v); } },
                    0,
                ),
                setEquipment: guard("EntityEquippableComponent", "setEquipment", (slot, stack) => (p._equipment.set(slot, stack), true)),
            };
        }
        // Hunger and saturation (staff Feed maxes both); same EntityAttributeComponent shape as health.
        if (id === "minecraft:player.hunger" || id === "minecraft:player.saturation") {
            const state = id === "minecraft:player.hunger" ? p._hunger : p._saturation;
            return {
                get currentValue() { return state.current; },
                get effectiveMax() { return state.max; },
                get effectiveMin() { return 0; },
                get defaultValue() { return state.max; },
                resetToDefaultValue: guard("EntityAttributeComponent", "resetToDefaultValue", () => (state.current = state.max)),
                resetToMaxValue: guard("EntityAttributeComponent", "resetToMaxValue", () => (state.current = state.max)),
                resetToMinValue: guard("EntityAttributeComponent", "resetToMinValue", () => (state.current = 0)),
                setCurrentValue: guard("EntityAttributeComponent", "setCurrentValue", (v) => {
                    state.current = Math.max(0, Math.min(state.max, v));
                    return true;
                }),
            };
        }
        return undefined;
    };
    p.hasComponent = (id) => p.getComponent(id) !== undefined;
    p.__aimedBlockHit = undefined;
    p._hunger = { current: 20, max: 20 };
    p._saturation = { current: 20, max: 20 };
    // Player.level / addLevels / resetLevel (2.1.0): a plain in-memory counter is enough for
    // perks/pvp extras' XP-on-kill transfer - no XP curve, no orb entities.
    p._level = 0;
    Object.defineProperty(p, "level", { get: () => p._level, enumerable: true });
    p.addLevels = guard("Player", "addLevels", (n) => (p._level = Math.max(0, p._level + Math.trunc(n))));
    p.resetLevel = guard("Player", "resetLevel", () => (p._level = 0));
    // Movement state (Entity/Player read-only booleans): a player standing on the ground. A test
    // assigns them to put a player in the air, in water, flying and so on.
    Object.assign(p, { isOnGround: true, isFalling: false, isFlying: false, isGliding: false, isSwimming: false, isInWater: false, isClimbing: false, isSleeping: false });
    Object.assign(p, { isSprinting: false, isJumping: false, isEmoting: false });
    // Player.inputInfo (InputInfo): a test sets p.__buttons = { Jump: "Pressed" } / p.__moveVector.
    p.inputInfo = {
        lastInputModeUsed: "KeyboardAndMouse",
        touchOnlyAffectsHotbar: false,
        getButtonState: (button) => p.__buttons?.[button] ?? ButtonState.Released,
        getMovementVector: () => ({ ...(p.__moveVector ?? { x: 0, y: 0 }) }),
    };
    // Player.clientSystemInfo (ClientSystemInfo). The real game always has it; here it exists only
    // when a test asks, addPlayer({ platform: "Console" }) or __harness.setPlatform(p, "Mobile"), so
    // the many tests that compare exact chat lines and name tags keep reading them without an icon.
    if (platform) setClientPlatform(p, platform);
    p.isValid = true;
    return p;
}

function setClientPlatform(p, platform) {
    if (platform === undefined || platform === null) return void delete p.clientSystemInfo;
    if (!Object.values(PlatformType).includes(platform)) throw new Error(`[mock] "${platform}" is not a PlatformType`);
    p.clientSystemInfo = Object.freeze({ platformType: platform, locale: "en_US", maxRenderDistance: 12, memoryTier: 3 });
}

// --- scoreboard --------------------------------------------------------------------------------
function makeScoreboard() {
    const objectives = new Map();
    return {
        addObjective: guard("Scoreboard", "addObjective", (id, displayName) => {
            if (objectives.has(id)) return objectives.get(id);
            const scores = new Map();
            const obj = {
                id,
                displayName: displayName ?? id,
                isValid: true,
                getScore: guard("ScoreboardObjective", "getScore", (p) => scores.get(identityKey(p))),
                getScores: guard("ScoreboardObjective", "getScores", () => [...scores.entries()].map(([k, v]) => ({ participant: { displayName: k }, score: v }))),
                setScore: guard("ScoreboardObjective", "setScore", (p, v) => scores.set(identityKey(p), v)),
                addScore: guard("ScoreboardObjective", "addScore", (p, v) => {
                    const next = (scores.get(identityKey(p)) ?? 0) + v;
                    scores.set(identityKey(p), next);
                    return next;
                }),
                hasParticipant: (p) => scores.has(identityKey(p)),
                getParticipants: () => [...scores.keys()].map((k) => ({ displayName: k, isValid: true })),
                removeParticipant: guard("ScoreboardObjective", "removeParticipant", (p) => scores.delete(identityKey(p))),
            };
            objectives.set(id, obj);
            return obj;
        }),
        getObjective: (id) => objectives.get(id),
        getObjectives: () => [...objectives.values()],
        removeObjective: guard("Scoreboard", "removeObjective", (id) => objectives.delete(typeof id === "string" ? id : id.id)),
        getParticipants: () => [...objectives.values()].flatMap((o) => o.getParticipants()),
        setObjectiveAtDisplaySlot: guard("Scoreboard", "setObjectiveAtDisplaySlot", () => undefined),
        clearObjectiveAtDisplaySlot: guard("Scoreboard", "clearObjectiveAtDisplaySlot", () => undefined),
        getObjectiveAtDisplaySlot: () => undefined,
    };
}
function identityKey(p) {
    return typeof p === "string" ? p : (p.name ?? p.id);
}

// --- structures --------------------------------------------------------------------------------
const structureStore = new Map(); // id -> structure; shared so Structure.saveAs() can register too
function makeStructureManager() {
    const store = structureStore;
    return {
        createFromWorld: guard("StructureManager", "createFromWorld", (id, dim, from, to, options = {}) => {
            const size = { x: Math.abs(to.x - from.x) + 1, y: Math.abs(to.y - from.y) + 1, z: Math.abs(to.z - from.z) + 1 };
            if (size.x > 64 || size.z > 64 || size.y > 384) {
                throw new Error(`[mock] StructureManager.createFromWorld: ${size.x}x${size.y}x${size.z} exceeds the 64x384x64 limit`);
            }
            const min = { x: Math.min(from.x, to.x), y: Math.min(from.y, to.y), z: Math.min(from.z, to.z) };
            const max = { x: Math.max(from.x, to.x), y: Math.max(from.y, to.y), z: Math.max(from.z, to.z) };
            // An unloaded chunk (or ONE block outside the world's height) and the real game refuses
            // the whole capture - the engine's own error and text. The blocks are stored sparsely:
            // a captured structure knows its size, and every position it has no entry for is AIR
            // (place() writes that air back).
            if (!inHeight(min.y) || !inHeight(max.y)) throw structureBoundsError(inHeight(from.y) ? 3 : 2);
            for (let x = min.x; x <= max.x; x++) {
                for (let z = min.z; z <= max.z; z++) {
                    if (chunkUnloaded(dim.id, x, z)) throw new Error(`[mock] StructureManager.createFromWorld: ${x}, ${min.y}, ${z} is in an unloaded chunk`);
                }
            }
            const data = new Map();
            for (const [key, perm] of dim.__blocks) {
                const [x, y, z] = key.split(",").map(Number);
                if (x < min.x || x > max.x || y < min.y || y > max.y || z < min.z || z > max.z) continue;
                if (perm.typeId === "minecraft:air") continue;
                data.set(`${x - min.x},${y - min.y},${z - min.z}`, perm);
            }
            // StructureCreateOptions.includeEntities: non-player entities inside the box are part
            // of the structure (position relative to its min corner), exactly like blocks.
            const entities = [];
            if (options.includeEntities) {
                for (const e of dim.getEntities()) {
                    if (e.typeId === "minecraft:player") continue;
                    const l = e.location;
                    if (l.x < min.x || l.x > max.x + 1 || l.y < min.y || l.y > max.y + 1 || l.z < min.z || l.z > max.z + 1) continue;
                    entities.push({ typeId: e.typeId, off: { x: l.x - min.x, y: l.y - min.y, z: l.z - min.z }, nameTag: e.nameTag });
                }
            }
            // Every SkyGen call site passes saveMode explicitly; a missing one is treated as World
            // so getWorldStructureIds() errs on the side of listing it rather than hiding it.
            const structure = makeStructure(id, size, data, options.saveMode ?? StructureSaveMode.World, entities, true);
            store.set(id, structure);
            return structure;
        }),
        createEmpty: guard("StructureManager", "createEmpty", (id, size, saveMode) => {
            const s = makeStructure(id, size, new Map(), saveMode ?? StructureSaveMode.Memory, []);
            store.set(id, s);
            return s;
        }),
        get: guard("StructureManager", "get", (id) => store.get(id)),
        delete: guard("StructureManager", "delete", (s) => store.delete(typeof s === "string" ? s : s.id)),
        // Only World-mode structures are saved with the map, so only those are listed.
        getWorldStructureIds: guard("StructureManager", "getWorldStructureIds", () =>
            [...store.values()].filter((s) => s.__saveMode === StructureSaveMode.World).map((s) => s.id),
        ),
        place: guard("StructureManager", "place", (s, dim, location, options = {}) => {
            const structure = typeof s === "string" ? store.get(s) : s;
            if (!structure) throw new Error(`[mock] StructureManager.place: unknown structure "${s}"`);
            const rotation = options.rotation ?? StructureRotation.None;
            const mirror = options.mirror ?? StructureMirrorAxis.None;
            const { x: sx, y: sy, z: sz } = structure.size;
            // The engine refuses a placement with any block outside the world (nothing is placed).
            if (!inHeight(location.y) || !inHeight(location.y + sy - 1)) throw structureBoundsError(2);
            // A captured structure's air overwrites what is there (only structure void keeps it).
            if (structure.__airFill) {
                const blocks = dim.__blocks;
                const swap = rotation === StructureRotation.Rotate90 || rotation === StructureRotation.Rotate270;
                const ex = swap ? sz : sx;
                const ez = swap ? sx : sz;
                for (const key of [...blocks.keys()]) {
                    const [x, y, z] = key.split(",").map(Number);
                    if (x < location.x || x >= location.x + ex || y < location.y || y >= location.y + sy || z < location.z || z >= location.z + ez) continue;
                    blocks.delete(key);
                }
            }
            for (const [key, perm] of structure.__data) {
                let [dx, dy, dz] = key.split(",").map(Number);
                if (mirror === StructureMirrorAxis.X || mirror === StructureMirrorAxis.XZ) dx = sx - 1 - dx;
                if (mirror === StructureMirrorAxis.Z || mirror === StructureMirrorAxis.XZ) dz = sz - 1 - dz;
                let fx = dx,
                    fz = dz;
                if (rotation === StructureRotation.Rotate90) {
                    fx = sz - 1 - dz;
                    fz = dx;
                } else if (rotation === StructureRotation.Rotate180) {
                    fx = sx - 1 - dx;
                    fz = sz - 1 - dz;
                } else if (rotation === StructureRotation.Rotate270) {
                    fx = dz;
                    fz = sx - 1 - dx;
                }
                dim.setBlockPermutation({ x: location.x + fx, y: location.y + dy, z: location.z + fz }, perm);
            }
            // StructurePlaceOptions.includeEntities (default true in the real API): the entities
            // captured with the structure are spawned again. Rotation/mirror are not applied to
            // them - no caller needs it and guessing would be worse than saying so here.
            if (options.includeEntities !== false) {
                for (const ent of structure.__entities ?? []) {
                    const e = makeEntity(ent.typeId, dim, {
                        x: location.x + ent.off.x,
                        y: location.y + ent.off.y,
                        z: location.z + ent.off.z,
                    });
                    e.nameTag = ent.nameTag ?? "";
                }
            }
        }),
    };
}
// `airFill`: captured from the world, stored sparsely - a position with no entry is air.
function makeStructure(id, size, data, saveMode, entities = [], airFill = false) {
    return {
        id,
        size: { ...size },
        isValid: true,
        __data: data,
        __saveMode: saveMode,
        __entities: entities,
        __airFill: airFill,
        getBlockPermutation: (loc) => {
            const perm = data.get(`${loc.x},${loc.y},${loc.z}`);
            if (perm || !airFill) return perm;
            const inside = loc.x >= 0 && loc.y >= 0 && loc.z >= 0 && loc.x < size.x && loc.y < size.y && loc.z < size.z;
            return inside ? makeBlockPermutation("minecraft:air") : undefined;
        },
        setBlockPermutation: guard("Structure", "setBlockPermutation", (loc, perm) => data.set(`${loc.x},${loc.y},${loc.z}`, perm)),
        getIsWaterlogged: () => false,
        saveAs: guard("Structure", "saveAs", (newId, mode) => {
            const copy = makeStructure(newId, size, new Map(data), mode ?? StructureSaveMode.World, [...entities], airFill);
            structureStore.set(newId, copy); // the real API registers the copy under its new id
            return copy;
        }),
        saveToWorld: guard("Structure", "saveToWorld", () => {}),
    };
}

// --- world / system objects ----------------------------------------------------------------------
const dimensions = new Map([
    ["minecraft:overworld", makeDimension("minecraft:overworld")],
    ["minecraft:nether", makeDimension("minecraft:nether")],
    ["minecraft:the_end", makeDimension("minecraft:the_end")],
]);
const scoreboardObj = makeScoreboard();
const structureManagerObj = makeStructureManager();

export const world = {
    isHardcore: false,
    afterEvents: worldAfterEvents,
    beforeEvents: worldBeforeEvents,
    scoreboard: scoreboardObj,
    structureManager: structureManagerObj,
    getDynamicProperty: guard("World", "getDynamicProperty", (id) => dynamicProps.get(id)),
    setDynamicProperty: guard("World", "setDynamicProperty", (id, v) => {
        checkDynamicPropertyValue(v);
        if (v === undefined) dynamicProps.delete(id);
        else dynamicProps.set(id, v);
    }),
    getDynamicPropertyIds: guard("World", "getDynamicPropertyIds", () => [...dynamicProps.keys()]),
    getDynamicPropertyTotalByteCount: guard("World", "getDynamicPropertyTotalByteCount", () => 0),
    clearDynamicProperties: guard("World", "clearDynamicProperties", () => dynamicProps.clear()),
    getAllPlayers: guard("World", "getAllPlayers", () => [...players.values()]),
    getPlayers: guard("World", "getPlayers", (options = {}) => filterEntities([...players.values()], options)),
    getEntity: guard("World", "getEntity", (id) => entitiesById.get(id)),
    getDimension: guard("World", "getDimension", (id) => {
        const dim = dimensions.get(id);
        if (!dim) throw new Error(`[mock] World.getDimension: unknown dimension "${id}"`);
        return dim;
    }),
    // Recorded (not printed) so a test can assert on a broadcast, the same way player.messages
    // records a per-player one.
    sendMessage: guard("World", "sendMessage", (msg) => {
        broadcasts.push(typeof msg === "string" ? msg : JSON.stringify(msg));
    }),
    getAbsoluteTime: guard("World", "getAbsoluteTime", () => timeOfDay),
    // The day clock, 0..23999. Stored rather than pinned at 0 so a test can put the world into the
    // night window the combat rules care about; TimeOfDay enum members are plain numbers, so the
    // real API's enum overload lands here unchanged.
    getTimeOfDay: guard("World", "getTimeOfDay", () => timeOfDay),
    setTimeOfDay: guard("World", "setTimeOfDay", (t) => {
        timeOfDay = ((Math.floor(Number(t) || 0) % 24000) + 24000) % 24000;
    }),
    getDay: guard("World", "getDay", () => 0),
    getDifficulty: guard("World", "getDifficulty", () => Difficulty.Normal),
    getDefaultSpawnLocation: guard("World", "getDefaultSpawnLocation", () => ({ x: 0, y: 65, z: 0 })),
    setDefaultSpawnLocation: guard("World", "setDefaultSpawnLocation", () => {}),
};

let nextRunId = 1;
export const system = {
    afterEvents: systemAfterEvents,
    beforeEvents: systemBeforeEvents,
    get currentTick() {
        return currentTick;
    },
    run: guard("System", "run", (cb) => scheduleTimeout(cb, 0)),
    runTimeout: guard("System", "runTimeout", (cb, delay = 0) => scheduleTimeout(cb, delay)),
    runInterval: guard("System", "runInterval", (cb, interval = 0) => scheduleInterval(cb, interval)),
    runJob: guard("System", "runJob", (gen) => {
        const id = nextRunId++;
        jobs.push({ id, gen });
        return id;
    }),
    clearRun: guard("System", "clearRun", (id) => clearTimerOrJob(id)),
    clearJob: guard("System", "clearJob", (id) => clearTimerOrJob(id)),
    waitTicks: guard("System", "waitTicks", (n) => new Promise((resolve) => scheduleTimeout(resolve, n))),
    sendScriptEvent: guard("System", "sendScriptEvent", () => {}),
};

// --- custom commands, validated like the engine ---------------------------------------------------
const registeredCommands = new Map(); // full "sg:name" -> { customCommand, callback }
const registeredEnums = new Map(); // namespaced enum name -> values[]

const customCommandRegistry = {
    registerCommand: guard("CustomCommandRegistry", "registerCommand", (customCommand, callback) => {
        if (!customCommand.name.includes(":")) throw new Error(`[mock] registerCommand: "${customCommand.name}" must be namespaced ("ns:name")`);
        if (registeredCommands.has(customCommand.name)) throw new Error(`[mock] registerCommand: "${customCommand.name}" is already registered`);
        for (const p of [...(customCommand.mandatoryParameters ?? []), ...(customCommand.optionalParameters ?? [])]) {
            if (p.type !== CustomCommandParamType.Enum) continue;
            if (!p.name.includes(":")) throw new Error(`[mock] registerCommand: enum parameter "${p.name}" must be namespaced`);
            if (!registeredEnums.has(p.name)) throw new Error(`[mock] registerCommand: enum "${p.name}" must be registered before "${customCommand.name}"`);
        }
        registeredCommands.set(customCommand.name, { customCommand, callback });
    }),
    registerEnum: guard("CustomCommandRegistry", "registerEnum", (name, values) => {
        if (!name.includes(":")) throw new Error(`[mock] registerEnum: "${name}" must be namespaced ("ns:name")`);
        if (registeredEnums.has(name)) throw new Error(`[mock] registerEnum: "${name}" is already registered`);
        registeredEnums.set(name, values);
    }),
};

// --- command-line parsing for the test driver's runCommand() ---------------------------------------
function tokenize(text) {
    return (text.match(/"[^"]*"|\S+/g) ?? []).map((t) => (t.startsWith('"') ? t.slice(1, -1) : t));
}
function parseArg(type, token, ctx) {
    if (type === CustomCommandParamType.String) return { value: token };
    if (type === CustomCommandParamType.Integer) {
        const n = Number.parseInt(token, 10);
        return Number.isFinite(n) ? { value: n } : { error: `"${token}" is not an integer` };
    }
    if (type === CustomCommandParamType.Float) {
        const n = Number.parseFloat(token);
        return Number.isFinite(n) ? { value: n } : { error: `"${token}" is not a number` };
    }
    if (type === CustomCommandParamType.Boolean) {
        if (/^true$/i.test(token)) return { value: true };
        if (/^false$/i.test(token)) return { value: false };
        return { error: `"${token}" is not true/false` };
    }
    if (type === CustomCommandParamType.BlockType) {
        const bt = BlockTypes.get(token);
        return bt ? { value: bt } : { error: `"${token}" is not a known block type` };
    }
    if (type === CustomCommandParamType.ItemType) {
        const it = ItemTypes.get(token);
        return it ? { value: it } : { error: `"${token}" is not a known item type` };
    }
    if (type === CustomCommandParamType.PlayerSelector) {
        if (token === "@s") return ctx.player ? { value: [ctx.player] } : { error: "@s has no source player" };
        if (token === "@a") return { value: [...players.values()] };
        const p = [...players.values()].find((pl) => pl.name === token);
        return p ? { value: [p] } : { error: `No player named "${token}"` };
    }
    return { error: `unsupported param type "${type}" in the test command parser` };
}
function resolveCoord(token, origin) {
    if (token === "~") return origin;
    if (token.startsWith("~")) return origin + Number.parseFloat(token.slice(1) || "0");
    const n = Number.parseFloat(token);
    return Number.isFinite(n) ? n : undefined;
}

// harness.runCommand: mimics the pieces of chat-command parsing SkyGen depends on, then invokes the
// REAL registered callback (readonly phase) - so it exercises cmd.js's own execute() wrapper, not a
// re-implementation of it.
function harnessRunCommand(player, text, opts) {
    const tokens = tokenize(text);
    const first = (tokens.shift() ?? "").replace(/^\//, "");
    const entry = registeredCommands.get(first) ?? registeredCommands.get(`sg:${first}`) ?? [...registeredCommands.values()].find((e) => e.customCommand.name === `sg:${first}`);
    if (!entry) return { status: CustomCommandStatus.Failure, message: `Unknown command: ${first}` };
    const { customCommand, callback } = entry;
    // The permission-level gate is a chat/player thing: a console/command-block origin (no player)
    // is the server itself and is never blocked by it, same as real Bedrock.
    const requiresOp = customCommand.permissionLevel !== CommandPermissionLevel.Any;
    if (requiresOp && player && player.playerPermissionLevel !== PlayerPermissionLevel.Operator) {
        return { status: CustomCommandStatus.Failure, message: "You do not have permission to use this command." };
    }
    const params = [...(customCommand.mandatoryParameters ?? []), ...(customCommand.optionalParameters ?? [])];
    const args = [];
    for (let i = 0; i < params.length; i++) {
        const p = params[i];
        const isOptional = i >= (customCommand.mandatoryParameters ?? []).length;
        if (p.type === CustomCommandParamType.Location) {
            if (tokens.length < 3) {
                if (isOptional) {
                    args.push(undefined);
                    continue;
                }
                return { status: CustomCommandStatus.Failure, message: `Missing location for "${p.name}"` };
            }
            const origin = player?.location ?? { x: 0, y: 0, z: 0 };
            const [tx, ty, tz] = [tokens.shift(), tokens.shift(), tokens.shift()];
            const x = resolveCoord(tx, origin.x),
                y = resolveCoord(ty, origin.y),
                z = resolveCoord(tz, origin.z);
            if (x === undefined || y === undefined || z === undefined) return { status: CustomCommandStatus.Failure, message: `Bad location near "${tx} ${ty} ${tz}"` };
            args.push({ x, y, z });
            continue;
        }
        if (p.type === CustomCommandParamType.Enum) {
            const token = tokens.shift();
            if (token === undefined) {
                if (isOptional) {
                    args.push(undefined);
                    continue;
                }
                return { status: CustomCommandStatus.Failure, message: `Missing value for "${p.name}"` };
            }
            const values = registeredEnums.get(p.name) ?? [];
            if (!values.includes(token)) return { status: CustomCommandStatus.Failure, message: `"${token}" is not one of ${values.join("|")}` };
            args.push(token);
            continue;
        }
        const token = tokens.shift();
        if (token === undefined) {
            if (isOptional) {
                args.push(undefined);
                continue;
            }
            return { status: CustomCommandStatus.Failure, message: `Missing value for "${p.name}"` };
        }
        const parsed = parseArg(p.type, token, { player });
        if (parsed.error) return { status: CustomCommandStatus.Failure, message: parsed.error };
        args.push(parsed.value);
    }
    const origin = {
        sourceEntity: player,
        initiator: player,
        sourceBlock: undefined,
        // A player-less origin is the server console by default. runCommand(undefined, text,
        // { sourceType }) picks a different one, so a test can fire a command the way a command
        // block or an NPC's dialogue button would and see what the pack lets through.
        sourceType: opts?.sourceType ?? (player ? CustomCommandSource.Entity : CustomCommandSource.Server),
    };
    return runExcursion("readonly", () => {
        try {
            return callback(origin, ...args) ?? { status: CustomCommandStatus.Success };
        } catch (e) {
            exceptions.push(e);
            return { status: CustomCommandStatus.Failure, message: String(e) };
        }
    });
}

// --- test driver ------------------------------------------------------------------------------
export const __harness = {
    get currentTick() {
        return currentTick;
    },
    get phase() {
        return currentPhase();
    },
    setBasePhase(p) {
        basePhase = p;
    },
    runInReadonlyPhase(fn) {
        return runExcursion("readonly", fn);
    },
    dimension: (id = "minecraft:overworld") => dimensions.get(id),
    setBlock: (dimId, loc, typeId, states) => dimensions.get(dimId).__blocks.set(posKey(loc), makeBlockPermutation(typeId, states)),
    markUnloaded: (dimId, chunkX, chunkZ) => unloadedChunks.add(`${dimId},${chunkX},${chunkZ}`),
    markLoaded: (dimId, chunkX, chunkZ) => unloadedChunks.delete(`${dimId},${chunkX},${chunkZ}`),
    // Ticking areas made through Dimension.runCommand (see runDimensionCommand).
    tickingAreas: () => tickingAreas.map((a) => ({ ...a })),
    setTickingAreaDelay: (ticks) => (tickingAreaDelay = ticks),
    setAimedBlock: (player, block, face = "Up", faceLocation) => {
        player.__aimedBlockHit = block ? { block, face, faceLocation: faceLocation ?? block.location } : undefined;
    },
    addPlayer(opts) {
        const dim = dimensions.get(opts.dimensionId ?? "minecraft:overworld");
        const p = makePlayer({ ...opts, dimension: dim });
        players.set(p.id, p);
        return p;
    },
    // The device a player is on (Player.clientSystemInfo.platformType); undefined takes it away.
    setPlatform: (player, platform) => setClientPlatform(player, platform),
    // An effect a test puts on an entity (what getEffect/getEffects report): id with or without
    // "minecraft:", amplifier 0 = level I. setEffect(e, id, null) / clearEffects(e) take it off.
    setEffect(entity, typeId, amplifier = 0, duration = 600) {
        const id = String(typeId).replace(/^minecraft:/, "");
        entity.__effects ??= new Map();
        if (amplifier === undefined || amplifier === null) entity.__effects.delete(id);
        else entity.__effects.set(id, { typeId: id, amplifier, duration, displayName: id, isValid: true });
    },
    clearEffects(entity) {
        entity.__effects?.clear();
    },
    removePlayer(player) {
        players.delete(player.id);
        player.isValid = false;
    },
    // Put a player that removePlayer() took offline back online, unchanged. Inventory, equipment
    // and dynamic properties all live on the object, which is the closest this mock gets to the
    // real server loading the same save back - nothing can touch them while they are away.
    rejoinPlayer(player) {
        player.isValid = true;
        players.set(player.id, player);
        return player;
    },
    spawnEntity: (typeId, dimId, loc) => makeEntity(typeId, dimensions.get(dimId), loc),
    // Restart simulation: throw away everything the SCRIPTS own (timers, jobs, subscriptions) and
    // go back to the early phase, exactly as a script-engine reload does. The WORLD is untouched:
    // dynamic properties, structures, blocks, entities and players all stay. Import the pack again
    // with "?sgreload=<n>" (see harness/loader.mjs) to get a fresh module graph over it.
    reloadScripts() {
        timers.length = 0;
        jobs.length = 0;
        for (const subs of [worldAfterSubs, worldBeforeSubs, systemAfterSubs, systemBeforeSubs]) {
            for (const list of subs.values()) list.length = 0;
        }
        basePhase = "early";
    },
    structureIds: () => [...structureStore.keys()],
    fireStartup() {
        return dispatchBefore(systemBeforeSubs, "startup", { customCommandRegistry });
    },
    fireShutdown() {
        return dispatchBefore(systemBeforeSubs, "shutdown", {});
    },
    fireWorldLoad() {
        basePhase = "normal";
        return dispatchAfter(worldAfterSubs, "worldLoad", {});
    },
    fireAfter(name, ev = {}) {
        return dispatchAfter(worldAfterSubs, name, ev);
    },
    fireBefore(name, ev = {}) {
        const full = { cancel: false, ...ev };
        dispatchBefore(worldBeforeSubs, name, full);
        return full;
    },
    // --- BETA ONLY: world.beforeEvents.chatSend ---------------------------------------------------
    // Not in the 2.1.0 typings this mock is built from, so by default it does NOT exist - exactly
    // like the stable API (a pack that uses it without checking fails here as it would in game).
    // A test opts in with enableBetaChatSend() before the pack's init runs. Shape copied from the
    // real 2.11.0-beta.1.26.51-stable typings (check_beta/): ChatSendBeforeEvent { cancel, message,
    // sender, targets? }, callbacks run in restricted (read-only) mode.
    enableBetaChatSend() {
        if (worldBeforeEvents.chatSend) return;
        const list = [];
        worldBeforeSubs.set("chatSend", list);
        worldBeforeEvents.chatSend = {
            subscribe(cb) {
                list.push(cb);
                return cb;
            },
            unsubscribe(cb) {
                const i = list.indexOf(cb);
                if (i >= 0) list.splice(i, 1);
            },
        };
    },
    // A player typing a chat line: fires chatSend (when enabled) and, unless a handler cancelled it,
    // delivers vanilla's own line "<Name> message" - to `targets` if given, else to everyone
    // (recorded in worldMessages()). Returns the event.
    chat(sender, message, targets) {
        const ev = { cancel: false, message, sender, ...(targets ? { targets } : {}) };
        if (worldBeforeEvents.chatSend) dispatchBefore(worldBeforeSubs, "chatSend", ev);
        if (!ev.cancel) {
            const line = `<${sender.name}> ${message}`;
            if (ev.targets) for (const p of ev.targets) p.sendMessage(line);
            else broadcasts.push(line);
        }
        return ev;
    },
    runTicks(n = 1) {
        const before = exceptions.length;
        for (let i = 0; i < n; i++) runOneTick();
        return exceptions.slice(before);
    },
    getExceptions: () => [...exceptions],
    clearExceptions: () => exceptions.splice(0, exceptions.length),
    worldMessages: () => [...broadcasts],
    clearWorldMessages: () => broadcasts.splice(0, broadcasts.length),
    getWarnings: () => [...warnings],
    clearWarnings: () => (warnings = []),
    listCommands: () => [...registeredCommands.values()].map((e) => e.customCommand),
    runCommand: harnessRunCommand,
    knownBlockIds: ALL_BLOCK_IDS,
    knownItemIds: ALL_ITEM_IDS,
    // Declare an item's real max stack size for this test process (see maxStackOverrides).
    setMaxStack: (id, n) => maxStackOverrides.set(normId(id), n),
    // Declare an item's real max durability for this test process (see durabilityOverrides).
    setMaxDurability: (id, n) => durabilityOverrides.set(normId(id), n),
};
