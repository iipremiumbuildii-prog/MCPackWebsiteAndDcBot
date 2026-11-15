// casino/core.js - the casino's only door to money. In-game money only (core/money.js balances). Every
// game in casino/<game>.js calls registerGame() and moves money ONLY through takeBet() and settle().
//
//   registerGame({ id, name, icon, blurb, open(player, back), resolve?(player, state, round), defaults?, order?, external? })
//       id "mines"; name "Mines"; blurb = the button's second line (<= 24 characters); defaults = the
//       game's own { minBet, maxBet, rtp } when they differ from GAME_DEFAULTS; external = money is
//       handled elsewhere (Coinflip) - listed only. resolve() finishes a round that sat idle for
//       casinoCfg().timeoutMin minutes (cash out Mines/Tower, stand in Blackjack) by calling settle();
//       round = { bet, started, updated, reason }. A round resolve() leaves open is refunded.
//   takeBet(player, gameId, amount) -> { ok, error?, amount, total, balance }
//       Checks the game is open, min/max bet and the balance, takes the money at once and records the
//       open bet. A second takeBet while that round is open ADDS to it (double down, a side bet); a
//       stake left with no saved state for 2 minutes (its round was cut off) is refunded instead.
//   settle(player, gameId, bet, payout, detail) -> { ok, error?, bet, payout, profit, balance }
//       payout = everything paid back including the stake (0 = lost, bet = push); floored to the cent.
//       Closes the round BEFORE paying, so a round can never be paid twice: a second settle, or one
//       after the idle sweeper finished the round, is refused and pays nothing. Logged to the economy
//       log (reason "casino <id> win"), counted in the player's casino stats, big wins announced.
//   askBet(player, gameId, back, note?, extra?) -> amount | undefined   the chip screen (grid4): last
//       bet, x2, half, min, presets from the balance, max, Custom (a typed amount). One tap on a chip
//       returns its amount, so the game starts the round at once. extra = more tiles after the chips
//       ([{ text, icon, run }], e.g. Rules), or { tiles, how } where how = the game's lines above the
//       chips. undefined = closed, Back or an extra tile (already run).
//   lastBet(player, gameId) -> amount | undefined        the stake of the player's last round of it.
//   replayButtons(player, back, bet, again, change, label?) / lobbyButton(player, back)
//       a result screen's first buttons: Play again (same bet, one tap), Change bet, Lobby.
//   activeGame(player, gameId) -> state | undefined      a COPY of what saveActive() stored.
//   saveActive(player, gameId, state)                    call right after takeBet and after every step;
//       state must be JSON. Kept on the player, so a closed form, a relog or a restart resumes it.
//   clearActive(player, gameId)                          drops the state (settle() clears it anyway).
//   casinoCfg() -> { enabled, broadcastAt, timeoutMin, games: { [id]: gameCfg } }
//   gameCfg(id) -> { enabled, minBet, maxBet, rtp (percent, 97), edge (fraction, 0.03) };  rtpOf(id) -> 0.97
//   rng() -> [0, 1) (Math.random unless a test stubs it);  rngInt(n) -> 0..n-1
//   openCasino(player, back), openGame(player, gameId, back), gameClosed(gameId) -> reason | undefined
import { world } from "@minecraft/server";
import { getPlayerData, setPlayerData, Store } from "../core/db.js";
import { warnThrottled } from "../core/events.js";
import { addMoney, fmtMoney, getMoney, MAX_MONEY, takeMoney, withMoneyReason } from "../core/money.js";
import { clip, err, info, menu, modal } from "../core/ui.js";
import { settings } from "../core/settings.js";
import { clamp, floorMoney, parseAmount, roundMoney } from "../core/util.js";
import { casinoTitle } from "./look.js";
import { openMyStats, openTopWinners, recordRound } from "./stats.js";

export const CASINO_DEFAULTS = { enabled: true, broadcastAt: 100000, timeoutMin: 10 };
export const GAME_DEFAULTS = { enabled: true, minBet: 10, maxBet: 1000000, rtp: 97 };
export const RTP_MIN = 50;
const ORPHAN_MS = 120000; // an open bet with no saved state (its round was cut off) is refunded after this
const HISTORY = 5;
const PKEY = "casino"; // player property sg:casino = { r: { [gameId]: { a, t, u, s? } }, l: { [gameId]: last bet }, h: [[t, game, bet, payout, detail]] }

