// classes/prices.js - what each PAID class costs in real money, as the owner types it. The pack sells
// nothing itself (the unlock is the classes:<id> tag from /classgive or a store plugin), so it cannot
// know the price: an admin sets one short text per paid class ("$4.99", "4.99 USD") in
// openPaidPricesAdmin, and an empty one shows nothing. A world setting like shrines.js classCfg():
// core/db.js Store "class_prices" = { <class id>: text }; /reset of a player leaves it alone.
// seedPrices gives the classes with no price a starting one (discord/donor_presets.js: "$4.99", once
// per world), never touching a price an admin set.
// Shown through:
//   priceTag(c)  "§6$4.99", sized to sit after the class name on a <= 24-character button line;
//   priceLine(c) the locked paid class's line on the class page: the price (when set) in front of
//                classCfg().paidText, the admin-set "buy it from the store" text ({class} = the name).
import { Store } from "../core/db.js";
import { requireAdmin } from "../core/perm.js";
import { BUTTON_LINE_MAX, clip, err, info, modal, ok, visibleLength } from "../core/ui.js";
import { addLog } from "../staff/logs.js";
import { CLASSES, classById } from "./data.js";
import { classCfg } from "./shrines.js";

/** The longest price text an admin can set, in characters. */
export const PRICE_MAX = 16;
const PRICE_COLOR = "§6";
const store = new Store("class_prices", () => ({}));

/** The paid classes, in the order the lists show them. */
export function paidClasses() {
    return CLASSES.filter((c) => c.paid);
}

/** A class object or id -> the paid class, or undefined (free, unknown). */
function paidClass(c) {
    const cls = typeof c === "string" ? classById(c) : c;
    return cls?.paid && classById(cls.id) ? cls : undefined;
}

/** A price as stored and shown: no colour codes or line breaks, spaces squeezed, trimmed. */
export function cleanPrice(text) {
    return String(text ?? "")
        .replace(/§[\s\S]?/g, "")
        .replace(/\s+/g, " ")
        .trim();
}

const tooLong = (text) => Array.from(text).length > PRICE_MAX;

/** The admin-set price of a paid class ("$4.99"), or "" (a free class, or none set). */
export function priceOf(classId) {
    const c = paidClass(classId);
    if (!c) return "";
    const v = store.data[c.id];
    return typeof v === "string" ? cleanPrice(v) : "";
}

/**
 * Set (or with "" clear) a paid class's price. Colour codes and line breaks are dropped; more than
 * PRICE_MAX characters is refused and the old price stays. { ok, price?, error? }
 */
export function setPrice(classId, text) {
    const c = paidClass(classId);
    if (!c) return { ok: false, error: `"${classId}" is not a paid class.` };
    const price = cleanPrice(text);
    if (tooLong(price)) return { ok: false, error: `A price is up to ${PRICE_MAX} characters ("${price}" is ${Array.from(price).length}).` };
    if (price) store.data[c.id] = price;
    else delete store.data[c.id];
    store.save();
    return { ok: true, price };
}

/**
 * Give every paid class that has no price yet this one. A price an admin set is never touched; a text
 * that would not pass setPrice seeds nothing. -> [ids of the classes that got it]
 */
export function seedPrices(text) {
    const price = cleanPrice(text);
    if (!price || tooLong(price)) return [];
    const ids = paidClasses()
        .filter((c) => !priceOf(c.id))
        .map((c) => c.id);
    for (const id of ids) store.data[id] = price;
    if (ids.length) store.save();
    return ids;
}

/**
 * A paid class's price for a button line, e.g. "§6$4.99"; "" for a free class or when none is set.
 * `room` is the visible characters it may take - by default what is left of a 24-character line
 * after "<class name> " - and a longer price is cut ("..."). No room at all: "".
 */
export function priceTag(c, room) {
    const cls = paidClass(c);
    const price = cls ? priceOf(cls.id) : "";
    if (!price) return "";
    const max = room ?? BUTTON_LINE_MAX - visibleLength(cls.name) - 1;
    if (max < 4) return "";
    return `${PRICE_COLOR}${clip(price, max)}`;
}

/** shrines.js classCfg().paidText with {class} filled in - what the page says today. */
function paidText(c) {
    return String(classCfg().paidText ?? "").replace(/\{class\}/g, c.name);
}

/**
 * The page line for a paid class the player has not unlocked:
 * "§6Price: §f$4.99§6 (real money) - §d<paid text>", or just "§d<paid text>" while no price is set
 * (so it can stand in for the paid-text line as it is). "" for a free class.
 */
export function priceLine(c) {
    const cls = paidClass(c);
    if (!cls) return "";
    const price = priceOf(cls.id);
    const text = `§d${paidText(cls)}`;
    return price ? `§6Price: §f${price}§6 (real money) - ${text}` : text;
}

// --- admin -----------------------------------------------------------------------------------------

const INTRO =
    "§7What each paid class costs in real money, shown on its button and page.\n" +
    `§7Up to ${PRICE_MAX} characters; leave one empty to hide it. Add the currency\n` +
    "§7(4.99 USD) so nobody takes it for in-game money.\n\n";

/**
 * One text field per paid class. Saves every field (empty = hidden), logs what changed in the staff
 * action log (staff/logs.js), then `back`. A price over PRICE_MAX characters saves nothing.
 */
export async function openPaidPricesAdmin(player, back) {
    if (!requireAdmin(player)) return undefined;
    const list = paidClasses();
    if (!list.length) {
        info(player, "There are no paid classes.");
        return back?.();
    }
    const res = await modal(player, {
        title: "Paid Class Prices",
        fields: list.map((c, i) => ({
            key: c.id,
            type: "text",
            label: `${i === 0 ? INTRO : ""}${c.color}${c.name}§7 price`,
            placeholder: "e.g. 4.99 USD", // in-game money is also "$" (core/settings.js currency)
            value: priceOf(c.id),
        })),
        submit: "Save",
    });
    if (!res) return back?.();
    if (!requireAdmin(player)) return undefined;
    const bad = list.filter((c) => tooLong(cleanPrice(res[c.id])));
    if (bad.length) {
        err(player, `A price is up to ${PRICE_MAX} characters - too long: ${bad.map((c) => c.name).join(", ")}. Nothing was saved.`);
        return back?.();
    }
    const changed = [];
    for (const c of list) {
        const before = priceOf(c.id);
        const r = setPrice(c.id, res[c.id]);
        if (r.ok && r.price !== before) changed.push(`${c.name} ${r.price || "(hidden)"}`);
    }
    if (changed.length) {
        addLog("mod", player.name, `set paid class prices: ${changed.join(", ")}`);
        ok(player, `Paid class prices saved: ${changed.join(", ")}.`);
    } else info(player, "No price changed.");
    return back?.();
}
