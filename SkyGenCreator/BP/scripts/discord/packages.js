// discord/packages.js - named bundles admins put together in game (Admin > Server & Setup > Discord
// Link > Packages) for staff to hand out from Discord with /give package. A package is
//   { id, name, about, rewards: [core/rewards.js reward JSON], ranks: [chat rank ids] }
// so it holds everything the shared reward editor can add (items from the hand, money, crate keys, gen
// eggs, commands, perks...) plus chat ranks. The bot gets the list (id, name, about) for autocomplete
// whenever it changes and whenever the link pack (re)connects.
//
// A give.package snapshots the package when it arrives: an offline player later gets what was sent,
// even if an admin edits the package in between.
import { Store } from "../core/db.js";
import { describeReward, giveReward } from "../core/rewards.js";
import { buildItem } from "../world/kits.js";
import { findChatRank, listChatRanks, rankDisplay } from "../social/chatranks.js";
import { sendEvent } from "./bridge.js";
import { giveRankTo, giveStackKept } from "./give.js";
import { asciiJson } from "./frames.js";
import { cap, plain } from "./protocol.js";

export const MAX_PACKAGES = 50;
export const PACKAGE_NAME_MAX = 32;
export const PACKAGE_ABOUT_MAX = 100;
const ID_MAX = 24;

const store = new Store("discord_packages", () => ({ list: [] }));

function all() {
    return (store.data.list ??= []);
}

function copy(v) {
    return JSON.parse(JSON.stringify(v));
}

export function listPackages() {
    return all().map(copy);
}

export function getPackage(id) {
    const p = all().find((x) => x.id === id);
    return p ? copy(p) : undefined;
}

/** By id or name, any case, colour codes ignored. */
export function findPackage(text) {
    const low = plain(text).toLowerCase();
    const p = all().find((x) => x.id === low) ?? all().find((x) => plain(x.name).toLowerCase() === low);
    return p ? copy(p) : undefined;
}

function slug(name) {
    const base = plain(name)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, ID_MAX - 3) || "package";
    let id = base;
    for (let n = 2; all().some((p) => p.id === id); n++) id = `${base}_${n}`;
    return id;
}

/** -> { ok, error? } for a typed name; `except` = the id being renamed. */
export function checkName(name, except) {
    const clean = plain(name);
    if (!clean) return { ok: false, error: "Give the package a name." };
    if (clean.length > PACKAGE_NAME_MAX) return { ok: false, error: `A name is at most ${PACKAGE_NAME_MAX} characters.` };
    if (all().some((p) => p.id !== except && plain(p.name).toLowerCase() === clean.toLowerCase())) {
        return { ok: false, error: `There is already a package called "${clean}".` };
    }
    return { ok: true, value: clean };
}

export function createPackage(name, about) {
    if (all().length >= MAX_PACKAGES) return { ok: false, error: `There can be at most ${MAX_PACKAGES} packages.` };
    const n = checkName(name);
    if (!n.ok) return n;
    const pkg = { id: slug(n.value), name: n.value, about: cap(plain(about), PACKAGE_ABOUT_MAX), rewards: [], ranks: [] };
    all().push(pkg);
    changed();
    return { ok: true, pkg: copy(pkg) };
}

/**
 * Preset packages with their own fixed ids (discord/donor_presets.js: the ids the bot's store uses).
 * Never replaces or doubles one: a preset whose id or name is taken is skipped, and so is everything
 * past MAX_PACKAGES. Discord hears the new list once. -> { added: [ids], skipped: [{ id, error }] }
 */
