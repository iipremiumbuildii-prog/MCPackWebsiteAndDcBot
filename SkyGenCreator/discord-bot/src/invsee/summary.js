// The text half of an /invsee reply: what the player carries as embed fields (armour, the notable items, the
// biggest stacks, the ender chest), so the reply says something useful even when the picture can't be made
// or shown. Pure functions on the validated inv.data (src/bridge/invdata.js).

import { clip, esc, fmtNumber } from "../discord/format.js";

const LOCK = "sg:locked_slot";
const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
const EQUIP_NAMES = { head: "Head", chest: "Chest", legs: "Legs", feet: "Feet", offhand: "Offhand" };
const FIELD_MAX = 1024;

/** "minecraft:diamond_sword" -> "Diamond Sword"; "sg:genblock_coal_ore" -> "Coal Ore (gen block)". */
export function prettyItem(typeId) {
  const [ns, raw = ns] = String(typeId).split(":");
  let name = raw;
  let tag = "";
  if (ns === "sg" && /^genblock_/.test(name)) {
    name = name.slice(9);
    tag = " (gen block)";
  }
  const words = name.split(/[_.]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1));
  return `${words.join(" ") || raw}${tag}`;
}

const levelText = (l) => (l >= 1 && l <= 10 ? ROMAN[l] : String(l));
const enchName = (id) => prettyItem(id.replace(/^minecraft:/, ""));

/** [[id, level]] -> "Sharpness V, Unbreaking III" (SG enchants marked). */
export function enchantText(it, max = 4) {
  const all = [...(it.e ?? []).map(([id, l]) => `${enchName(id)} ${levelText(l)}`), ...(it.sg ?? []).map(([id, l]) => `${enchName(id)} ${levelText(l)} (SG)`)];
  if (!all.length) return "";
  return all.length > max ? `${all.slice(0, max).join(", ")} +${all.length - max} more` : all.join(", ");
}

/** One stack as a line: `2x "Excalibur" Diamond Sword - Sharpness V (worn 24%)`. */
export function itemLine(it) {
  const parts = [];
  if ((it.n ?? 1) > 1) parts.push(`${it.n}x`);
  if (it.nm) parts.push(`"${esc(it.nm)}"`);
  parts.push(esc(prettyItem(it.t)));
  let line = parts.join(" ");
  const ench = enchantText(it);
  if (ench) line += ` - ${esc(ench)}`;
  if (it.d) line += ` (worn ${Math.round((it.d[0] / it.d[1]) * 100)}%)`;
  return line;
}

const notable = (it) => Boolean(it.nm || it.e?.length || it.sg?.length);

/** Lines joined until the field is full, then "...and N more". */
function fill(lines, max = FIELD_MAX) {
  const out = [];
  let len = 0;
  for (const [i, l] of lines.entries()) {
    const more = `...and ${lines.length - i} more`;
    if (len + l.length + 1 > max - more.length - 1) {
      out.push(more);
      break;
    }
    out.push(l);
    len += l.length + 1;
  }
  return out.join("\n") || "-";
}

/** Plain stacks added up per item: "192 Cobblestone · 64 Iron Ingot". */
function totals(items, limit = 12) {
  const sums = new Map();
  for (const it of items) {
    if (notable(it) || it.t === LOCK) continue;
    sums.set(it.t, (sums.get(it.t) ?? 0) + (it.n ?? 1));
  }
  const list = [...sums].sort((a, b) => b[1] - a[1]);
  const shown = list.slice(0, limit).map(([t, n]) => `${fmtNumber(n)} ${esc(prettyItem(t))}`);
  if (list.length > limit) shown.push(`+${list.length - limit} more kinds`);
  return shown.join(" · ");
}

function section(items, slots, what) {
  const real = items.filter((it) => it.t !== LOCK);
  if (!real.length) return `Empty (${slots} ${what})`;
  const lines = real.filter(notable).map(itemLine);
  const plain = totals(real);
  if (plain) lines.push(plain);
  return fill(lines);
}

/** -> { title, description, fields } for the reply embed. `when` = Discord timestamp markup for data.taken. */
export function summarize(data, { when = "" } = {}) {
  const status = data.live ? "**Live** - they are online now." : `**Offline** - this is their inventory as saved ${when || "when they left"}.`;
  const notes = [];
  if (data.note) notes.push(esc(data.note));
  if (data.cut) notes.push(`${data.cut} stack(s) were left out: too much to send in one message.`);
  else if (data.trim) notes.push("Some names and enchantment lists were shortened to fit in one message.");
  const armour = data.eq.length
    ? data.eq.map((it) => `${EQUIP_NAMES[it.s] ?? it.s}: ${itemLine({ ...it, n: 1 })}`).join("\n")
    : "Nothing worn";
  const fields = [
    { name: "Armour & offhand", value: clip(armour, FIELD_MAX), inline: false },
    { name: `Inventory (${data.inv.length}/36 slots)`, value: section(data.inv, 36, "slots"), inline: false },
  ];
  if (data.ec) {
    const locked = data.ec.filter((it) => it.t === LOCK).length;
    const name = `Ender chest (${data.ec.length - locked}/27${locked ? `, ${locked} locked` : ""})`;
    fields.push({ name, value: section(data.ec, 27 - locked, "open slots"), inline: false });
  } else {
    fields.push({ name: "Ender chest", value: esc(data.ecNote || "not sent"), inline: false });
  }
  return { title: `${data.name}'s inventory`, description: [status, ...notes].join("\n"), fields };
}
