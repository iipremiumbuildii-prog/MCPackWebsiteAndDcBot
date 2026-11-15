// discord/donor_presets.js - installing the donation presets (donor_presets_data.js): the Donator I/II/III
// chat ranks, their weekly kits and the store packages (three tiers + one per paid class) the Discord
// bot sells by id. The admin's one-tap "Add Donation Presets" (Admin > Server & Setup > Discord Link >
// Packages) and a one-time auto-install on every world, the same way the preset crates and kits install.
//
// Never overwrites and never duplicates: a rank is skipped when a rank already answers to its tag or
// name, a kit when a kit has its name, a package when a package has its id or name (any case, colours
// ignored). The auto-install runs once per world (DONOR_PRESET_FLAG, a world dynamic property), set
// whether or not anything was installed, so an admin who deletes a preset never gets it pushed back.
// It waits AUTO_DELAY_TICKS after the module starts, after the preset crates and kits (an upgrade of a
// world that had them runs at once, before the bridge hands over anything queued).
//
// Ranks go in first: a kit and a package name the rank they need. Where an admin's own rank already
// has a preset's name, the kit and package use that rank's tag, so they still work together.
//
// VERSIONS: a world remembers the presets version it was brought to (DONOR_PRESET_VERSION_KEY; a world
// with only the auto-install flag got v2). The first start with newer presets, once:
//   - a world that never had them installs them as above (after the upgrade below, which also runs);
//   - a world that had them upgrades each preset package that is STILL EXACTLY an older version's
//     (DONOR_PACKAGES_V2, compared the way packages.js stored it). One an admin edited is left alone:
//     Add Donation Presets then lists it and offers "Update to v3". A deleted one stays deleted;
//   - every paid class with no price yet gets CLASS_PRICE on its class page (classes/prices.js).
import { system, world } from "@minecraft/server";
import { seedPrices } from "../classes/prices.js";
import { safe } from "../core/events.js";
import { requireAdmin } from "../core/perm.js";
import { confirm, err, ok } from "../core/ui.js";
import { duration } from "../core/util.js";
import { findChatRank, rankDisplay, seedChatRank } from "../social/chatranks.js";
import { addLog } from "../staff/logs.js";
import { getKit, listKits, saveKit } from "../world/kits.js";
import { captureOf } from "../world/kits_presets.js";
import {
    CLASS_PRICE,
    DONOR_KITS,
    DONOR_PACKAGES,
    DONOR_PACKAGES_V2,
    DONOR_PRESET_FLAG,
    DONOR_PRESET_VERSION,
    DONOR_PRESET_VERSION_KEY,
    DONOR_RANKS,
    donorCopy,
} from "./donor_presets_data.js";
import { getPackage, installPackages, listPackages, PACKAGE_ABOUT_MAX, updatePackage } from "./packages.js";
import { cap, plain as clean } from "./protocol.js";

export const AUTO_DELAY_TICKS = 220;
export const DONOR_PRESET_BUTTON = "§bAdd Donation Presets";
const V = `v${DONOR_PRESET_VERSION}`;

const plain = (text) =>
    String(text ?? "")
        .replace(/§./g, "")
        .trim()
        .toLowerCase();

const rankTaken = (r) => !!(findChatRank(r.id) ?? findChatRank(r.name));
const kitTaken = (k) => !!getKit(k.name) || listKits().some((x) => plain(x.name) === plain(k.name));
const packageTaken = (p) => !!getPackage(p.id) || listPackages().some((x) => plain(x.name) === plain(p.name));

/** The tag the world uses for a preset rank: its own, or that of an admin's rank with the same name. */
function rankTag(id) {
    const preset = DONOR_RANKS.find((r) => r.id === id);
    return findChatRank(id)?.id ?? (preset && findChatRank(preset.name)?.id) ?? id;
}

/** { ranks, kits, packages }: the presets this world does not have yet. */
export function missingDonorPresets() {
    return {
        ranks: DONOR_RANKS.filter((r) => !rankTaken(r)),
        kits: DONOR_KITS.filter((k) => !kitTaken(k)),
        packages: DONOR_PACKAGES.filter((p) => !packageTaken(p)),
    };
}