const store = new Store("casino", () => ({ cfg: {}, games: {} }));
const num = (v, d = 0) => (v !== null && v !== "" && Number.isFinite(Number(v)) ? Number(v) : d);

// --- test hooks --------------------------------------------------------------------------------
let nowFn = () => Date.now();
let rngFn = () => Math.random();
export const now = () => nowFn();

/** Tests only: now = the wall clock in ms, rng = a stand-in for Math.random. @param {{ now?: () => number, rng?: () => number }} [hooks] */
export function setCasinoTestHooks(hooks = {}) {
    if (hooks.now) nowFn = hooks.now;
    if (hooks.rng) rngFn = hooks.rng;
}

export function rng() {
    const r = Number(rngFn());
    return Number.isFinite(r) ? clamp(r, 0, 0.9999999999999999) : 0;
}

export function rngInt(n) {
    return Math.floor(rng() * Math.max(1, Math.floor(n)));
}

// --- registry ----------------------------------------------------------------------------------
const games = [];

export function registerGame(def) {
    if (!def?.id || typeof def.open !== "function") throw new Error("registerGame needs an id and open(player, back)");
    if (games.some((g) => g.id === def.id)) throw new Error(`casino game "${def.id}" is registered twice`);
    const g = { name: def.id, blurb: "", icon: "textures/items/gold_nugget", order: 50, ...def };
    games.push(g);
    return g;
}

export function getGame(id) {
    return games.find((g) => g.id === id);
}

/** Every registered game, by `order` then registration. */
export function listGames() {
    return games.map((g, i) => ({ g, i })).sort((a, b) => a.g.order - b.g.order || a.i - b.i).map((x) => x.g);
}

// --- settings ----------------------------------------------------------------------------------
function baseCfg() {
    const c = { ...CASINO_DEFAULTS, ...(store.data.cfg ?? {}) };
    return {
        enabled: c.enabled !== false,
        broadcastAt: Math.max(0, num(c.broadcastAt, CASINO_DEFAULTS.broadcastAt)),
        timeoutMin: clamp(Math.floor(num(c.timeoutMin, CASINO_DEFAULTS.timeoutMin)), 1, 120),
    };
}

export function gameCfg(id) {
    const c = { ...GAME_DEFAULTS, ...(getGame(id)?.defaults ?? {}), ...(store.data.games?.[id] ?? {}) };
    const minBet = clamp(roundMoney(num(c.minBet, GAME_DEFAULTS.minBet)), 0.01, MAX_MONEY);
    const maxBet = clamp(roundMoney(num(c.maxBet, GAME_DEFAULTS.maxBet)), minBet, MAX_MONEY);
    const rtp = clamp(num(c.rtp, GAME_DEFAULTS.rtp), RTP_MIN, 100);
    return { enabled: c.enabled !== false, minBet, maxBet, rtp, edge: Math.round((100 - rtp) * 1e6) / 1e8 };
}

export function rtpOf(id) {
    return gameCfg(id).rtp / 100;
}

export function casinoCfg() {
    return { ...baseCfg(), games: Object.fromEntries(listGames().map((g) => [g.id, gameCfg(g.id)])) };
}

/** Admin: { enabled?, broadcastAt?, timeoutMin? } -> { ok, error? } */
export function setCasinoCfg(patch) {
    const next = { ...(store.data.cfg ?? {}) };
    if ("enabled" in patch) next.enabled = !!patch.enabled;
    if ("broadcastAt" in patch) {
        const v = Number(patch.broadcastAt);
        if (!Number.isFinite(v) || v < 0) return { ok: false, error: "The announce amount must be 0 or more." };
        next.broadcastAt = roundMoney(Math.min(v, MAX_MONEY));
    }
    if ("timeoutMin" in patch) {
        const v = Number(patch.timeoutMin);
        if (!Number.isInteger(v) || v < 1 || v > 120) return { ok: false, error: "Idle rounds must be finished after 1 - 120 minutes." };
        next.timeoutMin = v;
    }
    store.data.cfg = next;
    store.save();
    return { ok: true };
}

