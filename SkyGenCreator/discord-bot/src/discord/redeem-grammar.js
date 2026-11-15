// The /generate prompt: a simple parser (no AI). Tokens are separated by spaces or commas, case doesn't matter,
// and every token adds one reward to the same code:
//   money:50000 | money:50k | money:1.5m             whole dollars, up to 1,000,000,000
//   rank:VIP                                          chat rank by name (the game checks it exists)
//   item:diamond  item:minecraft:diamond x3  item:diamond*3  item:sg:summon_wraith x1   count 1-6400
//   key:<crate id or name> x2                         crate keys (count 1-1000)
//   package:<name>                                    a Discord Link package made in game
//   class:hollowborn | hollowborn class | donator 2   a donation package (redeem-products.js: the paid classes
//                                                     and Donator I-III, sent as their class_<id> / donator_N package)
//   3 uses | for Steve | expires 7d                   the code's restrictions, instead of the options
//   class galeborn x3                                 a count right after a donation package = its uses
// Values with spaces go in double quotes: key:"Mythic Crate" x2, package:"Starter Kit".
// A code with a donation package never also gives money or crate keys: real money never buys those.
// Pure functions: no Discord objects, easy to test.

import { cleanItemId, fmtNumber } from "./format.js";
import { REDEEM_LIMITS } from "../bridge/protocol.js";
import { classNames, classPackage, donatorPackage, isProduct, missingInGame, productChoices, productName, readPhrase } from "./redeem-products.js";

export const PROMPT_MAX = 300;
export const KINDS = Object.freeze(["money", "rank", "item", "key", "package", "class", "donator"]);
const ALIASES = {
  money: "money", cash: "money", rank: "rank", item: "item", items: "item", key: "key", keys: "key", crate: "key", package: "package", pkg: "package",
  class: "class", unlock: "class", donator: "donator", donor: "donator",
};
/** The restrictions a prompt may say, and how they read in an error. */
const SAID = { uses: "how many uses", forName: "who it is for", expires: "how long it works" };

export const GRAMMAR_HELP = [
  `\`hollowborn class\` \`class:galeborn\` \`starwright\` - a paid class unlock (${classNames()})`,
  "`donator 2` `donator III package` `donator:1` - a Donator package (everything in that tier)",
  "`money:50000` `money:50k` `money:1.5m` - money (whole dollars, max 1,000,000,000)",
  "`rank:VIP` - a chat rank",
  "`item:diamond x3` `item:diamond*3` `item:sg:summon_wraith` - items (1-6400)",
  "`key:mythic x2` - crate keys",
  "`package:starter_kit` - a package made in game",
  "`3 uses` `for Steve` `expires 7d` - who may redeem it, how many times and for how long (or use the options); `galeborn class x3` = 3 uses",
  'Several at once: `money:50k item:diamond x5 key:mythic x2`, `1 use hollowborn class for Steve`. Use quotes for spaces: `package:"Starter Kit"`.',
  "A code with a class or Donator package can't also give money or crate keys.",
].join("\n");

const SUFFIX = { k: 1e3, m: 1e6, b: 1e9 };

/** "50000" | "50k" | "1.5m" | "$20k" -> whole number, or null (fractions of a dollar are refused). */
export function parseMoney(raw) {
  const m = /^\$?(\d{1,13}(?:\.\d{1,6})?)([kmb])?$/i.exec(String(raw ?? "").trim());
  if (!m) return null;
  const value = Number(m[1]) * (m[2] ? SUFFIX[m[2].toLowerCase()] : 1);
  const rounded = Math.round(value);
  if (!Number.isFinite(value) || Math.abs(value - rounded) > 1e-6 || rounded < 1) return null;
  return rounded;
}

