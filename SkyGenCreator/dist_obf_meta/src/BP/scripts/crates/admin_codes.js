// crates/admin_codes.js - Admin > Crates > <crate> > Codes: add your own code (total-use limit,
// once per player, expiry), generate a batch of random single-use codes, see every code's uses,
// delete one, or clear out the used-up and expired ones.
//
// Bedrock forms cannot copy text, so a generated batch is ALSO written to the content log with
// console.warn, one code per line: a host copies them from the server console or the log file.
import { requireAdmin } from "../core/perm.js";
import { confirm, err, menu, modal, ok } from "../core/ui.js";
import { clamp, duration, parseCount } from "../core/util.js";
import {
    BATCH_MAX, cleanPrefix, codeStatus, createCode, deleteCode, deleteDeadCodes, generateCodes, getCode, listCodes,
    MAX_CODES, now, PREFIX_MAX,
} from "./codes.js";
import { getCrate, plainName } from "./store.js";

export const CODE_BUTTONS = {
    add: "§aAdd my own code",
    generate: "§aMake single-use codes",
    purge: "§cDelete old codes\n§8used up or expired",
    prev: "« Previous page",
    next: "Next page »",
    remove: "§cDelete this code",
    done: "§aDone",
};
const CB = CODE_BUTTONS;
const PAGE = 40;
const MAX_DAYS = 3650;

// Every admin button re-checks at the moment it is tapped (core/perm.js requireAdmin).
function gate(player, fn) {
    return () => (requireAdmin(player) ? fn() : undefined);
}

/** "12 (9 usable)" for the crate's admin page. */
export function codeSummary(crateId) {
    const list = listCodes(crateId);
    if (!list.length) return "none";
    const t = now();
    return `${list.length} (${list.filter((c) => codeStatus(c, t) === "active").length} usable)`;
}

// "2/5 used", or "2 used" when there is no limit
function usesText(c) {
    return c.max > 0 ? `${c.uses}/${c.max} used` : `${c.uses} used`;
}

/** @returns {any} */
export function openCodesAdmin(player, id, back, page = 0) {
    const crate = getCrate(id);
    if (!crate) {
        err(player, "That crate no longer exists.");
        return back?.();
    }
    const list = listCodes(id);
    const t = now();
    const pages = Math.max(1, Math.ceil(list.length / PAGE));
    const p = clamp(Math.floor(page), 0, pages - 1);
    const self = (pg = p) => openCodesAdmin(player, id, back, pg);
    const dead = list.filter((c) => codeStatus(c, t) !== "active").length;
    const body = [
        crate.openWith === "key"
            ? "§eThis crate opens with keys only, so its codes do nothing yet. Change that under \"Opening & Keys\"."
            : `§7Players enter a code by using the crate, or with §f/crate redeem ${crate.id}§7.`,
        `§7Codes: §f${list.length}§7 (at most ${MAX_CODES}), §f${list.length - dead}§7 usable.`,
        "§7Capitals do not matter. A code only ever opens this crate.",
        pages > 1 ? `§7Page ${p + 1} of ${pages}` : null,
    ];
    return menu(player, {
        title: `${plainName(crate)} codes`,
        body: body.filter(Boolean).join("\n"),
        buttons: [
            { text: CB.add, run: gate(player, () => addCodeFlow(player, id, () => self())) },
            { text: CB.generate, run: gate(player, () => generateFlow(player, id, () => self())) },
            dead > 0 && { text: CB.purge, run: gate(player, () => purgeFlow(player, id, dead, () => self())) },
            ...list.slice(p * PAGE, (p + 1) * PAGE).map((c) => ({
                text: `§f${c.code}\n§8${codeStatus(c, t)} · ${usesText(c)}`,
                run: gate(player, () => codeDetail(player, id, c.u, () => self())),
            })),
            p > 0 && { text: CB.prev, run: () => self(p - 1) },
            p < pages - 1 && { text: CB.next, run: () => self(p + 1) },
        ],
        back,
    });
}

function readDays(text) {
    const days = Number(String(text || "0").trim());
    return Number.isFinite(days) && days >= 0 && days <= MAX_DAYS ? days : undefined;
}