/** Admin: { enabled?, minBet?, maxBet?, rtp? } for one game -> { ok, error? } */
export function setGameCfg(id, patch) {
    if (!getGame(id)) return { ok: false, error: "That game does not exist." };
    const cur = gameCfg(id);
    const next = { enabled: cur.enabled, minBet: cur.minBet, maxBet: cur.maxBet, rtp: cur.rtp };
    if ("enabled" in patch) next.enabled = !!patch.enabled;
    for (const k of ["minBet", "maxBet", "rtp"]) if (k in patch) next[k] = Number(patch[k]);
    if (!Number.isFinite(next.minBet) || next.minBet < 0.01) return { ok: false, error: "The minimum bet must be at least 0.01." };
    if (!Number.isFinite(next.maxBet) || next.maxBet < next.minBet) return { ok: false, error: "The maximum bet must be at least the minimum bet." };
    if (next.maxBet > MAX_MONEY) return { ok: false, error: "That maximum bet is more than the economy can hold." };
    if (!Number.isFinite(next.rtp) || next.rtp < RTP_MIN || next.rtp > 100) return { ok: false, error: `RTP must be ${RTP_MIN} - 100 (%).` };
    store.data.games ??= {};
    store.data.games[id] = { ...next, minBet: roundMoney(next.minBet), maxBet: roundMoney(next.maxBet) };
    store.save();
    return { ok: true };
}

/** Why a NEW round of this game cannot start right now, or undefined when it can. */
export function gameClosed(gameId) {
    const g = getGame(gameId);
    if (!g) return "That casino game does not exist.";
    if (!baseCfg().enabled) return "The casino is closed right now.";
    if (!gameCfg(gameId).enabled) return `${g.name} is closed right now.`;
    return undefined;
}

// --- the player's rounds -----------------------------------------------------------------------
function readPD(player) {
    const d = getPlayerData(player, PKEY, undefined);
    const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
    return d && typeof d === "object" ? { r: obj(d.r), l: obj(d.l), h: Array.isArray(d.h) ? d.h : [] } : { r: {}, l: {}, h: [] };
}

function writePD(player, d) {
    setPlayerData(player, PKEY, d);
}

/** The open round: { bet, started, updated, state } or undefined. */
export function roundOf(player, gameId) {
    const r = readPD(player).r[gameId];
    return r ? { bet: roundMoney(num(r.a)), started: num(r.t), updated: num(r.u ?? r.t), state: r.s } : undefined;
}

export function activeGame(player, gameId) {
    return readPD(player).r[gameId]?.s ?? undefined;
}

export function saveActive(player, gameId, state) {
    const d = readPD(player);
    const t = now();
    d.r[gameId] = { a: 0, t, ...(d.r[gameId] ?? {}), s: state, u: t };
    try {
        writePD(player, d);
        return true;
    } catch (e) {
        warnThrottled(`casino.save.${gameId}`, e);
        return false;
    }
}

export function clearActive(player, gameId) {
    const d = readPD(player);
    const r = d.r[gameId];
    if (!r || r.s === undefined) return;
    delete r.s;
    r.u = now();
    if (!(num(r.a) > 0)) delete d.r[gameId];
    writePD(player, d);
}

/** Last rounds, newest first: [{ t, game, bet, payout, detail }]. */
export function recentRounds(player) {
    return readPD(player).h.map(([t, game, bet, payout, detail]) => ({ t, game, bet, payout, detail }));
}

/** /reset: every open bet back to the player, then their rounds, history and last bets are gone. */
export function forgetPlayer(player) {
    for (const gameId of Object.keys(readPD(player).r)) refundBet(player, gameId);
    setPlayerData(player, PKEY, undefined);
}

// --- money ---------------------------------------------------------------------------------------
/** The reason a bet would be refused, or undefined. `continuing` = adding to a round in progress. */
export function checkBet(player, gameId, amount, continuing = false) {
    const g = getGame(gameId);
    if (!g) return "That casino game does not exist.";
    if (g.external) return `${g.name} takes its bets itself.`;
    const closed = continuing ? undefined : gameClosed(gameId);
    if (closed) return closed;
    const c = gameCfg(gameId);
    const bet = roundMoney(Number(amount));
    if (!Number.isFinite(bet) || bet <= 0) return "That is not an amount.";
    if (bet < c.minBet || bet > c.maxBet) return `Bets on ${g.name} are ${fmtMoney(c.minBet)} - ${fmtMoney(c.maxBet)}.`;
    const bal = getMoney(player);
    if (bal < bet) return `You need ${fmtMoney(bet)} for that bet - you have ${fmtMoney(bal)}.`;
    return undefined;
}

