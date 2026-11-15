// social/referrals.js - referral rewards: a new player says who invited them, the staff check it,
// and the inviter is paid. The rules live here; referrals_menu.js only calls these functions, so a
// command, a menu and a test all go through exactly the same checks.
//
//   claim (the new member: /invitedby or the menu) -> PENDING -> staff approve (paid) | deny (both told)
//   staff "reward manually" (evidence sent outside the game) -> paid at once, same rules
//
// Everything that pays is where players will try alts, so:
//   - a member may claim ONCE, and only within `windowHours` of first joining (the staff module's
//     known-players register says when that was);
//   - a member is REFERRED once, whoever approves it and however (data.done) - no double pay;
//   - never themselves, never an account whose name differs from theirs only by digits/symbols,
//     never someone who first joined after them, never anyone in a loop (their own inviter, or that
//     inviter's inviter...);
//   - excluded players are never paid: not at approval, and not at delivery either (an exclusion
//     added after an approval still stops an offline payout);
//   - approval needs the member to have played `minMinutes` (stops fresh alts), and a staff member
//     cannot approve a referral they are part of;
//   - the rewards are copied at approval, and an offline inviter gets them on their next join.
import { world } from "@minecraft/server";
import { Store } from "../core/db.js";
import { every } from "../core/events.js";
import { withMoneyReason } from "../core/money.js";
import { isAdmin } from "../core/perm.js";
import { describeRewards } from "../core/rewards.js";
import { addStat, getStat } from "../core/stats.js";
import { info, ok } from "../core/ui.js";
import { duration } from "../core/util.js";
import { payRewards } from "../quests/pay.js";
import { isStaff, notifyStaff, onlineById } from "../staff/config.js";
import { addLog } from "../staff/logs.js";
import { getKnown, resolveName } from "../staff/players.js";

export const REFERRAL_DEFAULTS = {
    enabled: true,
    windowHours: 48, // how long after first joining a new player may say who invited them
    minMinutes: 30, // how long the new member must have played before it can be approved
    rewards: [{ type: "money", amount: 25000 }],
};
export const REFERRAL_LIMITS = { windowHours: [1, 720], minMinutes: [0, 10080] };
const HOUR_MS = 3600000;
const MAX_PENDING = 200; // one per new player at most, but a flood of alts must not grow it forever
const MAX_HISTORY = 300;
const MAX_NOTES = 10;

const cfgStore = new Store("social_referral_cfg", () => ({}));
const store = new Store("social_referrals", () => ({}));

export function referralSettings() {
    return { ...REFERRAL_DEFAULTS, ...cfgStore.data };
}

export function setReferralSettings(patch) {
    for (const k of Object.keys(REFERRAL_DEFAULTS)) if (k in patch) cfgStore.data[k] = patch[k];
    cfgStore.save();
}

function data() {
    const d = store.data;
    d.next ??= 1;
    d.pending ??= []; // [{ id, m, mn, i, in, at, mpt, ipt, tog }] m/i = member/inviter id, n = name
    d.claimed ??= {}; // memberId -> ms: has used their one claim
    d.done ??= {}; // memberId -> { i, in, mn, at, by, how }: has been referred (paid for)
    d.counts ??= {}; // inviterId -> { n, c }: approved referrals
    d.excluded ??= {}; // playerId -> { n, by, at }
    d.owed ??= {}; // inviterId -> [{ r: rewards, mn, at }]: approved while they were offline
    d.notes ??= {}; // playerId -> [text]: told on their next join
    d.history ??= []; // [{ t, k, mn, in, by, x }] oldest first
    return d;
}

const fail = (error) => ({ ok: false, error });
const plain = (text) => String(text ?? "").replace(/§./g, "");
const copy = (v) => JSON.parse(JSON.stringify(v ?? []));
// "Steve", "steve_2" and "Steve 99" are the same person as far as a referral is concerned.
const stem = (name) => String(name ?? "").toLowerCase().replace(/[^a-z]/g, "");