/** Splits on spaces/commas, keeping "double quoted parts" together. -> [{ text, raw }] or { error }. */
export function tokenize(text) {
  const out = [];
  const re = /"([^"]*)"|[^\s,"]+/g;
  let cur = null;
  let m;
  let last = 0;
  const s = String(text ?? "");
  while ((m = re.exec(s)) !== null) {
    const gap = s.slice(last, m.index);
    const glued = cur && gap === "" && !/^[\s,]/.test(m[0]);
    if (glued) {
      cur.text += m[1] ?? m[0];
      cur.raw += m[0];
    } else {
      cur = { text: m[1] ?? m[0], raw: m[0] };
      out.push(cur);
    }
    last = m.index + m[0].length;
  }
  if (/"/.test(s.slice(last)) || (s.match(/"/g) ?? []).length % 2) return { error: "A quote `\"` isn't closed." };
  return out;
}

const COUNT_RE = /^[x*](\d{1,5})$/i;
const NAME_RE = /^[A-Za-z0-9 _\-+.:']{1,32}$/;

function splitCount(value) {
  const m = /^(.*?)\*(\d{1,5})$/.exec(value);
  return m ? { value: m[1], count: Number(m[2]) } : { value, count: null };
}

const USES_AFTER = /^(uses?|times?|redeems?|redemptions?|players?)$/i;

/**
 * text -> { ok: true, rewards, restrictions: { uses?, forName?, expires? } } | { ok: false, error, token? }.
 * restrictions = what the prompt itself says (3 uses, for Steve, expires 7d); generate.js weighs them against
 * the options. opts.packages = the game's package list [{ id, name }] (empty: package names are passed on as typed).
 */
export function parsePrompt(text, { packages = [] } = {}) {
  const raw = String(text ?? "").trim();
  if (!raw) return { ok: false, error: "The prompt is empty." };
  if (raw.length > PROMPT_MAX) return { ok: false, error: `The prompt is too long (max ${PROMPT_MAX} characters).` };
  const tokens = tokenize(raw);
  if (tokens.error) return { ok: false, error: tokens.error };

  const rewards = [];
  const said = {};
  const fillers = new Set();
  let afterProduct = false; // the last thing read was a class or Donator package (fillers like "class" between are fine)
  const bad = (token, why) => ({ ok: false, token, error: `I can't read \`${token.replace(/`/g, "'")}\`: ${why}` });
  /** A restriction the prompt says (3 uses, for Steve, expires 7d) -> an error result when it said it differently before. */
  const say = (key, value) => {
    if (said[key] !== undefined && String(said[key]).toLowerCase() !== String(value).toLowerCase()) {
      return { ok: false, error: `The prompt says ${SAID[key]} twice (${said[key]} and ${value}) - say it once.` };
    }
    said[key] = value;
    return null;
  };
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const colon = tok.text.indexOf(":");
    const kind = colon > 0 ? ALIASES[tok.text.slice(0, colon).toLowerCase()] : null;
    if (!kind) {
      const p = readPhrase(tokens, i, { packages });
      if (p?.error) return bad(p.raw ?? tok.raw, p.error);
      if (p) {
        if (p.reward) rewards.push(p.reward);
        if (p.filler) fillers.add(p.filler);
        const clash = p.set ? say(p.set.key, p.set.value) : null;
        if (clash) return clash;
        afterProduct = p.reward ? isProduct(p.reward.package) : "filler" in p && afterProduct;
        i += p.used - 1;
        continue;
      }
      const count = COUNT_RE.exec(tok.text);
      if (count && afterProduct) {
        // "galeborn class x3": a product is given once per player, so x3 = 3 players may redeem it
        const clash = say("uses", Number(count[1]));
        if (clash) return clash;
        afterProduct = false;
        continue;
      }
      if (count) return bad(tok.raw, "a count like x3 must come right after an item, a key or a class / Donator package (or say `x3 uses`).");
      return bad(tok.raw, `it isn't one of ${KINDS.map((k) => `${k}:`).join(" ")} or a phrase like \`hollowborn class\`, \`donator 2\`, \`3 uses\`, \`for Steve\`.`);
    }
    afterProduct = kind === "class" || kind === "donator";
    let { value, count } = splitCount(tok.text.slice(colon + 1).trim());
    const next = tokens[i + 1];
    const usesNext = USES_AFTER.test(tokens[i + 2]?.text ?? ""); // item:diamond x3 uses: 3 uses, not 3 diamonds
    if (next && COUNT_RE.test(next.text) && (kind === "item" || kind === "key") && !usesNext) {
      if (count !== null) return bad(`${tok.raw} ${next.raw}`, "the count is given twice.");
      count = Number(COUNT_RE.exec(next.text)[1]);
      i++;
    }
    if (count !== null && kind !== "item" && kind !== "key") return bad(tok.raw, `${kind} doesn't take a count.`);
    if (!value) return bad(tok.raw, `nothing after \`${kind}:\`.`);

    if (kind === "money") {
      const amount = parseMoney(value);
      if (!amount) return bad(tok.raw, "money is a whole number like 50000, 50k or 1.5m.");
      rewards.push({ kind, amount });
    } else if (kind === "rank") {
      if (!/^[A-Za-z0-9 _\-+]{1,16}$/.test(value)) return bad(tok.raw, "rank names are 1-16 letters, numbers, spaces, _ - +.");
      rewards.push({ kind, rank: value });
    } else if (kind === "item") {
      const item = cleanItemId(value);
      if (!item) return bad(tok.raw, "that isn't an item id (like diamond or minecraft:diamond).");
      const amount = count ?? 1;
      if (amount < 1 || amount > REDEEM_LIMITS.items) return bad(tok.raw, `item counts are 1-${fmtNumber(REDEEM_LIMITS.items)}.`);
      rewards.push({ kind, item, amount });
    } else if (kind === "key") {
      if (!NAME_RE.test(value)) return bad(tok.raw, "crate names are 1-32 letters, numbers, spaces, _ - + . : '.");
      const amount = count ?? 1;
      if (amount < 1 || amount > REDEEM_LIMITS.keys) return bad(tok.raw, `key counts are 1-${fmtNumber(REDEEM_LIMITS.keys)}.`);
      rewards.push({ kind, crate: value, amount });
    } else if (kind === "class" || kind === "donator") {
      const res = kind === "class" ? classPackage(value) : donatorPackage(value);
      const why = res.error ?? missingInGame(res.id, packages);
      if (why) return bad(tok.raw, why);
      rewards.push({ kind: "package", package: res.id });
    } else {
      const found = findPackageIn(packages, value);
      if (packages.length && !found) return bad(tok.raw, `there is no package called "${value}" (the list comes from the game).`);
      if (!found && !/^[A-Za-z0-9 _\-+.']{1,64}$/.test(value)) return bad(tok.raw, "that isn't a package name.");
      rewards.push({ kind, package: found ? found.id : value });
    }
  }
  return finish(rewards, said, fillers);
}