export function takeBet(player, gameId, amount) {
    let d = readPD(player);
    let r = d.r[gameId];
    if (r && r.s === undefined && now() - num(r.u ?? r.t) >= ORPHAN_MS) {
        refundBet(player, gameId); // a stake whose round was cut off before it saved anything goes back first
        d = readPD(player);
        r = undefined;
    }
    const continuing = !!r; // adding to a round in progress (double down, a second bet in one round)
    const error = checkBet(player, gameId, amount, continuing);
    if (error) return { ok: false, error };
    const bet = roundMoney(Number(amount));
    if (!withMoneyReason(`casino ${gameId}`, () => takeMoney(player, bet))) return { ok: false, error: `You need ${fmtMoney(bet)} for that bet.` };
    const t = now();
    r = r ? { ...r, a: roundMoney(num(r.a) + bet), u: t } : { a: bet, t, u: t };
    d.r[gameId] = r;
    d.l[gameId] = continuing ? d.l[gameId] ?? bet : bet;
    writePD(player, d); // the stake has left the balance: the open bet is on the player now
    return { ok: true, amount: bet, total: r.a, balance: getMoney(player) };
}

export function settle(player, gameId, bet, payout, detail) {
    const g = getGame(gameId);
    const name = g?.name ?? gameId;
    const d = readPD(player);
    const r = d.r[gameId];
    if (!r) {
        warnThrottled(`casino.settle.${gameId}`, `settle() for ${player.name} with no open ${gameId} bet - nothing paid`);
        return { ok: false, error: "That round is already over." };
    }
    const wagered = roundMoney(Math.max(0, num(r.a)));
    if (bet !== undefined && Math.abs(num(bet) - wagered) >= 0.01) {
        warnThrottled(`casino.bet.${gameId}`, `settle() was told a ${bet} bet; ${wagered} was taken - the taken amount counts`);
    }
    let pay = floorMoney(Math.max(0, num(payout)));
    if (!(wagered > 0)) pay = 0; // no stake, no winnings
    delete d.r[gameId];
    d.h = [[now(), name, wagered, pay, clip(String(detail ?? ""), 40)], ...d.h].slice(0, HISTORY);
    writePD(player, d); // closed BEFORE paying: a second settle finds nothing
    if (pay > 0) withMoneyReason(`casino ${gameId} win`, () => addMoney(player, pay, false));
    recordRound(player, name, wagered, pay);
    const profit = roundMoney(pay - wagered);
    const at = baseCfg().broadcastAt;
    if (at > 0 && profit >= at) {
        try {
            world.sendMessage(`§6[Casino] §f${player.name}§7 won §a${fmtMoney(pay)}§7 on §f${name}§7!`);
        } catch (e) {
            warnThrottled("casino.broadcast", e);
        }
    }
    return { ok: true, bet: wagered, payout: pay, profit, balance: getMoney(player) };
}

/** Give an open bet back untouched (no stats). Returns the amount refunded. */
export function refundBet(player, gameId) {
    const d = readPD(player);
    const r = d.r[gameId];
    if (!r) return 0;
    delete d.r[gameId];
    writePD(player, d);
    const a = roundMoney(Math.max(0, num(r.a)));
    if (a > 0) withMoneyReason("casino refund", () => addMoney(player, a, false));
    return a;
}

// --- idle rounds ---------------------------------------------------------------------------------
const resolving = new Set();