function addHistory(k, e, by, x) {
    const d = data();
    d.history.push({ t: Date.now(), k, mn: e.mn, in: e.in, by: by ?? "", x: x ? String(x).slice(0, 80) : "" });
    if (d.history.length > MAX_HISTORY) d.history.splice(0, d.history.length - MAX_HISTORY);
    store.save();
}

// Tell a player now, or on their next join.
function tell(id, text) {
    const p = onlineById(id);
    if (p) return info(p, text);
    const d = data();
    const list = (d.notes[id] ??= []);
    list.push(text);
    if (list.length > MAX_NOTES) list.splice(0, list.length - MAX_NOTES);
    store.save();
}

// --- lookups -------------------------------------------------------------------------------------

// Seconds played: live for someone online, the known-players register (refreshed every few minutes
// and at every join) for someone offline - which can only ever under-count.
export function playtimeOf(id) {
    const p = onlineById(id);
    return p ? getStat(p, "playtime") : (getKnown(id)?.pt ?? 0);
}

export const isExcluded = (id) => !!data().excluded[id];
export const pendingList = () => [...data().pending];
export const getPending = (id) => data().pending.find((e) => e.id === id);
export const countFor = (id) => data().counts[id]?.c ?? 0;
export const approvedCount = () => Object.keys(data().done).length;
export const historyList = () => [...data().history].reverse();
export const listExcluded = () => Object.entries(data().excluded).map(([id, x]) => ({ id, ...x }));

/**
 * /reset (social/reset.js): the player's own referral record as an inviter - their approved count,
 * rewards approved while they were offline and not yet delivered, notes waiting for their join, and
 * pending claims that name THEM as the inviter (closed, so a later approval can never pay the reset
 * player for an invite made before the reset; the member is told, and keeps their used claim, as
 * after a denial). Kept: who invited THEM (claimed / done / their own pending claim) - that record
 * stops anyone being paid twice for the same account and belongs to their inviter as much as to
 * them - plus exclusions (staff decisions) and the history log. Rewards already paid are never touched.
 */
export function forgetReferralRecord(playerId) {
    const d = data();
    const naming = d.pending.filter((e) => e.i === playerId);
    const had = !!(d.counts[playerId] || d.owed[playerId] || d.notes[playerId] || naming.length);
    delete d.counts[playerId];
    delete d.owed[playerId];
    delete d.notes[playerId];
    for (const e of naming) {
        d.pending.splice(d.pending.indexOf(e), 1);
        addHistory("closed", e, "Server", "inviter was reset");
        tell(e.m, `Your referral naming ${e.in} was closed: an admin reset ${e.in}'s progress.`);
    }
    if (had) store.save();
    return had;
}

export function topInviters(count = 30) {
    return Object.entries(data().counts)
        .map(([id, r]) => ({ id, name: r.n, count: r.c }))
        .sort((a, b) => b.count - a.count)
        .slice(0, count);
}

// Who (if anyone) is recorded - approved or still pending - as having invited `id`.
function inviterOf(id) {
    const d = data();
    return d.done[id]?.i ?? d.pending.find((e) => e.m === id)?.i;
}

function makesLoop(memberId, inviterId) {
    const seen = new Set();
    for (let cur = inviterId; cur && !seen.has(cur); cur = inviterOf(cur)) {
        if (cur === memberId) return true;
        seen.add(cur);
    }
    return false;
}

// Where a member stands: { state: "pending" | "approved" | "denied", in } or undefined.
export function memberStatus(id) {
    const d = data();
    if (d.done[id]) return { state: "approved", in: d.done[id].in };
    const p = d.pending.find((e) => e.m === id);
    if (p) return { state: "pending", in: p.in };
    return d.claimed[id] ? { state: "denied" } : undefined;
}

