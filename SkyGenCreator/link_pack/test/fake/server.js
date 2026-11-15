// Fake @minecraft/server for the link pack tests: a manual tick clock driving runTimeout /
// runInterval, script events (delivered on the next tick, like a deferred engine queue, with the
// real 2048-char message limit), world dynamic properties. Test controls live on `fake`.
export const ScriptEventSource = { Block: "Block", Entity: "Entity", NPCDialogue: "NPCDialogue", Server: "Server" };

const MAX_SCRIPT_EVENT_CHARS = 2048;
let tick = 0;
let nextRunId = 1;
const runs = new Map();
let subs = [];
let pending = [];
const props = new Map();

function due() {
    return [...runs.entries()].filter(([, r]) => r.at <= tick).sort((a, b) => a[1].at - b[1].at || a[0] - b[0]);
}

export const system = {
    get currentTick() {
        return tick;
    },
    run(fn) {
        return system.runTimeout(fn, 0);
    },
    runTimeout(fn, delay = 1) {
        if (typeof fn !== "function") throw new TypeError("runTimeout needs a function");
        const id = nextRunId++;
        runs.set(id, { fn, at: tick + Math.max(1, Math.floor(delay)), every: 0 });
        return id;
    },
    runInterval(fn, every = 1) {
        if (typeof fn !== "function") throw new TypeError("runInterval needs a function");
        const id = nextRunId++;
        const step = Math.max(1, Math.floor(every));
        runs.set(id, { fn, at: tick + step, every: step });
        return id;
    },
    clearRun(id) {
        runs.delete(id);
    },
    sendScriptEvent(id, message) {
        if (typeof id !== "string" || !/^[a-z0-9_]+:[a-z0-9_.-]+$/i.test(id)) throw new Error(`NamespaceNameError: ${id}`);
        if (typeof message !== "string") throw new TypeError("message must be a string");
        if (message.length > MAX_SCRIPT_EVENT_CHARS) throw new Error(`script event message too long (${message.length})`);
        fake.sent.push({ id, message, tick });
        pending.push({ id, message, sourceType: ScriptEventSource.Server });
    },
    afterEvents: {
        scriptEventReceive: {
            subscribe(cb, options) {
                subs.push({ cb, namespaces: options?.namespaces });
                return cb;
            },
            unsubscribe(cb) {
                subs = subs.filter((s) => s.cb !== cb);
            },
        },
    },
};

export const world = {
    getDynamicProperty(key) {
        return props.get(key);
    },
    setDynamicProperty(key, value) {
        if (value === undefined) props.delete(key);
        else props.set(key, value);
    },
};

function dispatch() {
    const batch = pending;
    pending = [];
    for (const ev of batch) {
        const ns = ev.id.split(":")[0];
        for (const s of subs) {
            if (s.namespaces && !s.namespaces.includes(ns)) continue;
            try {
                s.cb({ id: ev.id, message: ev.message, sourceType: ev.sourceType, sourceEntity: ev.sourceEntity });
            } catch (e) {
                fake.errors.push(e);
            }
        }
    }
}

export const fake = {
    sent: [],
    errors: [],
    props,
    /** Advance n ticks synchronously: deliver queued script events, then run due timers. */
    tick(n = 1) {
        for (let i = 0; i < n; i++) {
            tick++;
            dispatch();
            for (const [id, r] of due()) {
                if (!runs.has(id)) continue;
                if (r.every) r.at = tick + r.every;
                else runs.delete(id);
                try {
                    r.fn();
                } catch (e) {
                    fake.errors.push(e);
                }
            }
        }
    },
    /** Tick and let real I/O (the local HTTP server) progress between ticks. */
    async ticks(n, realMsPerTick = 1) {
        for (let i = 0; i < n; i++) {
            fake.tick();
            await new Promise((r) => setTimeout(r, realMsPerTick));
        }
    },
    async until(cond, { maxTicks = 3000, label = "condition", realMsPerTick = 1 } = {}) {
        for (let i = 0; i <= maxTicks; i++) {
            if (cond()) return i;
            fake.tick();
            await new Promise((r) => setTimeout(r, realMsPerTick));
        }
        throw new Error(`timed out after ${maxTicks} ticks waiting for ${label}`);
    },
    /** What a player / command block typing /scriptevent looks like. */
    foreignScriptEvent(id, message, sourceType = ScriptEventSource.Entity) {
        pending.push({ id, message, sourceType, sourceEntity: { typeId: "minecraft:player" } });
    },
    /** A server restart: every timer and subscription is gone, dynamic properties stay. */
    restart() {
        runs.clear();
        subs = [];
        pending = [];
    },
    get tickNow() {
        return tick;
    },
    get runCount() {
        return runs.size;
    },
};