/** Finish one open round through the game's resolve(); whatever it leaves open is refunded. */
export function resolveRound(player, gameId, reason = "timeout") {
    const key = `${player.id}|${gameId}`;
    const r = readPD(player).r[gameId];
    if (!r || resolving.has(key)) return;
    const g = getGame(gameId);
    const name = g?.name ?? gameId;
    resolving.add(key);
    const finish = () => {
        resolving.delete(key);
        const left = readPD(player).r[gameId];
        if (!left || left.t !== r.t) return; // settled, or a new round has started since
        const back = refundBet(player, gameId);
        if (back > 0) info(player, `Your ${name} bet of ${fmtMoney(back)} was refunded - that round could not be finished.`);
    };
    if (reason === "timeout" && r.s !== undefined) info(player, `Your ${name} round was left open, so it was finished for you.`);
    if (g?.resolve && !g.external && r.s !== undefined) {
        try {
            const out = g.resolve(player, r.s, { bet: roundMoney(num(r.a)), started: num(r.t), updated: num(r.u ?? r.t), reason });
            if (out && typeof out.then === "function") {
                out.then(finish, (e) => {
                    warnThrottled(`casino.resolve.${gameId}`, e);
                    finish();
                });
                return;
            }
        } catch (e) {
            warnThrottled(`casino.resolve.${gameId}`, e);
        }
    }
    finish();
}

/** Rounds idle for timeoutMin minutes are resolved; a stake with no saved round after 2 minutes is refunded. */
export function sweepPlayer(player) {
    const limit = baseCfg().timeoutMin * 60000;
    const t = now();
    for (const [gameId, r] of Object.entries(readPD(player).r)) {
        const idle = t - num(r.u ?? r.t);
        if (idle >= limit || (r.s === undefined && idle >= ORPHAN_MS)) resolveRound(player, gameId, "timeout");
    }
}

export function sweepRounds() {
    for (const p of world.getAllPlayers()) {
        try {
            sweepPlayer(p);
        } catch (e) {
            warnThrottled("casino.sweep", e);
        }
    }
}

/// --- screens ---------------------------------------------------------------------------------------
// The lobby is a grid of game tiles, the bet screen a grid of chips (casino/look.js); every game
// draws its own table screen. Without the resource pack they are ordinary button lists.
const TILE = 12; // characters of a game name on a lobby tile

export function openCasino(player, back) {
    const again = () => openCasino(player, back);
    const cfg = casinoCfg();
    const open = readPD(player).r;
    const live = (g) => open[g.id]?.s !== undefined;
    const list = listGames().filter((g) => live(g) || (cfg.enabled && cfg.games[g.id]?.enabled));
    const body = [
        `§7Balance: §a${fmtMoney(getMoney(player))}`,
        cfg.enabled ? "§7Tap a game. Every bet is in-game money." : "§cThe casino is closed right now.",
    ];
    return menu(player, {
        title: casinoTitle("grid3", "§lCasino"),
        body: body.join("\n"),
        buttons: [
            ...list.map((g) => ({
                text: live(g) ? `§e§l${clip(g.name, TILE)}§r\n§eround in progress` : `§l${clip(g.name, TILE)}`,
                icon: g.icon,
                run: () => openGame(player, g.id, again),
            })),
            { text: "§lMy Stats", icon: "textures/items/book_writable", run: () => openMyStats(player, recentRounds(player), again) },
            { text: "§lTop Wins", icon: "textures/ui/trophy", run: () => openTopWinners(player, again) },
        ],
        back,
    });
}

export function openGame(player, gameId, back) {
    const g = getGame(gameId);
    if (!g) return err(player, `There is no casino game called "${gameId}".`);
    const closed = activeGame(player, gameId) === undefined ? gameClosed(gameId) : undefined; // a round in progress can always be finished
    if (closed) {
        err(player, closed);
        return back?.();
    }
    return g.open(player, back);
}

export function lastBet(player, gameId) {
    const v = Number(readPD(player).l[gameId]);
    return v > 0 ? roundMoney(v) : undefined;
}

/** Back to the casino: the game's `back` (the lobby it was opened from), else the lobby itself. */
export function lobbyButton(player, back) {
    return { text: "§lLobby\n§7all games", icon: "textures/blocks/gold_block", run: back ?? (() => openCasino(player)) };
}

/** A result screen's first buttons. again() replays `bet` at once; change() opens the chip screen. */
export function replayButtons(player, back, bet, again, change, label) {
    return [
        bet > 0 && { text: `§a§lPlay again§r\n§7${clip(label ?? `same bet, ${chipMoney(bet)}`)}`, icon: "textures/ui/refresh", run: again },
        { text: "§lChange bet\n§7pick a chip", icon: "textures/items/gold_ingot", run: change },
        lobbyButton(player, back),
    ];
}

