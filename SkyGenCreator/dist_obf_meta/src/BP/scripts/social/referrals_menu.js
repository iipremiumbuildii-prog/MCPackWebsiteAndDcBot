// social/referrals_menu.js - the referral screens. Players: say who invited them, see their count.
// Staff: the pending queue (approve / deny), a manual reward, the exclusion list, history and
// per-inviter counts. Admins also get the rewards and settings. Every rule is in referrals.js; every
// staff button re-checks the role at the moment it is tapped (staffAct / adminAct).
import { world } from "@minecraft/server";
import { isAdmin, requireAdmin } from "../core/perm.js";
import { describeRewards } from "../core/rewards.js";
import { editRewards } from "../core/rewards_ui.js";
import { getStat } from "../core/stats.js";
import { confirm, err, menu, modal, ok } from "../core/ui.js";
import { duration } from "../core/util.js";
import { adminAct, ago, isStaff, onlineById, requireStaff, staffAct } from "../staff/config.js";
import { getKnown, searchKnown } from "../staff/players.js";
import * as R from "./referrals.js";

const ICON = "textures/items/paper";
export const DENY_REASONS = [
    "No evidence was sent",
    "It looks like an alt account",
    "They were already a player here",
    "The inviter asked not to be rewarded",
    "Other",
];

const seen = (id) => (onlineById(id) ? "§aonline" : `§8last seen ${getKnown(id) ? ago(getKnown(id).last) : "never"}`);

// ---------------------------------------------------------------------------------------------
// Players
// ---------------------------------------------------------------------------------------------

function statusLine(player) {
    const mine = R.memberStatus(player.id);
    if (mine?.state === "pending") return `§7You said §f${mine.in}§7 invited you - the staff will check it.`;
    if (mine?.state === "approved") return `§7You are counted as §f${mine.in}§7's referral.`;
    if (mine?.state === "denied") return "§7Your referral was not approved.";
    const st = R.claimStatus(player);
    return st.can ? `§eNew here? Say who invited you - you have ${duration(st.left / 1000)} left.` : "";
}

export function openReferrals(player, back) {
    const self = () => openReferrals(player, back);
    const s = R.referralSettings();
    const waiting = R.pendingList().filter((e) => e.i === player.id).length;
    const body = [
        s.enabled
            ? `§7Invite your friends! Within §f${s.windowHours}h§7 of first joining, a new player says who invited them ` +
              `(§f/invitedby <name>§7). Once the staff have checked it, the inviter gets ${describeRewards(s.rewards)}§7.`
            : "§7Referral rewards are switched off on this server.",
        `§7Your approved referrals: §f${getStat(player, "referrals")}${waiting ? `§7 (+${waiting} waiting for the staff)` : ""}`,
        statusLine(player),
    ].filter(Boolean);
    return menu(player, {
        title: "Referrals",
        body: body.join("\n\n"),
        buttons: [
            R.claimStatus(player).can && { text: "§lWho invited me?§r\n§8you can only answer once", icon: ICON, run: () => openInviterPicker(player, self) },
            isStaff(player) && { text: `§c§lStaff: referrals§r\n§8${R.pendingList().length} pending`, icon: "textures/ui/permissions_op_crown", run: staffAct(player, () => openStaffReferrals(player, self)) },
        ],
        back,
    });
}

// `home` is where the player ends up after the claim (the Referrals screen, or nothing from /invitedby).
export function openInviterPicker(player, home) {
    const st = R.claimStatus(player);
    if (!st.can) {
        err(player, st.error);
        return home?.();
    }
    const again = () => openInviterPicker(player, home);
    const others = world.getAllPlayers().filter((p) => p.id !== player.id).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 40);
    return menu(player, {
        title: "Who invited you?",
        body: "§7Pick the player who invited you, or search for them if they are offline.\n§eYou can only say this once.",
        buttons: [
            { text: "§lSearch by name...§r\n§8for offline players", icon: "textures/ui/magnifyingGlass", run: () => searchInviter(player, again, home) },
            ...others.map((p) => ({ text: `${p.name}\n§aonline`, run: () => confirmClaim(player, { id: p.id, name: p.name }, again, home) })),
        ],
        back: home,
    });
}

