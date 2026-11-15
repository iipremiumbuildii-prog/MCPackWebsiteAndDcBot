// casino/admin.js - Admin > Economy & Shop > Casino Settings: the casino's open/closed switch, big-win
// announcements, the idle-round timeout, and per game: on/off, minimum and maximum bet and RTP (what
// a game pays back on average; 97% = a 3% house edge). Coinflip is only listed here - its stakes,
// tax and on/off are in Market.
import { fmtMoney } from "../core/money.js";
import { isAdmin, requireAdmin } from "../core/perm.js";
import { settings } from "../core/settings.js";
import { clip, confirm, err, menu, modal, ok } from "../core/ui.js";
import { compact, parseAmount } from "../core/util.js";
import { casinoCfg, gameCfg, getGame, listGames, RTP_MIN, setCasinoCfg, setGameCfg } from "./core.js";
import { casinoTotals, clearAllStats } from "./stats.js";

// "$10", "$1.5K", "$1.00M": short enough that a whole bet range fits one button line.
const short = (n) => (n >= 1000 ? `${settings().currency}${compact(n)}` : fmtMoney(n));
const signed = (n) => (n >= 0 ? `§a+${fmtMoney(n)}` : `§c-${fmtMoney(-n)}`);

function gameLine(g) {
    const c = gameCfg(g.id);
    if (g.external) return `${c.enabled ? "§alisted" : "§chidden"}§7, set in Market`;
    return clip(`${c.enabled ? "§aon" : "§coff"}§7 ${short(c.minBet)}-${short(c.maxBet)} ${c.rtp}%`);
}

export function openCasinoAdmin(player, back) {
    if (!isAdmin(player)) return err(player, "Admins only.");
    const again = () => openCasinoAdmin(player, back);
    const act = (fn) => () => (requireAdmin(player) ? fn() : undefined);
    const cfg = casinoCfg();
    const tot = casinoTotals();
    const paidBack = tot.wagered > 0 ? `${((tot.paid / tot.wagered) * 100).toFixed(1)}%` : "-";
    return menu(player, {
        title: "Casino Settings",
        body: [
            `§7Casino: ${cfg.enabled ? "§aopen" : "§cclosed"}§7. Idle rounds finish after §f${cfg.timeoutMin} min§7.`,
            `§7Big wins announced from: §f${cfg.broadcastAt > 0 ? fmtMoney(cfg.broadcastAt) : "never"}`,
            `§7Rounds played: §f${tot.played}`,
            `§7Wagered: §f${fmtMoney(tot.wagered)}§7, paid out: §f${fmtMoney(tot.paid)}§7 (${paidBack})`,
            `§7House kept: ${signed(tot.house)}`,
            "",
            "§7RTP is what a game pays back on average; the rest is the house edge (97% = 3%).",
        ].join("\n"),
        buttons: [
            { text: "General\n§7open, alerts, timeout", icon: "textures/ui/settings_glyph_color_2x", run: act(() => openGeneral(player, again)) },
            ...listGames().map((g) => ({ text: `${clip(g.name)}\n${gameLine(g)}`, icon: g.icon, run: act(() => openGameSettings(player, g.id, again)) })),
            {
                text: "§cClear casino stats",
                run: act(async () => {
                    if (!(await confirm(player, "Clear casino stats", "Wipe every player's casino stats and the casino totals? Money is not touched.", "Clear"))) return again();
                    if (!requireAdmin(player)) return undefined;
                    clearAllStats();
                    ok(player, "Casino stats cleared.");
                    return again();
                }),
            },
        ],
        back,
    });
}

async function openGeneral(player, back) {
    const c = casinoCfg();
    const res = await modal(player, {
        title: "Casino: General",
        fields: [
            { key: "enabled", type: "toggle", label: "Casino open\n§7Off hides every game. Rounds in progress can still be finished.", value: c.enabled },
            { key: "broadcastAt", type: "text", label: "Announce a win to everyone from a profit of (0 = never; 100k, 1m...)", value: String(c.broadcastAt) },
            { key: "timeoutMin", type: "text", label: "Finish a round left idle after this many minutes (1 - 120)", value: String(c.timeoutMin) },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const r = setCasinoCfg({ enabled: !!res.enabled, broadcastAt: parseAmount(res.broadcastAt), timeoutMin: Number(res.timeoutMin) });
    if (!r.ok) err(player, r.error);
    else ok(player, "Casino settings saved.");
    return back();
}

async function openGameSettings(player, gameId, back) {
    const g = getGame(gameId);
    if (!g) return back();
    const c = gameCfg(gameId);
    if (g.external) {
        const res = await modal(player, {
            title: g.name,
            fields: [{ key: "enabled", type: "toggle", label: `Show ${g.name} in the Casino list\n§7Stakes, tax and on/off: Economy & Shop > Market.`, value: c.enabled }],
        });
        if (!res) return back();
        if (!requireAdmin(player)) return undefined;
        setGameCfg(gameId, { enabled: !!res.enabled });
        ok(player, `${g.name} is ${res.enabled ? "listed in" : "hidden from"} the Casino.`);
        return back();
    }
    const res = await modal(player, {
        title: g.name,
        fields: [
            { key: "enabled", type: "toggle", label: `${g.name} is open`, value: c.enabled },
            { key: "minBet", type: "text", label: "Minimum bet (1.5k and 2m work)", value: String(c.minBet) },
            { key: "maxBet", type: "text", label: "Maximum bet", value: String(c.maxBet) },
            { key: "rtp", type: "text", label: `RTP % (${RTP_MIN} - 100): paid back on average. 97 = a 3% house edge.`, value: String(c.rtp) },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const r = setGameCfg(gameId, {
        enabled: !!res.enabled,
        minBet: parseAmount(res.minBet),
        maxBet: parseAmount(res.maxBet),
        rtp: Number(String(res.rtp).replace("%", "").trim()),
    });
    if (!r.ok) err(player, r.error);
    else ok(player, `${g.name} saved.`);
    return back();
}