/** A preset rounded DOWN to a chip value: 1, 2, 2.5 or 5 x a power of ten ($2,500, $50, $0.10). */
export function chipValue(v) {
    if (!(v > 0) || !Number.isFinite(v)) return 0;
    const p = 10 ** Math.floor(Math.log10(v) + 1e-9);
    const m = v / p;
    return roundMoney((m >= 5 ? 5 : m >= 2.5 ? 2.5 : m >= 2 ? 2 : 1) * p);
}

/** A chip's amount short enough for a tile: $2,500 under 10k, then $20K / $495K / $1M / $2.5M. */
export function chipMoney(amount) {
    if (amount < 10000) return fmtMoney(amount);
    const units = [["T", 1e12], ["B", 1e9], ["M", 1e6], ["K", 1e3]];
    const [suffix, size] = units.find(([, s]) => amount >= s);
    const v = amount / size;
    const text = (v >= 100 ? Math.floor(v) : Math.floor(v * 10) / 10).toString(); // rounds down: never shows more than the bet
    return `${settings().currency}${text}${suffix}`;
}

/** The chips for this game, balance and last bet: [{ label, amount, icon }], each amount once. */
export function betChips(c, bal, last) {
    const top = floorMoney(Math.min(bal, c.maxBet));
    const gold = "textures/items/gold_ingot";
    const raw = [
        ["last bet", last, "textures/ui/refresh"],
        ["x2", last && last * 2, gold],
        ["half", last && floorMoney(last / 2), gold],
        ["min", c.minBet, "textures/items/gold_nugget"],
        ...[1, 5, 10, 25].map((pc) => [`${pc}%`, chipValue((bal * pc) / 100), gold]).filter((x) => x[1] < top), // max / all in says that one
        [bal > c.maxBet ? "max" : "all in", top, "textures/blocks/gold_block"],
    ];
    const seen = new Set();
    const out = [];
    for (const [label, v, icon] of raw) {
        const a = roundMoney(Number(v));
        if (!Number.isFinite(a) || a < c.minBet || a > top || seen.has(a)) continue;
        seen.add(a);
        out.push({ label, amount: a, icon });
    }
    return out;
}

export async function askBet(player, gameId, back, note, extra) {
    const closed = gameClosed(gameId);
    if (closed) {
        err(player, closed);
        return undefined;
    }
    const g = getGame(gameId);
    const c = gameCfg(gameId);
    const bal = getMoney(player);
    const tiles = Array.isArray(extra) ? extra : extra?.tiles ?? [];
    const body = [
        note && `§c${note}`,
        ...(Array.isArray(extra) ? [] : [extra?.how].flat()),
        `§7Balance: §a${fmtMoney(bal)}   §7Bets: §f${fmtMoney(c.minBet)} - ${fmtMoney(c.maxBet)}`,
        bal < c.minBet ? `§cYou need at least ${fmtMoney(c.minBet)} to play.` : "§fTap a chip - the round starts at once.",
    ];
    const chosen = await menu(player, {
        title: casinoTitle("grid4", `§l${g.name} - Bet`),
        body: body.filter(Boolean).join("\n"),
        buttons: [
            ...betChips(c, bal, lastBet(player, gameId)).map((o) => ({ text: `§l${chipMoney(o.amount)}§r\n§7${o.label}`, icon: o.icon, amount: o.amount })),
            bal >= c.minBet && { text: "§e§lCustom§r\n§7type it", icon: "textures/ui/book_edit_default", typed: true },
            ...tiles,
        ],
        back,
        closeText: back ? undefined : "Close",
    });
    if (chosen?.amount !== undefined) return chosen.amount;
    if (!chosen?.typed) return undefined;
    const res = await modal(player, {
        title: "Your bet",
        fields: [{ key: "amount", type: "text", label: `Bet (${fmtMoney(c.minBet)} - ${fmtMoney(c.maxBet)}; 1.5k and 2m work)`, placeholder: String(c.minBet) }],
    });
    if (!res) return askBet(player, gameId, back, undefined, extra);
    const amount = parseAmount(res.amount);
    if (!Number.isFinite(amount)) return askBet(player, gameId, back, `"${res.amount}" is not an amount.`, extra);
    const problem = checkBet(player, gameId, amount);
    return problem ? askBet(player, gameId, back, problem, extra) : amount;
}
