// The donor products in a /generate prompt: the pack's donation packages (donations/defaults.js
// SELLABLE_PACKAGES: donator_1/2/3 and class_<paid class>) written the way staff say them, and the code's
// restrictions said in the prompt instead of the options. Every product becomes the package reward
// { kind: "package", package: "<one of those 6 ids>" } - exactly what /give package hands over (the chat rank,
// perk passes, slots and kits of a tier; a class's unlock), so it works with any game that has the donation
// presets. Words name only those 6: anything else is refused with the names that work (a package made in
// game still uses package:<name>, redeem-grammar.js).
//   hollowborn | hollowborn class | class galeborn | class:starwright | class_hollowborn | starwright unlock
//   donator 2 | donator II | donator two | donator-2 | donator_2 | donator:3 | donator III package
//   3 uses | x3 uses | uses 3 | uses:3 | 1 use         how many players may redeem it
//   class galeborn x3 | donator 2 x5                    the same: a product is given once per player, so a
//                                                       count right after one is its uses (redeem-grammar.js)
//   for Steve | for:Steve | for "Two Words" | for @tag  only this player
//   expires 7d | expires in 12h | valid for 30d | for 7d | expires:7d
// Pure functions: no Discord objects.

import { PAID_CLASSES, SELLABLE_PACKAGES } from "../donations/defaults.js";
import { parseDuration } from "./format.js";

export const CLASS_IDS = Object.freeze(Object.keys(PAID_CLASSES));
export const DONOR_TIERS = Object.freeze([1, 2, 3]);
/** Where the game makes the donation packages if a world doesn't have them (BP/scripts/discord/donor_presets.js). */
export const PRESETS_MENU = "Admin > Server & Setup > Discord Link > Packages > Add Donation Presets";
const ROMAN = ["", "I", "II", "III"];
const TIER_WORDS = { 1: 1, i: 1, one: 1, 2: 2, ii: 2, two: 2, 3: 3, iii: 3, three: 3 };
const TIER_LIKE = /^(\d{1,2}|[ivx]{1,4}|one|two|three|four|five|six|seven|eight|nine|ten)$/;
const DONATOR_WORDS = new Set(["donator", "donor", "donater", "donators", "donors"]);
const DONATOR_GLUED = /^(?:donator|donor|donater)[-_]?([a-z0-9]+)$/;
const USES_WORDS = new Set(["use", "uses", "time", "times", "redeem", "redeems", "redemption", "redemptions", "player", "players"]);
const EXPIRES_WORDS = new Set(["expires", "expire", "expiring", "expiry", "valid", "lasts", "lasting"]);
const UNIT_RE = /^(seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d|weeks?|w|years?|yrs?|y)$/;
const NUMBER_RE = /^[x*]?(\d{1,4})$/;
/** Words that only make sense next to a product: alone they ask "which one?". */
const CLASS_FILLERS = new Set(["class", "classes", "unlock", "unlocks"]);
const PACKAGE_FILLERS = new Set(["package", "packages", "pkg", "tier", "level", "bundle"]);
const FILLERS = new Set(["a", "an", "the", "and", "with", "plus", "+", "&", "of", "code", "codes", "please", "give", "make", "new", "one-time"]);
const CLASS_LIST = CLASS_IDS.join(", ");

const lower = (tok) => String(tok?.text ?? "").toLowerCase();
const nameOf = (id) => PAID_CLASSES[id] ?? id;

/** True for the 6 donation packages a word phrase may name. */
export function isProduct(id) {
  return SELLABLE_PACKAGES.includes(String(id ?? "").toLowerCase());
}

/** "donator_2" -> "Donator II package", "class_galeborn" -> "Galeborn class unlock", else null. */
export function productName(id) {
  const t = /^donator_([123])$/.exec(id);
  if (t) return `Donator ${ROMAN[Number(t[1])]} package`;
  const c = /^class_([a-z0-9_]+)$/.exec(id);
  return c && PAID_CLASSES[c[1]] ? `${PAID_CLASSES[c[1]]} class unlock` : null;
}

/** How staff write it in a prompt: "donator 2", "galeborn class". */
export function productPhrase(id) {
  const t = /^donator_([123])$/.exec(id);
  if (t) return `donator ${t[1]}`;
  const c = /^class_([a-z0-9_]+)$/.exec(id);
  return c ? `${c[1]} class` : id;
}