/** Install everything missing. Returns { ranks: [ids], kits: [ids], packages: [ids] } added. */
export function installDonorPresets() {
    const added = { ranks: [], kits: [], packages: [] };
    for (const r of DONOR_RANKS) if (!rankTaken(r) && seedChatRank(r)) added.ranks.push(r.id);
    for (const k of DONOR_KITS) {
        const capture = kitTaken(k) ? undefined : captureOf(donorCopy(k));
        if (!capture) continue;
        saveKit(k.name, capture, { cost: k.cost, cooldown: k.cooldown, oneTime: false, chatRanks: k.chatRanks.map(rankTag) });
        added.kits.push(k.id);
    }
    const packages = donorCopy(DONOR_PACKAGES.filter((p) => !packageTaken(p)));
    for (const p of packages) p.ranks = p.ranks.map(rankTag);
    added.packages = installPackages(packages).added;
    return added;
}

const countOf = (set) => set.ranks.length + set.kits.length + set.packages.length;

// --- versions -------------------------------------------------------------------------------------

/** Keys sorted at every level: two packages compare by what is in them, not by key order. */
function canon(v) {
    if (Array.isArray(v)) return `[${v.map(canon).join(",")}]`;
    if (v && typeof v === "object") {
        const keys = Object.keys(v).sort();
        return `{${keys.map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(",")}}`;
    }
    return JSON.stringify(v ?? null);
}

/** A package's content (name, about, rewards, ranks) as one comparable string. */
const fingerprint = (p) => canon({ name: p.name, about: p.about, rewards: p.rewards ?? [], ranks: [...new Set(p.ranks ?? [])].sort() });

/** A preset as packages.js keeps it in this world (installPackages): text cleaned and cut, rank tags. */
function storedForm(def) {
    return {
        name: clean(def.name),
        about: cap(clean(def.about ?? ""), PACKAGE_ABOUT_MAX),
        rewards: donorCopy(def.rewards ?? []),
        ranks: [...new Set((def.ranks ?? []).map(rankTag))],
    };
}

const isPreset = (pkg, def) => fingerprint(pkg) === fingerprint(storedForm(def));

/** The version this world's presets are at: 0 = never installed, 2 = the auto-install flag only. */
export function donorPresetsVersion() {
    const v = world.getDynamicProperty(DONOR_PRESET_VERSION_KEY);
    if (typeof v === "number" && Number.isFinite(v)) return v;
    return world.getDynamicProperty(DONOR_PRESET_FLAG) === true ? 2 : 0;
}

/** Preset packages this world has (same id) whose contents are not the current preset's. */
export function outdatedDonorPresets() {
    return DONOR_PACKAGES.filter((def) => {
        const pkg = getPackage(def.id);
        return pkg && !isPreset(pkg, def);
    });
}

/** Replace a package's contents with its current preset. -> { ok, error? } */
function putPreset(def) {
    const form = storedForm(def);
    return updatePackage(def.id, { name: form.name, about: form.about, rewards: form.rewards, ranks: form.ranks });
}

/**
 * Every preset package still exactly an older version's is brought to the current one; any other
 * outdated one (an admin edited it) is left alone. -> { upgraded: [ids], kept: [ids] }
 */
export function upgradeDonorPresets() {
    const out = { upgraded: [], kept: [] };
    for (const def of outdatedDonorPresets()) {
        const pkg = getPackage(def.id);
        const untouched = DONOR_PACKAGES_V2.some((old) => old.id === def.id && isPreset(pkg, old));
        if (untouched && putPreset(def).ok) out.upgraded.push(def.id);
        else out.kept.push(def.id);
    }
    return out;
}

/** Put the current preset back into these packages (Add Donation Presets > Update). -> { done, failed } */
export function updateDonorPresets(ids) {
    const out = { done: [], failed: [] };
    for (const def of outdatedDonorPresets().filter((d) => ids.includes(d.id))) {
        const r = putPreset(def);
        if (r.ok) out.done.push(def.id);
        else out.failed.push(`${def.name}: ${r.error}`);
    }
    return out;
}

/** The once-per-world auto-install / upgrade. True when it changed something just now. */
export function autoInstallDonorPresets() {
    const from = donorPresetsVersion();
    if (from >= DONOR_PRESET_VERSION) return false;
    world.setDynamicProperty(DONOR_PRESET_FLAG, true);
    world.setDynamicProperty(DONOR_PRESET_VERSION_KEY, DONOR_PRESET_VERSION);
    // upgrade first, on every world: v2 packages can be here without the flag (Add Donation Presets
    // pressed before the v2 auto-install ran), and the install below then skips them as taken
    const up = upgradeDonorPresets();
    const added = from > 0 ? 0 : countOf(installDonorPresets());
    const priced = seedPrices(CLASS_PRICE);
    if (up.upgraded.length || up.kept.length) {
        const kept = up.kept.length ? `; edited, left alone: ${up.kept.join(", ")}` : "";
        addLog("mod", "Donation presets", `v${from} to ${V}: updated ${up.upgraded.join(", ") || "none"}${kept}`);
    }
    return added + up.upgraded.length + priced.length > 0;
}