/** The checks over the whole prompt, then merge(). */
function finish(rewards, said, fillers) {
  const products = rewards.filter((r) => r.kind === "package" && isProduct(r.package));
  if (fillers.has("class") && !products.some((r) => r.package.startsWith("class_"))) {
    return { ok: false, error: `Which class? A code can unlock the paid classes ${classNames()}: write e.g. \`hollowborn class\`.` };
  }
  if (fillers.has("package") && !rewards.some((r) => r.kind === "package")) {
    return { ok: false, error: "Which package? Write `donator 1`, `donator 2`, `donator 3`, a class like `hollowborn class`, or `package:<name>` for one made in game." };
  }
  if (!rewards.length) return { ok: false, error: "The prompt doesn't say what the code gives - add a reward like `hollowborn class`, `donator 2` or `item:diamond`." };
  if (products.length && rewards.some((r) => r.kind === "money" || r.kind === "key")) {
    return { ok: false, error: "A code with a class or Donator package can't also give money or crate keys - real money never buys those. Make a separate code for them." };
  }
  const res = merge(rewards);
  return res.ok ? { ...res, restrictions: said } : res;
}

function findPackageIn(list, text) {
  const t = String(text).trim().toLowerCase();
  return list.find((p) => p.id.toLowerCase() === t) ?? list.find((p) => p.name.toLowerCase() === t) ?? null;
}