async function searchInviter(player, back, home) {
    const res = await modal(player, {
        title: "Who invited you?",
        fields: [{ key: "q", type: "text", label: "Their name, or part of it", placeholder: "Steve" }],
    });
    if (!res) return back();
    const rows = searchKnown(res.q).filter((r) => r.id !== player.id);
    if (!rows.length) {
        err(player, res.q ? `Nobody matching "${res.q}" has played here.` : "Type a name to search for.");
        return back();
    }
    return menu(player, {
        title: `Players: "${res.q}"`,
        body: "§7Tap the player who invited you.",
        buttons: rows.map((r) => ({ text: `${r.n}\n${seen(r.id)}`, run: () => confirmClaim(player, { id: r.id, name: r.n }, back, home) })),
        back,
    });
}

async function confirmClaim(player, target, back, home) {
    const body = `Say that §f${target.name}§r invited you?\n\n§7The staff check it before anyone is rewarded. You can only do this once.`;
    if (!(await confirm(player, "Who invited you?", body, "Yes, they did"))) return back();
    const r = R.claimInviter(player, target);
    if (!r.ok) {
        err(player, r.error);
        return back();
    }
    ok(player, `Thanks! You said ${r.entry.in} invited you - a staff member will check it.`);
    return home?.();
}

// ---------------------------------------------------------------------------------------------
// Staff
// ---------------------------------------------------------------------------------------------

export function openStaffReferrals(player, back) {
    if (!requireStaff(player)) return undefined;
    const self = () => openStaffReferrals(player, back);
    const act = (fn) => staffAct(player, fn);
    const s = R.referralSettings();
    const pending = R.pendingList().length;
    const excluded = R.listExcluded().length;
    const admin = isAdmin(player);
    const body = [
        `§7Referral rewards are ${s.enabled ? "§aon" : "§coff"}§7. The inviter gets: ${describeRewards(s.rewards)}`,
        `§7New players can claim within §f${s.windowHours}h§7 of first joining; approving needs §f${duration(s.minMinutes * 60)}§7 of their playtime.`,
        `§7Pending: §f${pending}§7   Approved so far: §f${R.approvedCount()}§7   Excluded: §f${excluded}`,
        admin && `§8Tip: to give an "Invite Crate", create it in Admin > Rewards & Events > Crates, then add its key under Rewards with "Add Crate key".`,
    ].filter(Boolean);
    return menu(player, {
        title: "§lReferrals",
        body: body.join("\n"),
        buttons: [
            { text: `§lPending queue§r §8(${pending})\n§8approve or deny`, icon: "textures/ui/book_edit_default", run: act(() => openQueue(player, self)) },
            { text: "§lReward manually§r\n§8proof given elsewhere", icon: ICON, run: act(() => manualFlow(player, self)) },
            { text: `§lExclusion list§r §8(${excluded})\n§8never get invite rewards`, icon: "textures/ui/hammer_l", run: act(() => openExclusions(player, self)) },
            { text: "§lHistory§r\n§8claims and decisions", icon: "textures/ui/timer", run: act(() => openHistory(player, self)) },
            { text: "§lTop inviters§r\n§8most approved invites", icon: "textures/items/paper", run: act(() => openCounts(player, self)) },
            admin && { text: "§lRewards§r\n§8money, keys, items", icon: "textures/items/cake", run: adminAct(player, () => openRewards(player, self)) },
            admin && { text: "§lSettings§r\n§8on/off and time limits", icon: "textures/ui/settings_glyph_color_2x", run: adminAct(player, () => settingsFlow(player, self)) },
        ],
        back,
    });
}

