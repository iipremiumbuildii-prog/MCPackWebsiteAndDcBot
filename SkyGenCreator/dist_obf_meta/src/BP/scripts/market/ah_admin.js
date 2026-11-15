// market/ah_admin.js - the admin side of the market: auction house / coinflip / trade settings,
// the excluded-items list, browse-and-remove, and stats. Every change re-checks requireAdmin at
// the moment it is saved (a panel opened before a demotion must not keep working).
import { fmtMoney, MAX_MONEY } from "../core/money.js";
import { requireAdmin } from "../core/perm.js";
import { confirm, err, menu, modal, ok } from "../core/ui.js";
import { commas, moneyNum, parseAmount, parseCount, prettyId } from "../core/util.js";
import { marketStats } from "./ah.js";
import { openBrowse, DEFAULT_VIEW } from "./ah_menu.js";
import { allBoxes } from "./box.js";
import { coinflipStats, openFlips, cancelFlip } from "./coinflip.js";
import { formatRankLimits, MARKET_DEFAULTS, mcfg, parseHours, parseRankLimits, setMcfg } from "./config.js";
import { inventoryOf } from "./items.js";

export function openMarketAdmin(player, back) {
    const again = () => openMarketAdmin(player, back);
    const st = marketStats();
    return menu(player, {
        title: "§lMarket (admin)",
        body: `§7Active listings: §f${st.active}§7   Sold: §f${commas(st.sold)}§7   Volume: §a${fmtMoney(st.volume)}`,
        buttons: [
            { text: "Auction house settings", icon: "textures/ui/settings_glyph_color_2x", run: () => ahSettings(player, again) },
            { text: "Excluded items", icon: "textures/ui/cancel", run: () => openExcluded(player, again) },
            { text: "Browse / remove listings", icon: "textures/ui/magnifyingGlass", run: () => openBrowse(player, DEFAULT_VIEW, again, true) },
            { text: "Coinflip settings", icon: "textures/items/gold_ingot", run: () => cfSettings(player, again) },
            { text: "Open coinflips", run: () => openFlipsAdmin(player, again) },
            { text: "Trade settings", icon: "textures/items/emerald", run: () => tradeSettings(player, again) },
            { text: "Market stats", icon: "textures/ui/icon_book_writable", run: () => openStats(player, again) },
        ],
        back,
    });
}

// A number from a text field, or undefined (and an error) when it is not one in range. Money fields
// (money = true) may have cents; everything else is a whole count.
function num(player, label, text, min, max, money = false) {
    const n = money ? parseAmount(text) : parseCount(text);
    const show = money ? moneyNum : commas;
    if (!Number.isFinite(n) || n < min || n > max) {
        err(player, `${label}: "${text}" must be a number from ${show(min)} to ${show(max)}.`);
        return undefined;
    }
    return n;
}

