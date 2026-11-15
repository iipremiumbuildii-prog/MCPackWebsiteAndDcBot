// perks/config.js — shared enable/allowed-ranks/cooldown (and optional cost) plumbing for the six
// simple perks (/feed /repair /smelt /near /back /rtp). (Backpacks, graves and launchpads were
// removed; see retired.js.)
import { getPlayerData, setPlayerData, Store } from "../core/db.js";
import { getRank } from "../eco/ranks.js";
import { duration, parseAmount } from "../core/util.js";
import { err, modal, ok } from "../core/ui.js";

// `cost` = this perk also has an admin-set money cost (repair, smelt). Order here is menu order.
export const PERK_META = [
    { id: "feed", label: "Feed", cost: false, defaultEnabled: true, defaultCooldown: 0 },
    // Not free and not unlimited: the Perk Shop sells Unbreakable Tools, and a free instant /repair
    // would make that perk worthless. Admins can still set both to 0.
    { id: "repair", label: "Repair", cost: true, defaultEnabled: true, defaultCooldown: 600, defaultCost: 2500 },
    { id: "smelt", label: "Smelt", cost: true, defaultEnabled: true, defaultCooldown: 0 },
    { id: "near", label: "Near", cost: false, defaultEnabled: true, defaultCooldown: 0 },
    { id: "back", label: "Back", cost: false, defaultEnabled: true, defaultCooldown: 0 },
    // Void worlds only make sense to random-teleport across once an admin has looked at the radius,
    // so this one starts off unlike the other five. radius/maxAttempts are its own extra fields,
    // edited by perks/teleport.js's dedicated openRtpAdmin() rather than the generic editPerk().
    { id: "rtp", label: "Random Teleport", cost: false, defaultEnabled: false, defaultCooldown: 60, extra: { radius: 500, maxAttempts: 20 } },
];

function metaOf(id) {
    return PERK_META.find((m) => m.id === id);
}

function defaultsFor(id) {
    const m = metaOf(id);
    return { enabled: m?.defaultEnabled ?? true, ranks: [], cooldown: m?.defaultCooldown ?? 0, cost: m?.defaultCost ?? 0, ...(m?.extra ?? {}) };
}

const store = new Store("perks", () => ({}));

export function perkConfig(id) {
    return (store.data[id] ??= defaultsFor(id));
}

export function setPerkConfig(id, patch) {
    Object.assign(perkConfig(id), patch);
    store.save();
}

// { ok: true } or { ok: false, error }. Checked once at the top of every perk command/button.
export function perkAllowed(player, id) {
    const cfg = perkConfig(id);
    if (!cfg.enabled) return { ok: false, error: "That perk is turned off." };
    if (cfg.ranks.length && !cfg.ranks.includes(getRank(player).id)) {
        return { ok: false, error: "Your rank cannot use that perk." };
    }
    return { ok: true };
}

// Same shape as world/kits.js's cooldownRemaining/canClaim - Date.now()-based so it survives a
// relog (a session-only, system.currentTick-based map would forget it the moment the player left).
export function perkCooldownRemaining(player, id) {
    const until = getPlayerData(player, `perkcd_${id}`, 0);
    return Math.max(0, Math.ceil((until - Date.now()) / 1000));
}

export function startPerkCooldown(player, id) {
    const cfg = perkConfig(id);
    if (cfg.cooldown > 0) setPlayerData(player, `perkcd_${id}`, Date.now() + cfg.cooldown * 1000);
}

// The one gate every perk command/button calls before doing anything else.
export function checkPerk(player, id) {
    const allowed = perkAllowed(player, id);
    if (!allowed.ok) return allowed;
    const remain = perkCooldownRemaining(player, id);
    if (remain > 0) return { ok: false, error: `On cooldown for ${duration(remain)}.` };
    return { ok: true };
}

// ---------------------------------------------------------------------------------------------
// Admin editor - one screen per perk, reused by perks/index.js's "Perks" admin section.
// ---------------------------------------------------------------------------------------------

export async function editPerk(player, id, back) {
    const meta = metaOf(id);
    const cfg = perkConfig(id);
    const fields = [
        { key: "enabled", type: "toggle", label: "Enabled", value: cfg.enabled },
        { key: "ranks", type: "text", label: "Allowed rank ids, comma separated (blank = everyone)", value: cfg.ranks.join(", ") },
        { key: "cooldown", type: "text", label: "Cooldown seconds (0 = none)", value: String(cfg.cooldown) },
    ];
    if (meta?.cost) fields.push({ key: "cost", type: "text", label: "Cost (0 = free)", value: String(cfg.cost ?? 0) });
    const res = await modal(player, { title: meta?.label ?? id, fields });
    if (!res) return back();
    const cooldown = parseAmount(res.cooldown);
    const cost = meta?.cost ? parseAmount(res.cost) : cfg.cost ?? 0;
    if (!Number.isFinite(cooldown) || cooldown < 0) return err(player, "Cooldown must be a number.");
    if (!Number.isFinite(cost) || cost < 0) return err(player, "Cost must be a number.");
    setPerkConfig(id, {
        enabled: !!res.enabled,
        ranks: res.ranks.split(",").map((r) => r.trim()).filter(Boolean),
        cooldown,
        cost,
    });
    ok(player, `${meta?.label ?? id} settings saved.`);
    return back();
}