function openQueue(player, back) {
    const again = () => openQueue(player, back);
    const list = R.pendingList();
    return menu(player, {
        title: "Pending referrals",
        body: list.length ? "§7Oldest first. Tap one to check it, then approve or deny it." : "§7Nothing is waiting.",
        buttons: list.map((e) => ({
            text: `${e.mn} §8invited by§r ${e.in}\n§8${ago(e.at)} ago${R.warningsFor(e).length ? " §e(check)" : ""}`,
            run: staffAct(player, () => openReview(player, e.id, again)),
        })),
        back,
    });
}

function reviewBody(e) {
    const s = R.referralSettings();
    const need = s.minMinutes * 60;
    const mPt = R.playtimeOf(e.m);
    const first = (id) => (getKnown(id) ? ago(getKnown(id).first) : "unknown");
    return [
        `§7New member: §f${e.mn}§7 (${seen(e.m)}§7)`,
        `§7  first joined §f${first(e.m)}§7, played §f${duration(mPt)}§7 (${duration(e.mpt ?? 0)} at the claim) ${mPt >= need ? "§a(enough)" : `§c(needs ${duration(need)})`}`,
        `§7Says they were invited by: §f${e.in}§7 (${seen(e.i)}§7)`,
        `§7  first joined §f${first(e.i)}§7, played §f${duration(R.playtimeOf(e.i))}§7 (${duration(e.ipt ?? 0)} at the claim), approved referrals: §f${R.countFor(e.i)}`,
        `§7Claimed §f${ago(e.at)}§7. Online at the same time since: ${e.tog ? "§ayes" : "§cnot yet"}`,
        ...R.warningsFor(e).map((w) => `§e! ${w}`),
        "",
        `§7Approving gives §f${e.in}§7: ${describeRewards(s.rewards)}`,
        "§8Check the evidence (screenshots, Discord) before approving. Both players are told either way.",
    ].join("\n");
}

function openReview(player, id, back) {
    const e = R.getPending(id);
    if (!e) {
        err(player, "That referral is no longer pending.");
        return back();
    }
    return menu(player, {
        title: `Referral: ${e.mn}`,
        body: reviewBody(e),
        buttons: [
            { text: "§aApprove\n§8reward the inviter", run: staffAct(player, () => approveFlow(player, id, back)) },
            { text: "§cDeny...\n§8both are told why", run: staffAct(player, () => denyFlow(player, id, back)) },
        ],
        back,
    });
}

async function approveFlow(player, id, back) {
    const e = R.getPending(id);
    if (!e) return back();
    const body = `Give §f${e.in}§r the referral rewards for inviting §f${e.mn}§r?\n\n${describeRewards(R.referralSettings().rewards)}`;
    if (!(await confirm(player, "Approve referral", body, "Approve"))) return openReview(player, id, back);
    if (!requireStaff(player)) return undefined;
    const r = R.approveReferral(player, id);
    if (!r.ok) {
        err(player, r.error);
        return R.getPending(id) ? openReview(player, id, back) : back();
    }
    ok(player, `Approved: ${e.in} ${r.paidNow ? "has been given" : "gets on their next join"} the rewards for inviting ${e.mn}.`);
    return back();
}

async function denyFlow(player, id, back) {
    const e = R.getPending(id);
    if (!e) return back();
    const res = await modal(player, {
        title: `Deny: ${e.mn}`,
        fields: [
            { key: "preset", type: "dropdown", label: "Reason (both players see it)", options: DENY_REASONS },
            { key: "text", type: "text", label: "Or type your own reason (optional)", placeholder: "No screenshot of the invite" },
        ],
    });
    if (!res) return openReview(player, id, back);
    if (!requireStaff(player)) return undefined;
    const r = R.denyReferral(player, id, res.text || DENY_REASONS[res.preset]);
    if (!r.ok) err(player, r.error);
    else ok(player, `Denied ${e.mn}'s referral. Both players have been told.`);
    return back();
}

// --- manual ------------------------------------------------------------------------------------

