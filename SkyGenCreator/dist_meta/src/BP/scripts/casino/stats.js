// casino/stats.js - who played what and how it went. One small row per player in WORLD storage (so
// Top Winners can rank players who are offline) plus casino-wide totals for the admin screen; the
// last few rounds of a player live on the player (core.js keeps them with their open rounds).
// Nothing here moves money: core.js settle() calls recordRound() after it has paid.
//
// Row: { n: name, p: rounds played, v: rounds won (paid more than the bet), w: wagered, o: paid out,
//        b: biggest win (the payout of the best winning round), bg: the game it was on, bx: its multiplier }
import { Store } from "../core/db.js";
import { fmtMoney } from "../core/money.js";
import { menu } from "../core/ui.js";
import { roundMoney } from "../core/util.js";

const store = new Store("casino_stats", () => ({ tot: { p: 0, w: 0, o: 0 }, pl: {} }));
const TOP = 10;

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

function rowOf(id) {
    const r = store.data.pl?.[id];
    return r && typeof r === "object" ? r : undefined;
}

/** Called once per settled round. `payout` 0 = lost. */
export function recordRound(player, gameName, bet, payout) {
    const d = store.data;
    d.pl ??= {};
    d.tot ??= { p: 0, w: 0, o: 0 };
    const r = (d.pl[player.id] ??= { n: player.name, p: 0, v: 0, w: 0, o: 0, b: 0 });
    r.n = player.name;
    r.p = num(r.p) + 1;
    r.w = roundMoney(num(r.w) + bet);
    r.o = roundMoney(num(r.o) + payout);
    if (payout > bet) {
        r.v = num(r.v) + 1;
        if (payout > num(r.b)) {
            r.b = payout;
            r.bg = String(gameName);
            r.bx = bet > 0 ? Math.round((payout / bet) * 100) / 100 : 0;
        }
    }
    d.tot.p = num(d.tot.p) + 1;
    d.tot.w = roundMoney(num(d.tot.w) + bet);
    d.tot.o = roundMoney(num(d.tot.o) + payout);
    store.save();
}

/** { played, won, wagered, paid, net, biggest, biggestGame, biggestX } - zeros for a player who never played. */
export function playerStats(playerId) {
    const r = rowOf(playerId) ?? {};
    const wagered = num(r.w);
    const paid = num(r.o);
    return {
        name: r.n,
        played: num(r.p),
        won: num(r.v),
        wagered,
        paid,
        net: roundMoney(paid - wagered),
        biggest: num(r.b),
        biggestGame: r.bg,
        biggestX: num(r.bx),
    };
}

/** Players ranked by net winnings (paid out minus wagered), only those ahead of the house. */
export function topWinners(count = TOP) {
    return Object.keys(store.data.pl ?? {})
        .map((id) => ({ id, ...playerStats(id) }))
        .filter((r) => r.net > 0)
        .sort((a, b) => b.net - a.net)
        .slice(0, count);
}

/** Players ranked by their single biggest win. */
export function biggestWins(count = 5) {
    return Object.keys(store.data.pl ?? {})
        .map((id) => ({ id, ...playerStats(id) }))
        .filter((r) => r.biggest > 0)
        .sort((a, b) => b.biggest - a.biggest)
        .slice(0, count);
}

/** Casino-wide: { played, wagered, paid, house } (house = what the casino kept). */
export function casinoTotals() {
    const t = store.data.tot ?? {};
    const wagered = num(t.w);
    const paid = num(t.o);
    return { played: num(t.p), wagered, paid, house: roundMoney(wagered - paid) };
}

/** /reset: this player's row goes (the totals keep what happened). */
export function dropPlayerStats(playerId) {
    if (!store.data.pl?.[playerId]) return false;
    delete store.data.pl[playerId];
    store.save();
    return true;
}

export function clearAllStats() {
    store.data = { tot: { p: 0, w: 0, o: 0 }, pl: {} };
}

// ---------------------------------------------------------------------------------------------
// Pages
// ---------------------------------------------------------------------------------------------

const signed = (n) => (n >= 0 ? `§a+${fmtMoney(n)}` : `§c-${fmtMoney(-n)}`);

/** `recent`: the player's last rounds, newest first: [{ game, bet, payout, detail }]. */
export function openMyStats(player, recent, back) {
    const s = playerStats(player.id);
    const lines = s.played
        ? [
              `§7Rounds played: §f${s.played}§7 (won §f${s.won}§7, ${Math.round((s.won / s.played) * 100)}%)`,
              `§7Wagered: §f${fmtMoney(s.wagered)}`,
              `§7Paid out to you: §f${fmtMoney(s.paid)}`,
              `§7Net: ${signed(s.net)}`,
              s.biggest > 0 ? `§7Biggest win: §a${fmtMoney(s.biggest)}§7 on §f${s.biggestGame}§7 (${s.biggestX}x)` : "§7Biggest win: §fnone yet",
          ]
        : ["§7You have not played any casino games yet."];
    if (recent?.length) {
        lines.push("", "§lRecent rounds§r");
        for (const r of recent) {
            const res = r.payout > 0 ? `§a${fmtMoney(r.payout)}` : "§clost";
            lines.push(`§f${r.game}§7: ${fmtMoney(r.bet)} -> ${res}${r.detail ? ` §7(${r.detail})` : ""}`);
        }
    }
    return menu(player, { title: "My Casino Stats", body: lines.join("\n"), buttons: [], back });
}

export function openTopWinners(player, back) {
    const top = topWinners();
    const big = biggestWins();
    const lines = top.length
        ? top.map((r, i) => `§e#${i + 1} §f${r.name ?? "?"} ${signed(r.net)} §7(${r.played} rounds)`)
        : ["§7Nobody is ahead of the house yet."];
    if (big.length) {
        lines.push("", "§lBiggest single wins§r");
        big.forEach((r, i) => lines.push(`§e#${i + 1} §f${r.name ?? "?"} §a${fmtMoney(r.biggest)}§7 on ${r.biggestGame} (${r.biggestX}x)`));
    }
    lines.push("", "§7Ranked by net winnings: paid out minus wagered.");
    return menu(player, { title: "Top Winners", body: lines.join("\n"), buttons: [], back });
}