/**
 * What a product code hands over in game (the preview's "In game" lines). Donator III includes a paid class of the
 * buyer's choice that its package doesn't hold: without a class in the same code (withClass) the line says so.
 */
export function productNote(id, { withClass = false } = {}) {
  const name = productName(id);
  if (!name) return null;
  if (id.startsWith("donator_")) {
    const choice = id === "donator_3" && !withClass ? ` - **not** the paid class of their choice: add it to this code (\`donator 3 ${CLASS_IDS[0]} class\`) or make a code for it` : "";
    return `**${name}** (\`${id}\`): the whole package, as /give package gives it - the chat rank, the perk passes, the ender chest slots and the weekly kits${choice}`;
  }
  return `**${name}** (\`${id}\`): the class only - they swear its oath at its shrine (or from My Class)`;
}

/** -> { id } | { error } for a class name ("hollowborn", "Galeborn", "class_starwright"). */
export function classPackage(text) {
  const t = String(text ?? "").trim().toLowerCase().replace(/^class[-_ ]/, "");
  if (CLASS_IDS.includes(t)) return { id: `class_${t}` };
  return { error: `there is no paid class "${t.slice(0, 24)}" - a code can unlock only the paid classes ${CLASS_LIST}.` };
}

/** -> { id } | { error } for a donator tier ("2", "II", "two"). */
export function donatorPackage(text) {
  const t = String(text ?? "").trim().toLowerCase();
  const tier = TIER_WORDS[t];
  if (tier) return { id: `donator_${tier}` };
  return { error: `there is no Donator ${t.toUpperCase().slice(0, 8)} package - the donator packages are donator 1, donator 2 and donator 3.` };
}

/** -> an error when the game's package list is known and lacks the product (it would refuse the code), else null. */
export function missingInGame(id, packages) {
  if (!Array.isArray(packages) || !packages.length || packages.some((p) => String(p.id).toLowerCase() === id)) return null;
  return `the game doesn't have the ${id} package yet - add it in game (${PRESETS_MENU}) or update the SkyGen add-on on the server.`;
}

/** A duration said in one token ("7d") or two ("7 days") at tokens[j] -> { text, used } | null. */
function durationAt(tokens, j) {
  const a = lower(tokens[j]);
  if (/^\d/.test(a) && parseDuration(a)) return { text: a, used: 1 };
  const b = lower(tokens[j + 1]);
  if (/^\d{1,6}$/.test(a) && UNIT_RE.test(b)) return { text: `${a}${b}`, used: 2 };
  return null;
}

/** The reward for a product phrase of `used` tokens (res: classPackage / donatorPackage). */
function product(used, res, packages, raw) {
  if (res.error) return { raw, error: res.error };
  const missing = missingInGame(res.id, packages);
  if (missing) return { raw, error: missing };
  return { used, reward: { kind: "package", package: res.id } };
}

/** A restriction given as one token: uses:3, for:Steve, expires:7d. */
function prefixed(tok) {
  const m = /^(uses?|for|expires?|expiry|valid):(.+)$/i.exec(tok.text);
  if (!m) return null;
  const [key, value] = [m[1].toLowerCase(), m[2].trim()];
  if (key.startsWith("use")) {
    const n = NUMBER_RE.exec(value);
    return n ? { used: 1, set: { key: "uses", value: Number(n[1]) } } : { error: "uses is a number like uses:3." };
  }
  if (/^\d/.test(value) && parseDuration(value)) return { used: 1, set: { key: "expires", value: value.toLowerCase() } };
  if (key !== "for") return { error: "the code's time is like 7d, 12h or 30m." };
  return { used: 1, set: { key: "forName", value } };
}

/**
 * Reads a product or a restriction starting at tokens[i] (a token that isn't `kind:value`).
 * -> { used, reward } | { used, set: { key: "uses" | "forName" | "expires", value } } | { used, filler }
 *    | { error, raw? } | null (not a phrase).  opts.packages: the game's package list ([] = unknown).
 */