async function ahSettings(player, back) {
    const c = mcfg();
    const res = await modal(player, {
        title: "Auction house settings",
        fields: [
            { key: "on", type: "toggle", label: "Auction house open for new listings", value: c.ahEnabled },
            { key: "fee", type: "text", label: "Listing fee (flat, not refunded)", value: String(c.listingFee) },
            { key: "commission", type: "slider", label: "Commission % taken from each sale", min: 0, max: 50, value: c.commissionPct },
            { key: "max", type: "text", label: "Max listings per player", value: String(c.maxListings) },
            { key: "ranks", type: "text", label: "Per-rank max listings (rank=number, comma separated)", placeholder: "miner=7, legend=15", value: formatRankLimits(c.rankLimits) },
            { key: "hours", type: "text", label: "Duration choices in hours", value: c.durations.join(", ") },
            { key: "defHours", type: "text", label: "Default duration (hours)", value: String(c.defaultDuration) },
            { key: "minPrice", type: "text", label: "Minimum price", value: String(c.minPrice) },
            { key: "maxPrice", type: "text", label: "Maximum price", value: String(c.maxPrice) },
            { key: "bids", type: "toggle", label: "Allow auctions (bidding)", value: c.bidsEnabled },
            { key: "step", type: "text", label: "Minimum bid raise (money)", value: String(c.minBidStep) },
            { key: "stepPct", type: "slider", label: "Minimum bid raise (% of the current bid)", min: 0, max: 50, value: c.minBidStepPct },
            { key: "snipe", type: "text", label: "Anti-snipe: late bids leave at least this many seconds", value: String(c.antiSnipeSeconds) },
            { key: "total", type: "text", label: "Max listings on the whole server", value: String(c.maxTotalListings) },
            { key: "eggs", type: "toggle", label: "Gen eggs may be sold", value: c.allowGenEggs },
        ],
        submit: "Save",
    });
    if (!res) return back();
    const fee = num(player, "Listing fee", res.fee, 0, 1e12, true);
    const max = num(player, "Max listings", res.max, 0, 100);
    const minPrice = num(player, "Minimum price", res.minPrice, 0.01, MAX_MONEY, true);
    const maxPrice = num(player, "Maximum price", res.maxPrice, 0.01, MAX_MONEY, true);
    const step = num(player, "Minimum bid raise", res.step, 0, 1e12, true);
    const snipe = num(player, "Anti-snipe", res.snipe, 0, 3600);
    const total = num(player, "Server max listings", res.total, 1, 5000);
    const defHours = num(player, "Default duration", res.defHours, 1, 720);
    const ranks = parseRankLimits(res.ranks);
    const hours = parseHours(res.hours);
    if (!ranks.ok) err(player, ranks.error);
    if (!hours.ok) err(player, hours.error);
    const all = [fee, max, minPrice, maxPrice, step, snipe, total, defHours];
    if (all.some((v) => v === undefined) || !ranks.ok || !hours.ok) return back();
    if (minPrice > maxPrice) {
        err(player, "The minimum price is above the maximum price.");
        return back();
    }
    if (!requireAdmin(player)) return undefined;
    const changes = {
        ahEnabled: !!res.on,
        listingFee: fee,
        commissionPct: res.commission,
        maxListings: max,
        rankLimits: ranks.value,
        durations: hours.value,
        defaultDuration: defHours,
        minPrice,
        maxPrice,
        bidsEnabled: !!res.bids,
        minBidStep: step,
        minBidStepPct: res.stepPct,
        antiSnipeSeconds: snipe,
        maxTotalListings: total,
        allowGenEggs: !!res.eggs,
    };
    for (const [k, v] of Object.entries(changes)) setMcfg(k, v);
    ok(player, "Auction house settings saved.");
    return back();
}

// ---------------------------------------------------------------------------------------------
// Excluded items
// ---------------------------------------------------------------------------------------------

export function openExcluded(player, back) {
    const again = () => openExcluded(player, back);
    const list = mcfg().excluded ?? [];
    return menu(player, {
        title: "§lExcluded items",
        body:
            "§7These can never be listed. §fsg:*§7 covers every pack tool; gen eggs are decided by the \"Gen eggs may be sold\" setting instead.\n" +
            (list.length ? "§7Tap an entry to remove it." : "§8Nothing is excluded."),
        buttons: [
            { text: "§aExclude the held item", run: () => excludeHand(player, again) },
            { text: "§aAdd an id or pattern", run: () => excludeTyped(player, again) },
            ...list.map((p) => ({ text: `§f${p}`, run: () => removeExcluded(player, p, again) })),
            { text: "§8Reset to the defaults", run: () => resetExcluded(player, again) },
        ],
        back,
    });
}

function addPattern(player, pattern) {
    if (!requireAdmin(player)) return;
    const p = String(pattern).trim().toLowerCase();
    const list = [...(mcfg().excluded ?? [])];
    if (list.includes(p)) return err(player, `${p} is already excluded.`);
    list.push(p);
    setMcfg("excluded", list);
    ok(player, `${p} can no longer be listed. Existing listings stay until they end or you remove them.`);
}