async function searchFlow(player, title, label, back, onPick) {
    const res = await modal(player, { title, fields: [{ key: "q", type: "text", label, placeholder: "Steve" }] });
    if (!res) return back();
    if (!requireStaff(player)) return undefined;
    const rows = searchKnown(res.q);
    if (!rows.length) {
        err(player, res.q ? `Nobody matching "${res.q}" has ever joined.` : "Type a name to search for.");
        return back();
    }
    return menu(player, {
        title: `Players: "${res.q}"`,
        body: `§7${rows.length} match(es)${rows.length >= 30 ? " (first 30)" : ""}.`,
        buttons: rows.map((r) => ({ text: `${r.n}\n${seen(r.id)}`, run: staffAct(player, () => onPick(r)) })),
        back,
    });
}

function manualFlow(player, back) {
    return searchFlow(player, "Manual referral reward", "Step 1 of 2: who INVITED the new member? Their name, or part of it.", back, (r) =>
        manualMember(player, r.id, back),
    );
}

async function manualMember(player, inviterId, back) {
    const name = getKnown(inviterId)?.n ?? "?";
    const res = await modal(player, {
        title: "Manual referral reward",
        fields: [{ key: "name", type: "text", label: `Step 2 of 2: the exact name of the NEW MEMBER ${name} invited. They must have joined this world.`, placeholder: "NewPlayer123" }],
    });
    if (!res) return back();
    if (!requireStaff(player)) return undefined;
    const c = R.checkManual(player, inviterId, res.name);
    if (!c.ok) {
        err(player, c.error);
        return back();
    }
    const body =
        `Give §f${c.inviter.name}§r the referral rewards for inviting §f${c.member.name}§r?\n\n` +
        `${describeRewards(R.referralSettings().rewards)}\n\n§7A new member can only ever be counted once.`;
    if (!(await confirm(player, "Reward a referral", body, "Reward"))) return back();
    if (!requireStaff(player)) return undefined;
    const r = R.manualReferral(player, inviterId, res.name);
    if (!r.ok) err(player, r.error);
    else ok(player, `${r.entry.in} ${r.paidNow ? "has been given" : "gets on their next join"} the rewards for inviting ${r.entry.mn}.`);
    return back();
}

// --- exclusions, history, counts -----------------------------------------------------------------

function openExclusions(player, back) {
    const again = () => openExclusions(player, back);
    const list = R.listExcluded();
    const admin = isAdmin(player);
    const body = list.length
        ? `§7These players never receive referral rewards - not even for referrals approved earlier.${admin ? " Tap one to take it off the list." : " Only an admin can take someone off."}`
        : "§7Nobody is excluded.";
    return menu(player, {
        title: "Referral exclusions",
        body: admin || !list.length ? body : `${body}\n\n${list.map((x) => `§f${x.n}§8 (by ${x.by}, ${ago(x.at)})`).join("\n")}`,
        buttons: [
            { text: "§cExclude a player...\n§8online or offline", run: staffAct(player, () => excludeFlow(player, again)) },
            ...(admin ? list.map((x) => ({ text: `${x.n}\n§8by ${x.by}, ${ago(x.at)}`, run: adminAct(player, () => unexcludeFlow(player, x, again)) })) : []),
        ],
        back,
    });
}

function excludeFlow(player, back) {
    return searchFlow(player, "Exclude a player", "Who should never receive referral rewards? Their name, or part of it.", back, async (r) => {
        if (!(await confirm(player, "Exclude from rewards", `§f${r.n}§r will never receive referral rewards, including any still owed to them.`, "Exclude"))) return back();
        if (!requireStaff(player)) return undefined;
        const res = R.excludePlayer(player, r.id, r.n);
        if (!res.ok) err(player, res.error);
        else ok(player, `${r.n} is excluded from referral rewards.`);
        return back();
    });
}

async function unexcludeFlow(player, x, back) {
    if (!(await confirm(player, "Remove exclusion", `Let §f${x.n}§r receive referral rewards again?`, "Remove"))) return back();
    if (!requireAdmin(player)) return undefined;
    const res = R.unexcludePlayer(player, x.id);
    if (!res.ok) err(player, res.error);
    else ok(player, `${x.n} can receive referral rewards again.`);
    return back();
}