export function readPhrase(tokens, i, { packages = [] } = {}) {
  const tok = tokens[i];
  const w = lower(tok);
  const next = lower(tokens[i + 1]);
  const pre = prefixed(tok);
  if (pre) return pre;
  // how many may redeem it
  const n = NUMBER_RE.exec(w);
  if (n && USES_WORDS.has(next)) return { used: 2, set: { key: "uses", value: Number(n[1]) } };
  if ((w === "use" || w === "uses") && NUMBER_RE.test(next)) return { used: 2, set: { key: "uses", value: Number(NUMBER_RE.exec(next)[1]) } };
  if (/^\d+$/.test(w)) return { error: `a number on its own - write \`${w} uses\` for how many players may redeem it.` };
  // who and how long
  if (w === "for") {
    if (!tokens[i + 1]) return { error: "`for` needs a player: for Steve (or for 7d for how long the code works)." };
    const d = durationAt(tokens, i + 1);
    if (d) return { used: 1 + d.used, set: { key: "expires", value: d.text } };
    return { used: 2, set: { key: "forName", value: tokens[i + 1].text.trim() } };
  }
  if (EXPIRES_WORDS.has(w)) {
    const skip = next === "in" || next === "for" || next === "after" ? 1 : 0;
    const d = durationAt(tokens, i + 1 + skip);
    if (!d) return { error: `\`${w}\` needs a time like 7d, 12h or 30m.` };
    return { used: 1 + skip + d.used, set: { key: "expires", value: d.text } };
  }
  // the products
  const glued = DONATOR_GLUED.exec(w);
  if (glued && !DONATOR_WORDS.has(w)) return product(1, donatorPackage(glued[1]), packages, tok.raw);
  if (DONATOR_WORDS.has(w)) {
    const skip = PACKAGE_FILLERS.has(next) && next !== "package" && next !== "pkg" ? 1 : 0; // donator tier 2
    const t = tokens[i + 1 + skip];
    if (!t || !TIER_LIKE.test(lower(t))) return { error: "which donator tier? Write donator 1, donator 2 or donator 3." };
    return product(2 + skip, donatorPackage(lower(t)), packages, `${tok.raw} ${t.raw}`);
  }
  if (CLASS_IDS.includes(w) || /^class[-_][a-z0-9_]+$/.test(w)) return product(1, classPackage(w), packages, tok.raw);
  if (CLASS_FILLERS.has(w)) return { used: 1, filler: "class" };
  if (PACKAGE_FILLERS.has(w)) return { used: 1, filler: "package" };
  if (FILLERS.has(w)) return { used: 1, filler: null };
  if (/^[x*]\d{1,5}$/.test(w)) return null; // a count: redeem-grammar.js reads it ("galeborn class x3" = 3 uses)
  // an unknown word next to "class" / "package" is a class or package that doesn't exist
  const near = [lower(tokens[i - 1]), next];
  if (near.some((x) => CLASS_FILLERS.has(x))) return classPackage(w);
  if (near.some((x) => PACKAGE_FILLERS.has(x))) {
    return { error: `there is no donation package "${w.slice(0, 24)}" - words name only donator 1-3 and the paid classes (${CLASS_LIST}); for a package made in game write package:${w.slice(0, 24)}.` };
  }
  return null;
}

/** Autocomplete for the last word of the prompt: the product phrases and class: / donator: values. */
export function productChoices(head, last, add) {
  const colon = last.indexOf(":");
  if (colon >= 0) {
    const [kind, q] = [last.slice(0, colon), last.slice(colon + 1)];
    if (kind === "class") for (const id of CLASS_IDS) if (id.startsWith(q)) add(`${head}class:${id}`, `${head}class:${id}  (${productName(`class_${id}`)})`);
    if (kind === "donator") for (const n of DONOR_TIERS) if (String(n).startsWith(q)) add(`${head}donator:${n}`, `${head}donator:${n}  (${productName(`donator_${n}`)})`);
    return;
  }
  for (const id of SELLABLE_PACKAGES) {
    const phrase = productPhrase(id);
    if (!last || phrase.startsWith(last)) add(`${head}${phrase}`, `${head}${phrase}  (${productName(id)})`);
  }
}

/** The paid class names for help texts: "Hollowborn, Galeborn and Starwright". */
export function classNames() {
  const names = CLASS_IDS.map(nameOf);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names.join("");
}