/**
 * Called from the discord module's init(). A world that had the presets is brought up to date at once:
 * commands the bot queued while the server was down (give.package, code.create) arrive in the first
 * seconds and snapshot the package, so they must see the new version. A fresh world waits as before.
 */
export function scheduleDonorAutoInstall() {
    const from = donorPresetsVersion();
    if (from >= DONOR_PRESET_VERSION) return;
    const run = safe("discord.donorPresets", () => autoInstallDonorPresets());
    if (from > 0) run();
    else system.runTimeout(run, AUTO_DELAY_TICKS);
}

// --- the admin button -----------------------------------------------------------------------------

async function addMissing(player, missing) {
    const total = countOf(missing);
    const lines = [
        ...missing.ranks.map((r) => `§7- chat rank ${rankDisplay(r)}§7${r.nick ? ", may /nick" : ""}`),
        ...missing.kits.map((k) => `§7- kit §f${k.name}§7: free every ${duration(k.cooldown)} for ${k.chatRanks.join(" / ")} - ${k.about}`),
        ...missing.packages.map((p) => `§7- package §f${p.name}§7 (${p.id}): ${p.about}`),
    ];
    const sure = await confirm(
        player,
        "Add Donation Presets",
        `Add ${total} ready-made donation preset${total === 1 ? "" : "s"}?\n\n${lines.join("\n")}\n\n` +
            "§7The Discord store sells the packages by these ids. Nothing you already have is changed; " +
            "edit any rank, kit or package like any other afterwards. No crate keys and no money: only Perk Shop " +
            "passes, ender chest slots, weekly kits for the rank, and the paid-class unlocks.",
        "Add",
    );
    if (!sure) return true;
    if (!requireAdmin(player)) return false;
    const added = installDonorPresets();
    if (!countOf(added)) err(player, "Nothing was added - those presets appeared in the meantime.");
    else ok(player, `Added ${added.ranks.length} chat rank(s), ${added.kits.length} kit(s) and ${added.packages.length} package(s).`);
    return true;
}

async function offerUpdate(player, outdated) {
    const one = outdated.length === 1;
    const lines = outdated.map((p) => `§7- package §f${p.name}§7 (${p.id})`);
    const sure = await confirm(
        player,
        `Donation Presets ${V}`,
        `§7${one ? "This preset differs" : "These presets differ"} from ${V}. ${one ? "It was" : "They were"} edited in this world, ` +
            `so the automatic ${V} update left ${one ? "it" : "them"} alone:\n\n${lines.join("\n")}\n\n` +
            `§7Update to ${V} puts the ${V} name, description, rewards and ranks back (your edits are lost). ` +
            `The Discord store describes these ids with the ${V} contents.`,
        `Update to ${V}`,
    );
    if (!sure) return true;
    if (!requireAdmin(player)) return false;
    const r = updateDonorPresets(outdated.map((p) => p.id));
    if (r.done.length) {
        addLog("mod", player.name, `updated donation presets to ${V}: ${r.done.join(", ")}`);
        ok(player, `Updated to ${V}: ${r.done.join(", ")}.`);
    }
    if (r.failed.length) err(player, `Not updated: ${r.failed.join("; ")}`);
    if (!r.done.length && !r.failed.length) err(player, "Nothing to update - those presets changed in the meantime.");
    return true;
}

/**
 * Admin > Discord Link > Packages > Add Donation Presets: list what will be added, confirm, add; then
 * any preset that is not the current version (edited by an admin) with an offer to update it.
 */
export async function donorPresetsFlow(player, back) {
    const missing = missingDonorPresets();
    const outdated = outdatedDonorPresets();
    if (!countOf(missing) && !outdated.length) {
        ok(player, `Every donation preset is already here (same id or name) and at ${V}. Nothing was changed.`);
        return back();
    }
    if (countOf(missing) && !(await addMissing(player, missing))) return undefined;
    if (outdated.length && !(await offerUpdate(player, outdated))) return undefined;
    return back();
}