// Can this player still say who invited them? { can: true, left: ms } or { can: false, error }.
export function claimStatus(player) {
    const s = referralSettings();
    const d = data();
    if (!s.enabled) return { can: false, error: "Referral rewards are switched off on this server." };
    if (d.done[player.id]) return { can: false, error: "You have already been counted as someone's referral." };
    if (d.claimed[player.id]) return { can: false, error: "You have already said who invited you - that can only be done once." };
    const row = getKnown(player.id);
    if (!row) return { can: false, error: "The server has no record of your first join yet - try again in a minute." };
    const late = { can: false, error: `That can only be done within ${s.windowHours} hours of first joining this server.` };
    // The register only knows joins since the staff module was installed. A player with more joins
    // on their own stats than the register has seen was here before it: not a new player.
    if (getStat(player, "joins") > (row.joins ?? 0) + 1) return late;
    const left = row.first + s.windowHours * HOUR_MS - Date.now();
    return left > 0 ? { can: true, left } : late;
}

// Rules shared by every path. undefined = fine, else the reason (third person, shown to staff too).
function pairError(mId, mName, iId, iName) {
    const d = data();
    if (mId === iId) return "Nobody can be their own referral.";
    const a = stem(mName);
    if (a.length >= 3 && a === stem(iName)) return `"${iName}" and "${mName}" look like accounts of the same person, so that cannot count. Ask the staff if that is wrong.`;
    if (d.excluded[iId]) return `${iName} cannot receive referral rewards.`;
    if (d.done[mId]) return `${d.done[mId].mn} was already counted as ${d.done[mId].in}'s referral - a new member only counts once.`;
    if (makesLoop(mId, iId)) return `${iName} was invited by ${mName} - a referral cannot go back the other way.`;
    return undefined;
}

// Everything that has to hold at the moment a staff member pays out.
function reviewError(staff, mId, mName, iId, iName) {
    const s = referralSettings();
    if (!s.enabled) return "Referral rewards are switched off - an admin can turn them on under Settings.";
    if (staff && !isStaff(staff)) return "Only staff can approve referrals.";
    if (staff && (staff.id === iId || staff.id === mId)) return "Another staff member has to approve a referral you are part of.";
    const why = pairError(mId, mName, iId, iName);
    if (why) return why;
    const need = Math.max(0, Math.floor(s.minMinutes * 60));
    const played = playtimeOf(mId);
    if (played < need) return `${mName} has played ${duration(played)} so far - they need ${duration(need)} before this can be approved.`;
    return undefined;
}

// Things a reviewer should look at twice (none of them blocks on its own).
export function warningsFor(e) {
    const s = referralSettings();
    const out = [];
    if (!e.tog) out.push("They have not been online at the same time since the claim.");
    const mf = getKnown(e.m)?.first;
    const inf = getKnown(e.i)?.first;
    if (mf && inf && mf - inf < 7 * 24 * HOUR_MS) out.push(`${e.in} is new too: first joined only ${duration((mf - inf) / 1000)} before ${e.mn}.`);
    if (isExcluded(e.i)) out.push(`${e.in} is on the exclusion list - approving is refused.`);
    if (playtimeOf(e.m) < s.minMinutes * 60) out.push(`${e.mn} has not played ${duration(s.minMinutes * 60)} yet - approving is refused until then.`);
    return out;
}

// --- the new member's claim ------------------------------------------------------------------------

