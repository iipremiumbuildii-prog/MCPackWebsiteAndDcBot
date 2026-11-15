import { command } from "../core/cmd.js";
import { flow, menu } from "../core/ui.js";
import { getStat, topOf } from "../core/stats.js";
import { commas, duration, moneyNum } from "../core/util.js";
import { settings } from "../core/settings.js";

function statBody(target) {
    const g = (k) => getStat(target, k);
    const kills = g("kills");
    const deaths = g("deaths");
    const kdr = deaths > 0 ? (kills / deaths).toFixed(2) : String(kills);
    return [
        `§7Kills §f${commas(kills)}  §7Deaths §f${commas(deaths)}  §7KDR §f${kdr}`,
        `§7Streak §f${commas(g("streak"))}  §7Best §f${commas(g("bestStreak"))}`,
        `§7Boss Kills §f${commas(g("bosskills"))}`,
        `§7Mined §f${commas(g("mined"))}  §7Sold §f${commas(g("sold"))}`,
        `§7Earned §f${settings().currency}${moneyNum(g("earned"))}`,
        `§7Playtime §f${duration(g("playtime"))}`,
    ].join("\n");
}

function openStats(player, target, back) {
    return menu(player, { title: `${target.name}'s Stats`, body: statBody(target), buttons: [], back });
}

function topBody(key, format) {
    const rows = topOf(key, 10);
    if (!rows.length) return "§7No data yet.";
    return rows.map((r, i) => `§7${i + 1}. §f${r.name} §8- §a${format(r.value)}`).join("\n");
}

const TOP_KEYS = {
    money: { title: "Top Balances", format: (v) => `${settings().currency}${moneyNum(v)}` },
    kills: { title: "Top Kills", format: (v) => commas(v) },
    bosskills: { title: "Top Boss Kills", format: (v) => commas(v) },
    mined: { title: "Top Mined", format: (v) => commas(v) },
    playtime: { title: "Top Playtime", format: duration },
};

function openTop(player, key, back) {
    const info = TOP_KEYS[key];
    return menu(player, { title: info.title, body: topBody(key, info.format), buttons: [], back });
}

export function openStatsAndTop(player, back) {
    return menu(player, {
        title: "Stats & Top",
        buttons: [
            { text: "My Stats", run: () => openStats(player, player, back) },
            { text: "Top Balances", run: () => openTop(player, "money", back) },
            { text: "Top Kills", run: () => openTop(player, "kills", back) },
            { text: "Top Boss Kills", run: () => openTop(player, "bosskills", back) },
            { text: "Top Mined", run: () => openTop(player, "mined", back) },
            { text: "Top Playtime", run: () => openTop(player, "playtime", back) },
        ],
        back,
    });
}

command(
    { name: "stats", description: "Show your stats, or another player's", params: [{ name: "player", type: "player", optional: true }] },
    (ctx, players) => {
        const target = players?.[0] ?? ctx.player;
        if (!target) return ctx.fail("That player is not online.");
        flow(ctx.player, (p) => openStats(p, target));
    },
);

command(
    { name: "top", description: "Show a leaderboard", params: [{ name: "key", type: "enum", values: ["money", "kills", "bosskills", "mined", "playtime"] }] },
    (ctx, key) => flow(ctx.player, (p) => openTop(p, key)),
);
