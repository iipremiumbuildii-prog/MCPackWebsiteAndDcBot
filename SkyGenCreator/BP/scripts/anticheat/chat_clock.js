// anticheat/chat_clock.js - two small helpers of the chat checks (anticheat/chat.js):
//
// THE FREEZE CLOCK. Chat and commands typed while the server is frozen (a big WorldEdit job, a world
// save, a Realm hiccup, one player's connection stalling) all arrive in the first tick after it:
// seven lines typed over 20 s would look like seven lines in one tick, and a stuck player hammering
// /spawn like a command spammer. A gap of more than FREEZE_MS without a tick starts GRACE_MS in which
// the rate checks (Chat Spam, Command Spam) neither count nor flag. The gap is tested both by the
// 1-tick clock and by the checks themselves, because a queued line can be handled before the clock
// runs in that tick. A slow server is not a freeze: even 1 TPS ticks every 1000 ms.
//
// THE VERDICTS. discord/relay.js hears every chat line too (its own chatSend subscription) and relays
// it a tick later. chatVerdict(player, message) tells it what the guard decided, so a line the guard
// dropped is never relayed and a lowered one goes out lowered. Each verdict is handed out once and
// only for VERDICT_MS.
const FREEZE_MS = 1500;
const GRACE_MS = 5000;
const VERDICT_MS = 2000;
const VERDICTS_PER_PLAYER = 20;

const now = () => Date.now();

let lastTickMs = 0;
let graceUntil = 0;

/** True while the rate checks rest after a server freeze (call with the time being checked). */
export function inGrace(t = now()) {
    if (lastTickMs && t - lastTickMs > FREEZE_MS) graceUntil = Math.max(graceUntil, t + GRACE_MS);
    return t < graceUntil;
}

/** Every tick (anticheat/chat.js start-up). */
export function clockTick() {
    const t = now();
    inGrace(t);
    lastTickMs = t;
}

const verdicts = new Map(); // player id -> [{ message, verdict, at }] (oldest first)

/** The guard's verdict for one line (anticheat/chat.js checkChat). */
export function remember(player, message, verdict) {
    const t = now();
    const list = (verdicts.get(player.id) ?? []).filter((v) => t - v.at < VERDICT_MS);
    list.push({ message, verdict, at: t });
    if (list.length > VERDICTS_PER_PLAYER) list.shift();
    verdicts.set(player.id, list);
}

/**
 * What the chat guard decided for this line of this player: true = dropped, a string = sent as this
 * text instead, undefined = sent untouched (or not judged at all). Handed out once, oldest first.
 */
export function chatVerdict(player, message) {
    const list = verdicts.get(player?.id);
    if (!list) return undefined;
    const t = now();
    const i = list.findIndex((v) => v.message === message && t - v.at < VERDICT_MS);
    if (i < 0) return undefined;
    const [v] = list.splice(i, 1);
    if (!list.length) verdicts.delete(player.id);
    return v.verdict;
}

export function forgetVerdicts(playerId) {
    verdicts.delete(playerId);
}

/** Tests: no freeze remembered, no verdicts. */
export function resetClock() {
    lastTickMs = 0;
    graceUntil = 0;
    verdicts.clear();
}