function excludeHand(player, again) {
    const stack = inventoryOf(player)?.getItem(player.selectedSlotIndex);
    if (!stack) err(player, "Hold the item you want to exclude.");
    else addPattern(player, stack.typeId);
    return again();
}

async function excludeTyped(player, again) {
    const res = await modal(player, {
        title: "Exclude items",
        fields: [{ key: "p", type: "text", label: "Item id, or a prefix ending in * (minecraft:diamond, netherite_*, sg:*)", placeholder: "minecraft:elytra" }],
    });
    if (res?.p) {
        const raw = res.p.trim().toLowerCase();
        const p = raw.includes(":") || raw.endsWith("*") ? raw : `minecraft:${raw}`;
        if (!/^[a-z0-9_:.*-]+$/.test(p)) err(player, `"${res.p}" is not an item id or pattern.`);
        else addPattern(player, p);
    }
    return again();
}

async function removeExcluded(player, pattern, again) {
    const yes = await confirm(player, "Excluded items", `Allow §f${prettyId(pattern)}§r (${pattern}) on the auction house again?`, "Allow");
    if (yes && requireAdmin(player)) {
        setMcfg("excluded", (mcfg().excluded ?? []).filter((p) => p !== pattern));
        ok(player, `${pattern} removed from the excluded list.`);
    }
    return again();
}

async function resetExcluded(player, again) {
    const yes = await confirm(player, "Excluded items", `Reset the list to: ${MARKET_DEFAULTS.excluded.join(", ")}?`, "Reset");
    if (yes && requireAdmin(player)) {
        setMcfg("excluded", [...MARKET_DEFAULTS.excluded]);
        ok(player, "Excluded list reset.");
    }
    return again();
}

// ---------------------------------------------------------------------------------------------
// Coinflip and trade
// ---------------------------------------------------------------------------------------------

async function cfSettings(player, back) {
    const c = mcfg();
    const res = await modal(player, {
        title: "Coinflip settings",
        fields: [
            { key: "on", type: "toggle", label: "Coinflips on", value: c.cfEnabled },
            { key: "min", type: "text", label: "Minimum stake", value: String(c.cfMin) },
            { key: "max", type: "text", label: "Maximum stake", value: String(c.cfMax) },
            { key: "tax", type: "slider", label: "House tax % of the pot", min: 0, max: 50, value: c.cfTaxPct },
            { key: "expire", type: "text", label: "Unjoined flips are refunded after (minutes)", value: String(c.cfExpireMinutes) },
            { key: "broadcast", type: "text", label: "Announce results to everyone when the pot is at least", value: String(c.cfBroadcastAt) },
            { key: "open", type: "text", label: "Open flips per player", value: String(c.cfMaxOpen) },
        ],
        submit: "Save",
    });
    if (!res) return back();
    const min = num(player, "Minimum stake", res.min, 0.01, MAX_MONEY, true);
    const max = num(player, "Maximum stake", res.max, 0.01, MAX_MONEY, true);
    const expire = num(player, "Expiry", res.expire, 1, 10080);
    const broadcast = num(player, "Announce at", res.broadcast, 0, MAX_MONEY, true);
    const open = num(player, "Open flips", res.open, 1, 20);
    if ([min, max, expire, broadcast, open].some((v) => v === undefined)) return back();
    if (min > max) {
        err(player, "The minimum stake is above the maximum.");
        return back();
    }
    if (!requireAdmin(player)) return undefined;
    const changes = { cfEnabled: !!res.on, cfMin: min, cfMax: max, cfTaxPct: res.tax, cfExpireMinutes: expire, cfBroadcastAt: broadcast, cfMaxOpen: open };
    for (const [k, v] of Object.entries(changes)) setMcfg(k, v);
    ok(player, "Coinflip settings saved.");
    return back();
}

