// Structural validation of what crosses the link pack: Commands from the bot (before they reach the
// main pack) and Events from the main pack (before they go to the bot). The main pack still does
// the semantic checks; this layer makes sure nothing malformed, oversized or spoofed is relayed.
// Field lists follow DISCORD_CONTRACT.md; unknown command/event types are passed through (the
// main pack answers unknown commands with a failed cmd.result) so the bot can grow without a pack update.

export const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/;
export const TYPE_RE = /^[a-z][a-z0-9_]{0,15}(\.[a-z0-9_]{1,16}){0,2}$/;
export const MAX_COMMAND_CHARS = 30000;
export const MAX_EVENT_CHARS = 16000;
export const RESULT_STATUSES = ["done", "queued", "delivered", "failed"];
// Types only the link pack itself may put on "sg:discord" - a command can never spoof them.
const RESERVED_COMMAND_TYPES = new Set(["hello"]);

const isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (max, min = 0) => (v) => typeof v === "string" && v.length >= min && v.length <= max;
const num = (lo = -Infinity, hi = Infinity) => (v) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
const bool = (v) => typeof v === "boolean";
const id = (v) => typeof v === "string" && ID_RE.test(v);
const target = (v) => isObj(v) && (v.name === undefined || str(64, 1)(v.name)) && (v.playerId === undefined || str(64, 1)(v.playerId)) && (v.name !== undefined || v.playerId !== undefined);
const lore = (v) => str(1000)(v) || (Array.isArray(v) && v.length <= 20 && v.every(str(200)));
const code = (v) => typeof v === "string" && /^SG-[A-Z0-9]{4}-[A-Z0-9]{4}$/i.test(v);
const REWARD_FIELDS = {
    money: { amount: [num(1, 1e12), true] },
    rank: { rank: [str(64, 1), true] },
    item: { item: [str(100, 1), true], amount: [num(1, 100000), false] },
    key: { crate: [str(64, 1), true], amount: [num(1, 100000), false] },
    package: { package: [str(64, 1), true] },
};
const reward = (v) => isObj(v) && Object.hasOwn(REWARD_FIELDS, v.kind) && checkFields(v, REWARD_FIELDS[v.kind]) === null;

// type -> { field: [check, required] }
const COMMAND_FIELDS = {
    "link.result": { code: [str(16, 1), true], playerId: [str(64, 1), true], ok: [bool, true], discordTag: [str(100), false], error: [str(300), false] },
    "give.item": { target: [target, true], item: [str(100, 1), true], amount: [num(1, 100000), true], name: [str(100), false], lore: [lore, false] },
    "give.money": { target: [target, true], amount: [num(-1e15, 1e15), true] },
    "give.rank": { target: [target, true], rank: [str(64, 1), true] },
    "give.package": { target: [target, true], package: [str(64, 1), true] },
    "mod.ban": { target: [target, true], seconds: [num(0, 1e10), true], reason: [str(500), false] },
    "mod.unban": { target: [target, true] },
    "mod.kick": { target: [target, true], reason: [str(500), false] },
    console: { command: [str(1000, 1), true] },
    chat: { author: [str(64, 1), true], text: [str(1000), true] },
    unlink: { playerId: [str(64, 1), true] },
    "packages.list": {},
    // Redeem codes (GENERATE_CODES_SPEC.md): structure only; the main pack checks ranks/crates/packages.
    "code.create": {
        code: [code, true],
        rewards: [(v) => Array.isArray(v) && v.length >= 1 && v.length <= 10 && v.every(reward), true],
        uses: [num(1, 100), true],
        expiresAt: [num(1), true],
        forPlayer: [target, false],
        note: [str(200), false],
    },
    "code.revoke": { code: [code, true] },
};

const EVENT_FIELDS = {
    "cmd.result": { cmdId: [id, true], ok: [bool, false], status: [(v) => RESULT_STATUSES.includes(v), true], detail: [str(500), false] },
    "link.request": { code: [str(16, 1), true], playerId: [str(64, 1), true], name: [str(64, 1), true] },
    chat: { name: [str(64, 1), true], text: [str(1000), true] },
    join: { name: [str(64, 1), true], playerId: [str(64), false] },
    leave: { name: [str(64, 1), true], playerId: [str(64), false] },
    unlink: { playerId: [str(64, 1), true], name: [str(64), false] },
    status: { online: [(v) => Array.isArray(v) && v.length <= 1000 && v.every(str(64)), true], max: [num(0, 1e6), false], tps: [num(0, 1000), false] },
    packages: { list: [(v) => Array.isArray(v) && v.length <= 500 && v.every(isObj), true] },
    "code.redeemed": { code: [code, true], playerId: [str(64, 1), true], name: [str(64, 1), true], usesLeft: [num(0, 100), false] },
    "code.revoked": { code: [code, true], by: [str(64), false] },
};

function checkFields(msg, fields) {
    for (const [key, [check, required]] of Object.entries(fields)) {
        const v = msg[key];
        if (v === undefined || v === null) {
            if (required) return `missing ${key}`;
            continue;
        }
        if (!check(v)) return `bad ${key}`;
    }
    return null;
}

/**
 * A command from the bot. -> { ok: true, cmd } or { ok: false, id, reason } where id is the
 * command's id when it was readable (so the caller can answer it with a failed cmd.result).
 */
export function checkCommand(cmd, jsonLength = 0) {
    if (!isObj(cmd)) return { ok: false, id: undefined, reason: "not an object" };
    const cid = id(cmd.id) ? cmd.id : undefined;
    const fail = (reason) => ({ ok: false, id: cid, reason });
    if (!cid) return fail("bad id");
    if (typeof cmd.type !== "string" || !TYPE_RE.test(cmd.type)) return fail("bad type");
    if (RESERVED_COMMAND_TYPES.has(cmd.type)) return fail(`type "${cmd.type}" is reserved`);
    if (jsonLength > MAX_COMMAND_CHARS) return fail(`too large (${jsonLength} chars)`);
    if (cmd.by !== undefined && !str(100)(cmd.by)) return fail("bad by");
    if (cmd.at !== undefined && !num(0)(cmd.at)) return fail("bad at");
    const fields = COMMAND_FIELDS[cmd.type];
    const bad = fields ? checkFields(cmd, fields) : null;
    return bad ? fail(bad) : { ok: true, cmd };
}

/**
 * An event from the main pack. Fills in a missing id / at. -> { ok: true, event } or { ok: false, reason }.
 */
export function checkEvent(ev, jsonLength, makeId, now) {
    if (!isObj(ev)) return { ok: false, reason: "not an object" };
    if (typeof ev.type !== "string" || !TYPE_RE.test(ev.type)) return { ok: false, reason: "bad type" };
    if (jsonLength > MAX_EVENT_CHARS) return { ok: false, reason: `too large (${jsonLength} chars)` };
    if (ev.id !== undefined && !id(ev.id)) return { ok: false, reason: "bad id" };
    if (ev.at !== undefined && !num(0)(ev.at)) return { ok: false, reason: "bad at" };
    const fields = EVENT_FIELDS[ev.type];
    const bad = fields ? checkFields(ev, fields) : null;
    if (bad) return { ok: false, reason: `${ev.type}: ${bad}` };
    const event = { ...ev };
    if (event.id === undefined) event.id = makeId();
    if (event.at === undefined) event.at = now;
    return { ok: true, event };
}