const HISTORY_TEXT = {
    claim: (h) => `§f${h.mn}§7 said §f${h.in}§7 invited them`,
    approved: (h) => `§aapproved§7: §f${h.in}§7 invited §f${h.mn}§8 (by ${h.by})`,
    manual: (h) => `§arewarded by hand§7: §f${h.in}§7 invited §f${h.mn}§8 (by ${h.by})`,
    denied: (h) => `§cdenied§7: §f${h.in}§7 invited §f${h.mn}§8 (by ${h.by}: ${h.x})`,
    closed: (h) => `§8closed: ${h.in} invited ${h.mn} (${h.x})`,
    excluded: (h) => `§c${h.in} excluded§8 (by ${h.by})`,
    unexcluded: (h) => `§a${h.in} no longer excluded§8 (by ${h.by})`,
    dropped: (h) => `§8reward for ${h.in} (inviting ${h.mn}) dropped: ${h.x}`,
};

function openHistory(player, back) {
    const list = R.historyList().slice(0, 40);
    const lines = list.map((h) => `§8${ago(h.t)}§r ${(HISTORY_TEXT[h.k] ?? ((x) => `§8${x.k}`))(h)}`);
    return menu(player, {
        title: "Referral history",
        body: lines.length ? `§7Newest first (last ${lines.length}).\n${lines.join("\n")}` : "§7Nothing has happened yet.",
        buttons: [],
        back,
    });
}

function openCounts(player, back) {
    const top = R.topInviters(30);
    return menu(player, {
        title: "Top inviters",
        body: top.length ? top.map((r, i) => `§7${i + 1}. §f${r.name}§7: §a${r.count}`).join("\n") : "§7No referral has been approved yet.",
        buttons: [],
        back,
    });
}

// --- admin -------------------------------------------------------------------------------------

function openRewards(player, back) {
    return editRewards(player, {
        title: "Referral Rewards",
        rewards: () => R.referralSettings().rewards,
        save: (list) => R.setReferralSettings({ rewards: list }),
        back: () => back(),
    });
}

async function settingsFlow(player, back) {
    const s = R.referralSettings();
    const [wLo, wHi] = R.REFERRAL_LIMITS.windowHours;
    const [mLo, mHi] = R.REFERRAL_LIMITS.minMinutes;
    const res = await modal(player, {
        title: "Referral Settings",
        fields: [
            { key: "enabled", type: "toggle", label: "Referral rewards on", value: s.enabled },
            { key: "window", type: "text", label: `Hours after first joining that a new player can say who invited them (${wLo}-${wHi})`, value: String(s.windowHours) },
            { key: "min", type: "text", label: `Minutes the new member must have played before approval (${mLo}-${mHi}, 0 = none)`, value: String(s.minMinutes) },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const windowHours = Number(res.window);
    const minMinutes = Number(res.min);
    if (!Number.isInteger(windowHours) || windowHours < wLo || windowHours > wHi) {
        err(player, `The claim window must be a whole number of hours from ${wLo} to ${wHi}.`);
        return back();
    }
    if (!Number.isInteger(minMinutes) || minMinutes < mLo || minMinutes > mHi) {
        err(player, `The minimum playtime must be a whole number of minutes from ${mLo} to ${mHi}.`);
        return back();
    }
    R.setReferralSettings({ enabled: !!res.enabled, windowHours, minMinutes });
    ok(player, `Referral rewards ${res.enabled ? "on" : "off"}: ${windowHours}h to claim, ${minMinutes}m of playtime before approval.`);
    return back();
}

export const referralsPlayerMenu = {
    text: "Referrals\n§8invites and rewards",
    icon: ICON,
    group: "social",
    open: openReferrals,
};

export const referralsAdminMenu = {
    text: "Referrals\n§8rewards, review queue",
    icon: ICON,
    open: (player, back) => openStaffReferrals(player, back),
};