function openFlipsAdmin(player, back) {
    const again = () => openFlipsAdmin(player, back);
    const flips = openFlips();
    return menu(player, {
        title: "§lOpen coinflips",
        body: flips.length ? "§7Tap one to cancel it (the stake is refunded)." : "§7No open coinflips.",
        buttons: flips.map((f) => ({
            text: `§f${f.name}\n§a${fmtMoney(f.amount)}`,
            run: async () => {
                const yes = await confirm(player, "Cancel coinflip", `Cancel ${f.name}'s ${fmtMoney(f.amount)} coinflip and refund it?`, "Cancel it", "Keep");
                if (yes && requireAdmin(player)) {
                    const r = cancelFlip(player, f.id, true);
                    if (!r.ok) err(player, r.error);
                    else ok(player, "Coinflip cancelled and refunded.");
                }
                return again();
            },
        })),
        back,
    });
}

async function tradeSettings(player, back) {
    const c = mcfg();
    const res = await modal(player, {
        title: "Trade settings",
        fields: [
            { key: "on", type: "toggle", label: "Trading on", value: c.tradeEnabled },
            { key: "cooldown", type: "text", label: "Seconds between trade requests from one player", value: String(c.tradeCooldown) },
            { key: "request", type: "text", label: "A request expires after (seconds)", value: String(c.tradeRequestSeconds) },
            { key: "idle", type: "text", label: "An idle trade is cancelled after (minutes)", value: String(c.tradeIdleMinutes) },
        ],
        submit: "Save",
    });
    if (!res) return back();
    const cooldown = num(player, "Cooldown", res.cooldown, 0, 3600);
    const request = num(player, "Request expiry", res.request, 10, 3600);
    const idle = num(player, "Idle timeout", res.idle, 1, 120);
    if ([cooldown, request, idle].some((v) => v === undefined)) return back();
    if (!requireAdmin(player)) return undefined;
    setMcfg("tradeEnabled", !!res.on);
    setMcfg("tradeCooldown", cooldown);
    setMcfg("tradeRequestSeconds", request);
    setMcfg("tradeIdleMinutes", idle);
    ok(player, "Trade settings saved.");
    return back();
}

function openStats(player, back) {
    const st = marketStats();
    const cf = coinflipStats();
    const boxes = allBoxes();
    const owedMoney = boxes.reduce((s, b) => s + (b.money || 0), 0);
    const owedItems = boxes.reduce((s, b) => s + b.items.length, 0);
    return menu(player, {
        title: "§lMarket stats",
        body: [
            "§6Auction house",
            `§7Active listings: §f${st.active}§7 (auctions §f${st.auctions}§7) from §f${st.sellers}§7 sellers`,
            `§7Ever listed: §f${commas(st.listed)}§7   Sold: §f${commas(st.sold)}§7   Expired: §f${commas(st.expired)}`,
            `§7Cancelled: §f${commas(st.cancelled)}§7   Removed by admins: §f${commas(st.removed)}`,
            `§7Volume: §a${fmtMoney(st.volume)}§7   Commission: §a${fmtMoney(st.commission)}§7   Fees: §a${fmtMoney(st.fees)}`,
            `§7Bids held right now: §a${fmtMoney(st.escrow)}`,
            "",
            "§6Collection boxes",
            `§7Owed to players: §a${fmtMoney(owedMoney)}§7 and §f${commas(owedItems)}§7 item stack(s) in §f${boxes.length}§7 box(es)`,
            "",
            "§6Coinflip",
            `§7Open: §f${cf.open}§7   Played: §f${commas(cf.played ?? 0)}§7   Volume: §a${fmtMoney(cf.volume ?? 0)}§7   Tax: §a${fmtMoney(cf.tax ?? 0)}`,
            "",
            "§6Trade",
            `§7Completed trades: §f${commas(st.trades ?? 0)}`,
        ].join("\n"),
        buttons: [],
        back,
    });
}