async function addCodeFlow(player, id, back) {
    const crate = getCrate(id);
    if (!crate) return back();
    const res = await modal(player, {
        title: `New ${plainName(crate)} code`,
        fields: [
            { key: "code", type: "text", label: "The code: 3-24 letters, digits, - or _ (capitals do not matter)", placeholder: "SUMMER2026" },
            { key: "max", type: "text", label: "Total uses, all players together (0 = no limit)", value: "0" },
            { key: "once", type: "toggle", label: "Each player can use it only once", value: true },
            { key: "days", type: "text", label: "Expires after this many days (0 = never, 0.5 = 12 hours)", value: "0" },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const max = parseCount(res.max || "0");
    if (!Number.isFinite(max) || max < 0 || max > 1e9) {
        err(player, "Total uses must be a whole number, 0 for no limit.");
        return back();
    }
    const days = readDays(res.days);
    if (days === undefined) {
        err(player, `The expiry must be a number of days from 0 to ${MAX_DAYS}.`);
        return back();
    }
    if (!getCrate(id)) return back();
    const made = createCode(id, res.code, { max, once: res.once === true, days, by: player.name });
    if (!made.ok) {
        err(player, made.error);
        return back();
    }
    const c = made.code;
    const rules = [c.max > 0 ? `${c.max} uses in all` : "no use limit", c.once ? "once per player" : "", c.expires ? `expires in ${duration((c.expires - now()) / 1000)}` : ""];
    ok(player, `Added the ${plainName(crate)} code §f${c.code}§a (${rules.filter(Boolean).join(", ")}).`);
    return back();
}

async function generateFlow(player, id, back) {
    const crate = getCrate(id);
    if (!crate) return back();
    const res = await modal(player, {
        title: `Generate ${plainName(crate)} codes`,
        fields: [
            { key: "count", type: "text", label: `How many (1 - ${BATCH_MAX}). Each code works once.`, value: "10" },
            { key: "prefix", type: "text", label: `Start every code with (at most ${PREFIX_MAX} letters or digits, blank = none)`, value: cleanPrefix(plainName(crate).split(/\s+/)[0]) },
            { key: "days", type: "text", label: "Expire after this many days (0 = never)", value: "0" },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const count = parseCount(res.count);
    if (!(count >= 1 && count <= BATCH_MAX)) {
        err(player, `Make 1 to ${BATCH_MAX} codes at a time.`);
        return back();
    }
    const days = readDays(res.days);
    if (days === undefined) {
        err(player, `The expiry must be a number of days from 0 to ${MAX_DAYS}.`);
        return back();
    }
    if (!getCrate(id)) return back();
    const made = generateCodes(id, count, { prefix: res.prefix, days, by: player.name });
    if (!made.ok) {
        err(player, made.error);
        return back();
    }
    // Forms cannot copy text: the batch goes to the content log too, one code per line.
    console.warn(
        `[SkyGen] ${made.codes.length} new single-use codes for the ${plainName(crate)} crate (id ${id}), made by ${player.name}` +
            `${days > 0 ? `, expiring in ${duration(days * 86400)}` : ""}:`,
    );
    for (const code of made.codes) console.warn(code);
    console.warn(`[SkyGen] end of the ${made.codes.length} ${plainName(crate)} crate codes`);
    ok(player, `Made ${made.codes.length} codes. They are also in the content log, one per line.`);
    return menu(player, {
        title: `${made.codes.length} new codes`,
        body:
            `§7Each code opens the ${plainName(crate)} crate once.\n` +
            "§eForms cannot copy text, so these codes were also written to the content log - the server " +
            "console or its ContentLog file - one per line. Copy them from there.\n\n" +
            `§f${made.codes.join("\n")}`,
        buttons: [{ text: CB.done, run: back }],
    });
}

function whenText(ms, t) {
    return ms > t ? `in ${duration((ms - t) / 1000)}` : `${duration((t - ms) / 1000)} ago`;
}

function codeDetail(player, id, uid, back) {
    const c = getCode(id, uid);
    if (!c) {
        err(player, "That code no longer exists.");
        return back();
    }
    const t = now();
    const body = [
        `§7Code: §f${c.code}`,
        `§7Used: §f${c.uses}${c.max > 0 ? ` of ${c.max}` : " (no limit)"}`,
        `§7Each player only once: §f${c.once ? "yes" : "no"}`,
        `§7Expires: §f${c.expires ? whenText(c.expires, t) : "never"}`,
        `§7Status: §f${codeStatus(c, t)}`,
        `§7Made by §f${c.by || "?"}§7 ${whenText(c.created, t)}${c.batch ? " (generated)" : ""}`,
    ];
    return menu(player, {
        title: c.code,
        body: body.join("\n"),
        buttons: [{ text: CB.remove, run: gate(player, () => deleteFlow(player, id, c, back)) }],
        back,
    });
}

async function deleteFlow(player, id, c, back) {
    const sure = await confirm(player, "Delete code", `Delete the code ${c.code}? Nobody can use it after this.`, "Delete");
    if (!sure) return back();
    if (!requireAdmin(player)) return undefined;
    if (deleteCode(id, c.u)) ok(player, `Deleted the code ${c.code}.`);
    return back();
}

async function purgeFlow(player, id, count, back) {
    const sure = await confirm(player, "Delete codes", `Delete the ${count} used-up and expired code${count === 1 ? "" : "s"} of this crate?`, "Delete");
    if (!sure) return back();
    if (!requireAdmin(player)) return undefined;
    ok(player, `Deleted ${deleteDeadCodes(id)} codes.`);
    return back();
}