// target: a typed name, or { id, name } picked from a list.
export function claimInviter(member, target) {
    const st = claimStatus(member);
    if (!st.can) return fail(st.error);
    const typed = typeof target === "string" ? target.trim() : "";
    const t = typeof target === "string" ? (typed ? resolveName(typed) : undefined) : target;
    if (!t?.id) return fail(typed ? `Nobody called "${typed}" has played here. Check the spelling, or use /invitedby on its own to pick from a list.` : "Say who invited you.");
    const inv = getKnown(t.id);
    const name = inv?.n ?? t.name;
    const why = pairError(member.id, member.name, t.id, name);
    if (why) return fail(why);
    if (!inv) return fail(`The server has no join record for ${name} yet - try again in a minute.`);
    if (inv.first > (getKnown(member.id)?.first ?? 0)) return fail(`${name} first joined after you did, so they cannot have invited you.`);
    const d = data();
    if (d.pending.length >= MAX_PENDING) return fail("The referral queue is full right now - please tell a staff member.");
    const entry = {
        id: d.next++,
        m: member.id,
        mn: member.name,
        i: t.id,
        in: name,
        at: Date.now(),
        mpt: playtimeOf(member.id),
        ipt: playtimeOf(t.id),
        tog: !!onlineById(t.id),
    };
    d.pending.push(entry);
    d.claimed[member.id] = entry.at;
    addHistory("claim", entry, member.name);
    notifyStaff(`§f${member.name}§7 says §f${name}§7 invited them. §8/referrals to review it.`);
    const inviter = onlineById(t.id);
    if (inviter) info(inviter, `${member.name} says you invited them. Once a staff member has checked it, you get your referral reward.`);
    return { ok: true, entry };
}

// --- staff ---------------------------------------------------------------------------------------

function deliver(player, entry) {
    if (isExcluded(player.id)) {
        addHistory("dropped", { mn: entry.mn, in: player.name }, "Server", "excluded before delivery");
        addLog("mod", "Server", `referral reward for ${player.name} (inviting ${entry.mn}) dropped: excluded`);
        return false;
    }
    withMoneyReason("referral", () => payRewards(player, entry.r));
    addStat(player, "referrals", 1);
    ok(player, `Referral reward for inviting ${entry.mn}: ${describeRewards(entry.r)}`);
    return true;
}

// Record an approved referral and pay it (or owe it). Returns true when the inviter was paid now.
function complete(staff, e, how) {
    const d = data();
    const by = staff?.name ?? "Server";
    const rewards = copy(referralSettings().rewards);
    d.done[e.m] = { i: e.i, in: e.in, mn: e.mn, at: Date.now(), by, how };
    d.claimed[e.m] ??= Date.now(); // a member rewarded by hand cannot claim afterwards either
    const c = (d.counts[e.i] ??= { n: e.in, c: 0 });
    c.n = e.in;
    c.c++;
    addHistory(how, e, by);
    addLog("mod", by, `${how === "manual" ? "rewarded" : "approved"} referral: ${e.in} invited ${e.mn} (${plain(describeRewards(rewards))})`);
    const inviter = onlineById(e.i);
    let paidNow = false;
    if (inviter) paidNow = deliver(inviter, { r: rewards, mn: e.mn });
    else (d.owed[e.i] ??= []).push({ r: rewards, mn: e.mn, at: Date.now() });
    store.save();
    tell(e.m, `Your referral was approved - ${e.in} gets a reward for inviting you. Thanks for telling us!`);
    return paidNow;
}

export function approveReferral(staff, id) {
    const d = data();
    const e = d.pending.find((x) => x.id === id);
    if (!e) return fail("That referral is no longer pending - somebody may have dealt with it already.");
    const why = reviewError(staff, e.m, e.mn, e.i, e.in);
    if (why) return fail(why);
    d.pending.splice(d.pending.indexOf(e), 1);
    return { ok: true, entry: e, paidNow: complete(staff, e, "approved") };
}

export function denyReferral(staff, id, reason) {
    if (staff && !isStaff(staff)) return fail("Only staff can deny referrals.");
    const d = data();
    const e = d.pending.find((x) => x.id === id);
    if (!e) return fail("That referral is no longer pending - somebody may have dealt with it already.");
    const r = plain(reason).replace(/\s+/g, " ").trim().slice(0, 80) || "no reason given";
    const by = staff?.name ?? "Server";
    d.pending.splice(d.pending.indexOf(e), 1);
    addHistory("denied", e, by, r);
    addLog("mod", by, `denied referral: ${e.in} invited ${e.mn} - ${r}`);
    tell(e.m, `Your referral (${e.in} invited you) was not approved: ${r}`);
    tell(e.i, `${e.mn}'s referral naming you was not approved: ${r}`);
    return { ok: true, entry: e };
}

