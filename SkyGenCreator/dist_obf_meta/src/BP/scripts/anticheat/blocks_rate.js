// anticheat/blocks_rate.js - counting for the block rate checks in anticheat/blocks.js (Nuker, Fast
// Break, Fast Place): the wall clock, server lag and each player's idle credit. No world access.
//
// Every limit is "blocks within a window" on the wall clock (Date.now), so a server at 10 TPS does
// not make an honest player look twice as fast. Honest clicks arrive bunched for three reasons, and
// each earns room on top of the limit:
//   - The SERVER froze (a big WorldEdit job, a save): the clicks queued meanwhile land together.
//     lagAllowance() covers the next ticks (one block per 50 ms the server is or recently was
//     behind). A late tick is also remembered for 10 s, so a rate window that still holds the
//     queued clicks keeps room for them for as long as it holds them (lateWithin).
//   - The PLAYER's connection or frame rate stalled: the client kept mining or bridging on its own
//     and everything arrives in one tick. A group of clicks (one player, one tick) that arrives
//     after the player was silent earns one block per 50 ms of silence beyond two ticks, capped at
//     CREDIT_MAX (a 1 s stall). A stall only bunches clicks: the flush after S ms of silence holds
//     at most S / 50 of them and earns S / 50 - 2 on top of the base limit (8 for Nuker, 6 for Fast
//     Place), so it always fits, and so does the next tick while the flush is still in the window.
//     The group's credit counts while it is in the window: for a burst, every group in the 0.1 s;
//     for a rate, only the oldest group in the window - only that one can hold clicks made before
//     the window began. A nuker gains nothing: it has to stay silent to earn the credit, and Fast
//     Break still caps the average.
//   - The wall clock itself jumped (an NTP or host correction): a step back throws the counts away
//     (a broken clock is never a reason to cancel), a step forward is capped (SLOW_MAX_MS).
// Only actions that went ahead are recorded (a cancelled break or place never counts).
export const TICK_MS = 50;
export const BURST_MS = 100; // "at once" = within two ticks
export const CREDIT_MAX = 20; // idle credit cap: a 1 s stall (20 client ticks of clicks)
const SLOW_MAX_MS = 5000; // a late tick counts as at most 5 s behind (a forward clock step is not 1 h of lag)
const LATE_KEEP_MS = 10000; // the longest rate window (Fast Break / Fast Place slider max 10 s)

// --- the server's clock ---------------------------------------------------------------------------

let lastTickMs = 0;
let slowMs = 0; // how far behind the server recently was; fades by 25 ms a tick
const late = []; // [{ t, n }]: ticks that came n * 50 ms late, newest last, kept LATE_KEEP_MS

/** Once a tick (blocks.js): how late this tick came. */
export function clockTick(t = Date.now()) {
    if (lastTickMs && t < lastTickMs) {
        // the clock stepped back: what was measured before means nothing now
        slowMs = 0;
        late.length = 0;
    } else if (lastTickMs) {
        const behind = Math.min(SLOW_MAX_MS, t - lastTickMs - TICK_MS);
        slowMs = Math.max(behind, slowMs - 25, 0);
        if (behind >= TICK_MS) late.push({ t, n: Math.floor(behind / TICK_MS) });
    }
    lastTickMs = t;
    while (late.length && t - late[0].t >= LATE_KEEP_MS) late.shift();
}

/** Extra blocks every limit allows right now: one per 50 ms the server is or was behind. */
export function lagAllowance(t = Date.now()) {
    const gap = lastTickMs && t >= lastTickMs ? Math.min(SLOW_MAX_MS, t - lastTickMs - TICK_MS) : 0;
    return Math.floor(Math.max(slowMs, gap, 0) / TICK_MS);
}

// Blocks owed to clicks the server queued while it was late within the last `ms`.
function lateWithin(now, ms) {
    let n = 0;
    for (const l of late) if (now - l.t < ms) n += l.n;
    return n;
}

/** Forget the clock (tests). */
export function resetClock() {
    lastTickMs = 0;
    slowMs = 0;
    late.length = 0;
}

// --- one player's counter (breaks or places) ------------------------------------------------------

/** groups: [{ tick, ms, n, credit }] oldest first; lastMs: when the newest group ever arrived. */
export function newCounter() {
    return { groups: [], lastMs: undefined };
}

// Drop the groups older than `ms` (and everything after the clock stepped back).
function trim(c, now, ms) {
    const g = c.groups;
    if ((g.length && g[g.length - 1].ms > now) || c.lastMs > now) {
        g.length = 0;
        c.lastMs = undefined;
    }
    let i = 0;
    while (i < g.length && now - g[i].ms >= ms) i++;
    if (i) g.splice(0, i);
}

// The idle credit of a group starting now. Unknown history (the first group we see) gets the cap:
// a stall may have started the moment the player began.
function creditAt(c, now) {
    if (c.lastMs === undefined) return CREDIT_MAX;
    return Math.min(CREDIT_MAX, Math.max(0, Math.floor((now - c.lastMs - 2 * TICK_MS) / TICK_MS)));
}

/**
 * Where one more action now would leave the counter: { burst, rate } (counts, this action included)
 * and the room each limit gets on top (burstExtra, rateExtra). rateMs: the rate window (>= 1 s).
 */
export function measure(c, now, rateMs, tick) {
    trim(c, now, Math.max(rateMs, BURST_MS));
    const g = c.groups;
    const last = g[g.length - 1];
    const joins = !!last && last.tick === tick;
    let burst = 1;
    let rate = 1;
    let burstCredit = joins ? 0 : creditAt(c, now);
    for (const x of g) {
        rate += x.n;
        if (now - x.ms < BURST_MS) {
            burst += x.n;
            burstCredit += x.credit;
        }
    }
    const oldest = g.length ? g[0].credit : burstCredit;
    const lag = lagAllowance(now);
    return {
        burst,
        rate,
        burstExtra: Math.max(lag, Math.min(CREDIT_MAX, burstCredit)),
        rateExtra: Math.max(lag, lateWithin(now, rateMs), oldest),
    };
}

/** Count one action that went ahead. */
export function record(c, now, tick) {
    const g = c.groups;
    const last = g[g.length - 1];
    if (last && last.tick === tick && last.ms <= now) {
        last.n++;
        return;
    }
    g.push({ tick, ms: now, n: 1, credit: creditAt(c, now) });
    c.lastMs = now;
}