/** Same item / key / money added up, one rank at most, packages once each. */
function merge(rewards) {
  const out = [];
  const keyOf = (r) => (r.kind === "item" ? `item|${r.item}` : r.kind === "key" ? `key|${r.crate.toLowerCase()}` : r.kind === "package" ? `pkg|${r.package}` : r.kind);
  for (const r of rewards) {
    const same = out.find((o) => keyOf(o) === keyOf(r));
    if (!same) {
      out.push({ ...r });
      continue;
    }
    if (r.kind === "rank" && same.rank.toLowerCase() !== r.rank.toLowerCase()) return { ok: false, error: "A code can give only one rank." };
    if (r.kind === "money" || r.kind === "item" || r.kind === "key") same.amount += r.amount;
  }
  for (const r of out) {
    if (r.kind === "money" && r.amount > REDEEM_LIMITS.money) return { ok: false, error: `Money is at most ${fmtNumber(REDEEM_LIMITS.money)} per code.` };
    if (r.kind === "item" && r.amount > REDEEM_LIMITS.items) return { ok: false, error: `At most ${fmtNumber(REDEEM_LIMITS.items)} of one item per code.` };
    if (r.kind === "key" && r.amount > REDEEM_LIMITS.keys) return { ok: false, error: `At most ${fmtNumber(REDEEM_LIMITS.keys)} keys of one crate per code.` };
  }
  if (out.length > REDEEM_LIMITS.rewards) return { ok: false, error: `At most ${REDEEM_LIMITS.rewards} different rewards per code.` };
  return { ok: true, rewards: out };
}

/**
 * One reward as text: "50,000 money", "3 x minecraft:diamond", "2 mythic keys", "rank VIP", "package starter",
 * "Donator II package", "Hollowborn class unlock".
 */
export function describeReward(r) {
  switch (r?.kind) {
    case "money": return `${fmtNumber(r.amount)} money`;
    case "rank": return `rank ${r.rank}`;
    case "item": return `${fmtNumber(r.amount)} x ${r.item}`;
    case "key": return `${fmtNumber(r.amount)} ${r.crate} key${r.amount === 1 ? "" : "s"}`;
    case "package": return productName(r.package) ?? `package ${r.package}`;
    case "classunlock": return productName(`class_${r.class}`) ?? `${r.class} class unlock`;
    default: return "unknown reward";
  }
}

export function describeRewards(list) {
  return Array.isArray(list) && list.length ? list.map(describeReward).join(", ") : "nothing";
}

/** Autocomplete for the prompt option: the typed text first, then completions of the last token. */
export function promptChoices(typed, { packages = [], items = [] } = {}) {
  const text = String(typed ?? "");
  const choices = [];
  const add = (value, name = value) => {
    if (!value || value.length > 100 || choices.some((c) => c.value === value)) return;
    choices.push({ name: name.slice(0, 100), value });
  };
  if (text.trim()) add(text);
  const m = /^(.*?)([^\s,]*)$/.exec(text);
  const head = m[1];
  const last = m[2].toLowerCase();
  const colon = last.indexOf(":");
  if (colon < 0) {
    for (const k of KINDS) if (k.startsWith(last)) add(`${head}${k}:`, `${head}${k}:  (${k})`);
    if (last || !text.trim()) productChoices(head, last, add); // hollowborn class, donator 2...
  } else {
    const kind = ALIASES[last.slice(0, colon)];
    const q = last.slice(colon + 1);
    if (kind === "class" || kind === "donator") {
      productChoices(head, `${kind}:${q}`, add);
    } else if (kind === "package") {
      for (const p of packages) if (p.id.toLowerCase().includes(q) || p.name.toLowerCase().includes(q)) add(`${head}package:${p.id}`, `${head}package:${p.id}  (${p.name})`);
      if (!packages.length && choices[0]) choices[0].name = `${text}  (no packages yet - make them in game)`.slice(0, 100);
    } else if (kind === "item") {
      for (const i of items) if (i.includes(q.replace(/^minecraft:/, ""))) add(`${head}item:${i}`);
    }
  }
  return choices.slice(0, 25);
}