// For the confirm screen and manualReferral: { ok, member: { id, name }, inviter: { id, name } }.
export function checkManual(staff, inviterId, memberName) {
    const inv = getKnown(inviterId);
    if (!inv) return fail("That inviter is not in the known-players list.");
    const typed = String(memberName ?? "").trim();
    if (!typed) return fail("Type the new member's name.");
    const m = resolveName(typed);
    if (!m.id) return fail(`Nobody called "${typed}" has joined this world - the new member has to join first.`);
    const why = reviewError(staff, m.id, m.name, inviterId, inv.n);
    if (why) return fail(why);
    return { ok: true, member: { id: m.id, name: m.name }, inviter: { id: inviterId, name: inv.n } };
}

// Evidence arrived outside the game (Discord, screenshots): record and pay it straight away.
export function manualReferral(staff, inviterId, memberName) {
    const c = checkManual(staff, inviterId, memberName);
    if (!c.ok) return c;
    const d = data();
    const e = { m: c.member.id, mn: c.member.name, i: c.inviter.id, in: c.inviter.name };
    const old = d.pending.findIndex((x) => x.m === e.m);
    if (old >= 0) addHistory("closed", d.pending.splice(old, 1)[0], staff?.name, "rewarded by hand instead");
    return { ok: true, entry: e, paidNow: complete(staff, e, "manual") };
}

export function excludePlayer(staff, id, name) {
    if (staff && !isStaff(staff)) return fail("Only staff can change the exclusion list.");
    const d = data();
    if (d.excluded[id]) return fail(`${name} is already excluded.`);
    const by = staff?.name ?? "Server";
    d.excluded[id] = { n: String(name), by, at: Date.now() };
    addHistory("excluded", { mn: "", in: name }, by);
    addLog("mod", by, `excluded ${name} from referral rewards`);
    return { ok: true };
}

// Admins only: otherwise a moderator could take themselves back off the list.
export function unexcludePlayer(staff, id) {
    if (staff && !isAdmin(staff)) return fail("Only an admin can take someone off the exclusion list.");
    const d = data();
    const x = d.excluded[id];
    if (!x) return fail("That player is not excluded.");
    delete d.excluded[id];
    const by = staff?.name ?? "Server";
    addHistory("unexcluded", { mn: "", in: x.n }, by);
    addLog("mod", by, `took ${x.n} off the referral exclusion list`);
    return { ok: true };
}

// --- delivery ------------------------------------------------------------------------------------

// Owed rewards and notes for whoever is online, plus the "online together" flag of pending claims.
// Every five seconds rather than on the spawn event, so a join during a script reload is not missed.
function sweep() {
    const d = data();
    const owed = Object.keys(d.owed);
    const notes = Object.keys(d.notes);
    if (!owed.length && !notes.length && !d.pending.length) return;
    const online = new Map(world.getAllPlayers().map((p) => [p.id, p]));
    for (const id of owed) {
        const p = online.get(id);
        if (!p) continue;
        const list = d.owed[id];
        delete d.owed[id]; // taken off BEFORE paying: a second sweep can never pay it again
        store.save();
        for (const entry of list) deliver(p, entry);
    }
    for (const id of notes) {
        const p = online.get(id);
        if (!p) continue;
        const list = d.notes[id];
        delete d.notes[id];
        store.save();
        for (const text of list) info(p, text);
    }
    for (const e of d.pending) {
        if (e.tog || !online.has(e.m) || !online.has(e.i)) continue;
        e.tog = true;
        store.save();
    }
}

export function initReferrals() {
    every(100, "social.referrals", sweep);
}

export function referralHud(player) {
    return { referrals: getStat(player, "referrals") };
}