export function installPackages(defs) {
    const added = [];
    const skipped = [];
    for (const def of defs ?? []) {
        const id = String(def?.id ?? "");
        const n = checkName(def?.name);
        let error;
        if (!/^[a-z0-9_]+$/.test(id) || id.length > ID_MAX) error = `"${id}" is not a package id`;
        else if (all().some((p) => p.id === id)) error = `there is already a package with the id "${id}"`;
        else if (!n.ok) error = n.error;
        else if (all().length >= MAX_PACKAGES) error = `there can be at most ${MAX_PACKAGES} packages`;
        if (error) {
            skipped.push({ id, error });
            continue;
        }
        const ranks = [...new Set((def.ranks ?? []).filter((r) => typeof r === "string"))];
        all().push({ id, name: n.value, about: cap(plain(def.about ?? ""), PACKAGE_ABOUT_MAX), rewards: copy(def.rewards ?? []), ranks });
        added.push(id);
    }
    if (added.length) changed();
    return { added, skipped };
}

export function updatePackage(id, patch) {
    const p = all().find((x) => x.id === id);
    if (!p) return { ok: false, error: "That package no longer exists." };
    if (patch.name !== undefined) {
        const n = checkName(patch.name, id);
        if (!n.ok) return n;
        p.name = n.value;
    }
    if (patch.about !== undefined) p.about = cap(plain(patch.about), PACKAGE_ABOUT_MAX);
    if (patch.rewards !== undefined) p.rewards = copy(patch.rewards);
    if (patch.ranks !== undefined) p.ranks = [...new Set(patch.ranks.filter((r) => typeof r === "string"))];
    changed();
    return { ok: true, pkg: copy(p) };
}

export function deletePackage(id) {
    const list = all();
    const i = list.findIndex((x) => x.id === id);
    if (i < 0) return false;
    list.splice(i, 1);
    changed();
    return true;
}

/** Lines for a screen or a chat message: every reward and rank in the package. */
export function packageLines(pkg) {
    const lines = (pkg.rewards ?? []).map(describeReward);
    for (const id of pkg.ranks ?? []) {
        const def = findChatRank(id);
        lines.push(def ? `${rankDisplay(def)} §7rank` : `§7(deleted rank "${id}")`);
    }
    return lines;
}

/** Chat ranks a package can hold: every defined rank. */
export function rankChoices() {
    return listChatRanks();
}

/** What a give.package carries along (parked commands keep this). */
export function snapshot(pkg) {
    return { id: pkg.id, name: pkg.name, rewards: copy(pkg.rewards ?? []), ranks: [...(pkg.ranks ?? [])] };
}

/**
 * Give a package snapshot to an online player -> { ok, what, given, failed: [text], dropped }. Item
 * rewards use the kept drop for a full inventory (dropped = how many items went to the ground);
 * everything else goes through core/rewards.js giveReward.
 */
export function givePackageTo(player, snap, by) {
    const failed = [];
    let given = 0;
    let dropped = 0;
    for (const r of snap.rewards ?? []) {
        let done = false;
        try {
            if (r?.type === "item") {
                const stack = buildItem(r.item ?? {});
                if (stack) {
                    dropped += giveStackKept(player, stack);
                    done = true;
                }
            } else done = giveReward(player, r);
        } catch {
            done = false;
        }
        if (done) given++;
        else failed.push(plain(describeReward(r)));
    }
    for (const id of snap.ranks ?? []) {
        const res = giveRankTo(player, id, by);
        if (res.ok) given++;
        else failed.push(`rank ${id}: ${res.detail}`);
    }
    return { ok: given > 0 || !failed.length, what: `the ${plain(snap.name)} package`, given, failed, dropped };
}

// --- telling the bot ------------------------------------------------------------------------------

const LIST_BUDGET = 15000; // characters of ASCII JSON: the event stays under the link pack's 16000

/**
 * The list the bot shows in /give package autocomplete, whole, in ONE event (the bot keeps the latest
 * list it got). Descriptions are shortened, then left out, if the list would not fit. Returns the count.
 */
export function announcePackages() {
    let list = [];
    for (const aboutMax of [PACKAGE_ABOUT_MAX, 40, 0]) {
        list = all().map((p) => ({ id: p.id, name: plain(p.name), about: aboutMax ? cap(plain(p.about ?? ""), aboutMax) : "" }));
        if (asciiJson(list).length <= LIST_BUDGET) break;
    }
    sendEvent("packages", { list });
    return list.length;
}

function changed() {
    store.save();
    announcePackages();
}
